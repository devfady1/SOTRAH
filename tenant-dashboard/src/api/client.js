import axios from 'axios';

const BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:8000/api/v1';

const client = axios.create({
  baseURL: BASE_URL,
  headers: {
    'Content-Type': 'application/json',
  },
});

// Track the token pair as a session generation. A refresh may rotate the pair
// without changing its generation; a login/logout must invalidate old requests.
let session = null;
let nextSessionId = 0;
const readSession = () => {
  const access = localStorage.getItem('access_token');
  const refresh = localStorage.getItem('refresh_token');
  if (!session || session.access !== access || session.refresh !== refresh) {
    session = { id: ++nextSessionId, access, refresh, pending: null };
  }
  return session;
};
const sessionChanged = () => new Error('انتهت الجلسة السابقة. يرجى تحديث البيانات.');
const isLogin = (config) => config?.url?.includes('/auth/login/');
const expireSession = (expected) => {
  if (readSession() !== expected) return;
  localStorage.removeItem('access_token');
  localStorage.removeItem('refresh_token');
  readSession();
  if (window.location.pathname !== '/login') window.location.href = '/login';
};

client.interceptors.request.use((config) => {
  const current = readSession();
  if (isLogin(config)) return config;
  if (config._sotrahSession != null && config._sotrahSession !== current.id) throw sessionChanged();
  config._sotrahSession = current.id;
  config._sotrahAccess = current.access;
  config.headers ||= {};
  if (current.access) config.headers.Authorization = `Bearer ${current.access}`;
  else delete config.headers.Authorization;
  return config;
});

async function refreshSession(current) {
  if (readSession() !== current) throw sessionChanged();
  if (!current.refresh) {
    expireSession(current);
    throw sessionChanged();
  }
  if (!current.pending) {
    current.pending = (async () => {
      try {
        const { data } = await axios.post(`${BASE_URL}/auth/refresh/`, { refresh: current.refresh }, { timeout: 15000 });
        if (readSession() !== current) throw sessionChanged();
        if (typeof data?.access !== 'string' || !data.access.trim() ||
            (data.refresh != null && (typeof data.refresh !== 'string' || !data.refresh.trim()))) {
          throw new Error('Invalid token refresh response');
        }
        localStorage.setItem('access_token', data.access);
        if (data.refresh) localStorage.setItem('refresh_token', data.refresh);
        current.access = data.access;
        current.refresh = localStorage.getItem('refresh_token');
      } catch (error) {
        // Never clear or overwrite a newer login after an old refresh completes.
        expireSession(current);
        throw error;
      } finally {
        current.pending = null;
      }
    })();
  }
  await current.pending;
  if (readSession() !== current) throw sessionChanged();
}

client.interceptors.response.use(
  (res) => {
    const config = res.config;
    if (!isLogin(config) && config?._sotrahSession != null && config._sotrahSession !== readSession().id) throw sessionChanged();
    return res;
  },
  async (error) => {
    const config = error.config;
    if (!config || isLogin(config)) throw error;
    const current = readSession();
    if (config._sotrahSession !== current.id) throw sessionChanged();
    if (error.response?.status !== 401 || config._retry) throw error;
    config._retry = true;
    // A late 401 for the old access token can reuse an already completed refresh.
    if (!current.access || config._sotrahAccess === current.access) await refreshSession(current);
    if (readSession() !== current) throw sessionChanged();
    return client(config);
  }
);

/**
 * استخراج القوائم بأمان سواء كانت الاستجابة مصفوفة مباشرة أو Paginated { count, results }
 */
export const extractList = (data, { strict = false } = {}) => {
  if (Array.isArray(data)) return { items: data, count: data.length };
  if (data && Array.isArray(data.results)) {
    if (strict && (!Number.isSafeInteger(data.count) || data.count < data.results.length)) {
      throw new Error('Invalid paginated response count');
    }
    return { items: data.results, count: data.count ?? data.results.length };
  }
  if (strict) throw new Error('Invalid list response');
  return { items: [], count: 0 };
};

// FE-3: Keep unexpected server responses and debug pages out of the UI.
const MAX_ERROR_LENGTH = 1000;
const looksTechnical = (value) =>
  /<\/?[a-z][^>]*>|<!doctype\b|&lt;\/?[a-z]|traceback\s*\(|object of type .* is not json serializable/i.test(value);

const safeErrorText = (value) => {
  if (typeof value !== 'string') return '';
  const text = value.trim();
  if (!text || looksTechnical(text)) return '';
  return text.length > MAX_ERROR_LENGTH
    ? `${text.slice(0, MAX_ERROR_LENGTH)}…`
    : text;
};

const fieldErrorText = (value) => {
  if (Array.isArray(value)) {
    return value.slice(0, 20).map(safeErrorText).filter(Boolean).join(', ');
  }
  return safeErrorText(value);
};

const formatFieldErrors = (errors) => {
  if (!errors || typeof errors !== 'object' || Array.isArray(errors)) return '';
  return Object.entries(errors).slice(0, 20)
    .map(([key, value]) => {
      const field = safeErrorText(key);
      const message = fieldErrorText(value);
      return field && message ? `• ${field}: ${message}` : '';
    })
    .filter(Boolean)
    .join('\n');
};

/**
 * تنسيق أخطاء DRF دون عرض صفحات HTML أو تفاصيل أخطاء السيرفر الداخلية.
 * فشل استجابة عملية كتابة لا يعني بالضرورة أن التغيير لم يُحفظ.
 */
export const formatApiError = (err, fallback = 'حدث خطأ غير متوقع، يرجى مراجعة البيانات.') => {
  const response = err?.response;
  const status = response?.status;
  const method = String(err?.config?.method || response?.config?.method || '').toLowerCase();
  const isWrite = ['post', 'put', 'patch', 'delete'].includes(method);
  const verifyHint = ' قد يكون التغيير قد حُفظ بالفعل. حدّث البيانات وتحقق من الحالة قبل إعادة المحاولة.';

  if (!response) {
    if (err?.request || err?.config || err?.code === 'ERR_NETWORK' || err?.code === 'ECONNABORTED') {
      return 'تعذر الاتصال بالخادم أو انتهت مهلة الطلب.' + (isWrite ? verifyHint : ' يرجى التحقق من الاتصال والمحاولة مرة أخرى.');
    }
    return fallback;
  }

  if (status >= 500) {
    return 'حدث خطأ داخلي في الخادم. يرجى إبلاغ الدعم الفني.' + (isWrite ? verifyHint : ' حاول تحديث البيانات لاحقًا.');
  }

  const resData = response.data;
  const contentType = String(response.headers?.get?.('content-type') || response.headers?.['content-type'] || '').toLowerCase();
  if (contentType.includes('text/html') || typeof resData === 'string') {
    return 'تعذر معالجة استجابة الخادم.' + (isWrite ? verifyHint : ' يرجى تحديث البيانات أو التواصل مع الدعم الفني.');
  }

  if (resData && typeof resData === 'object' && !Array.isArray(resData)) {
    const message = safeErrorText(resData.message) || safeErrorText(resData.detail);
    const details = formatFieldErrors(resData.errors);
    if (details) return safeErrorText(message ? `${message}\n${details}` : details) || fallback;
    if (message) return message;
    const fields = formatFieldErrors(resData);
    if (fields) return safeErrorText(fields) || fallback;
  }

  if (status === 401) return 'انتهت صلاحية الجلسة. يرجى تسجيل الدخول مرة أخرى.';
  if (status === 403) return 'ليس لديك صلاحية لتنفيذ هذا الإجراء.';
  if (status === 404) return 'البيانات المطلوبة غير موجودة.';
  return fallback;
};

export const apiClient = client;
export default client;
