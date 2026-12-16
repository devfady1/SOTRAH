import React, { useEffect, useRef, useState } from 'react';
import { ClipboardCheck, Clock, CheckCircle2, RefreshCw, Plus } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { canAccess } from '../utils/rbac';
import { formatApiError } from '../api/client';
import { getEmployees } from '../api/workforceApi';
import {
  getEmployeeRequests, supervisorApproveRequest, finalApproveRequest,
  rejectEmployeeRequest, getTasks, createTask, updateTask, deleteTask,
  updateTaskProgress,
} from '../api/requestsTasksApi';
import KpiCard from '../components/common/KpiCard';

const REQUEST_TYPES = {
  LEAVE: 'إجازة', MISSION: 'مأمورية عمل', LOAN: 'سلفة مالية',
  SHIFT_SWAP: 'تبديل وردية', EARLY_EXIT: 'انصراف مبكر',
};
const REQUEST_STATUS = {
  PENDING: 'قيد الانتظار', SUPERVISOR_APPROVED: 'موافقة مبدئية',
  APPROVED: 'معتمد نهائياً', REJECTED: 'مرفوض', CANCELLED: 'ملغي',
};
const TASK_STATUS = { TODO: 'قيد الانتظار', IN_PROGRESS: 'قيد التنفيذ', DONE: 'مكتملة', CANCELLED: 'ملغاة' };
const PRIORITY = { LOW: 'منخفضة', MEDIUM: 'متوسطة', HIGH: 'عالية', URGENT: 'عاجلة' };
const COLORS = {
  PENDING: 'amber', SUPERVISOR_APPROVED: 'cyan', APPROVED: 'green', REJECTED: 'red',
  CANCELLED: 'gray', TODO: 'amber', IN_PROGRESS: 'cyan', DONE: 'green',
  LOW: 'gray', MEDIUM: 'cyan', HIGH: 'amber', URGENT: 'red',
};
const MANAGE = new Set(['FACTORY_OWNER', 'MANAGER', 'HR_MANAGER', 'SUPERVISOR']);
const FINAL = new Set(['FACTORY_OWNER', 'MANAGER', 'HR_MANAGER']);
const PAGE_SIZE = 10;

function requestActions(role, status) {
  const pending = status === 'PENDING';
  const undecided = pending || status === 'SUPERVISOR_APPROVED';
  return {
    preliminary: MANAGE.has(role) && pending,
    final: FINAL.has(role) && undecided,
    reject: MANAGE.has(role) && undecided,
  };
}
function progressStatus(pct) {
  return pct === 100 ? 'DONE' : pct === 0 ? 'TODO' : 'IN_PROGRESS';
}
async function loadAll(fetchPage, params = {}, cancelled = () => false) {
  const rows = new Map();
  let page = 1;
  let count;
  do {
    if (cancelled()) return [];
    const result = await fetchPage({ ...params, page });
    if (cancelled()) return [];
    if (!Array.isArray(result.items)) throw new Error('استجابة قائمة غير صالحة');
    if (page === 1) count = Number(result.count ?? result.items.length);
    if (!Number.isSafeInteger(count) || count < 0) throw new Error('عدد السجلات غير صالح');
    const before = rows.size;
    result.items.forEach((row) => rows.set(row.id, row));
    if (rows.size < count && rows.size === before) throw new Error('تعذر تحميل جميع الصفحات');
    page += 1;
  } while (rows.size < count);
  return [...rows.values()];
}
const dateTime = (value) => value ? new Date(value).toLocaleString('ar-EG') : '—';
const dateOnly = (value) => value || '—';
function localDateTime(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}
function Badge({ value, labels }) {
  return <span className={`badge badge-${COLORS[value] || 'gray'}`}>{labels[value] || value || '—'}</span>;
}
function Options({ values }) {
  return Object.entries(values).map(([value, label]) => <option key={value} value={value}>{label}</option>);
}
function Field({ label, children }) {
  return <label className="form-group" style={{ display: 'block' }}><span className="form-label">{label}</span>{children}</label>;
}
function Info({ label, value }) {
  return <div style={{ overflowWrap: 'anywhere' }}><div className="form-label">{label}</div><div style={{ whiteSpace: 'pre-wrap' }}>{value ?? '—'}</div></div>;
}
function Dialog({ title, close, busy, children }) {
  return <div className="modal-overlay" onKeyDown={(e) => { if (e.key === 'Escape' && !busy) close(); }}>
    <section className="modal-box" role="dialog" aria-modal="true" aria-labelledby="fe3-requests-dialog-title">
      <div className="modal-header"><h2 id="fe3-requests-dialog-title" className="modal-title">{title}</h2><button type="button" className="btn btn-ghost btn-sm" onClick={close} disabled={busy}>إغلاق</button></div>
      {children}
    </section>
  </div>;
}

export default function RequestsTasksPage() {
  const { user, normalizedRole, orgId } = useAuth();
  if (!user || !orgId || !canAccess(normalizedRole, 'requestsTasks')) return null;
  return <RequestsTasksContent key={`${orgId}:${user.id}:${normalizedRole}`} user={user} role={normalizedRole} />;
}

function RequestsTasksContent({ user, role }) {
  const manage = MANAGE.has(role);
  const senior = role === 'SENIOR';
  const [tab, setTab] = useState('requests');
  const [requests, setRequests] = useState([]);
  const [tasks, setTasks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [refresh, setRefresh] = useState(0);
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('all');
  const [kind, setKind] = useState('all');
  const [mine, setMine] = useState(false);
  const [page, setPage] = useState(1);
  const [dialog, setDialog] = useState(null);
  const [form, setForm] = useState({});
  const [dialogError, setDialogError] = useState('');
  const [busy, setBusy] = useState(false);
  const [people, setPeople] = useState([]);
  const [peopleLoading, setPeopleLoading] = useState(false);
  const [peopleError, setPeopleError] = useState('');
  const [peopleRetry, setPeopleRetry] = useState(0);
  const lock = useRef(false);
  const dialogButton = useRef(null);
  const mounted = useRef(false);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);

  useEffect(() => {
    let cancelled = false;
    const params = senior ? { mine: 'true' } : {};
    setLoading(true);
    setError('');
    Promise.all([loadAll(getEmployeeRequests, params, () => cancelled), loadAll(getTasks, params, () => cancelled)])
      .then(([r, t]) => {
        if (cancelled) return;
        // Defense in depth: the backend is also responsible for the scope.
        setRequests(senior ? r.filter((x) => String(x.worker) === String(user.id)) : r);
        setTasks(senior ? t.filter((x) => String(x.assigned_to) === String(user.id)) : t);
      })
      .catch((err) => { if (!cancelled) { setRequests([]); setTasks([]); setError(formatApiError(err, 'تعذر تحميل الطلبات والمهام')); } })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [refresh, senior, user.id]);

  const editingTask = dialog?.type === 'task';
  useEffect(() => {
    if (!editingTask || !manage) return;
    let cancelled = false;
    setPeopleLoading(true);
    setPeopleError('');
    setPeople([]);
    loadAll(getEmployees, {}, () => cancelled).then((employees) => {
      if (cancelled) return;
      const choices = new Map();
      for (const emp of employees) {
        const account = emp.user_details;
        if (!emp.user || !account || String(account.id) !== String(emp.user) || account.is_active !== true || account.role === 'SUPER_ADMIN') continue;
        choices.set(String(emp.user), { id: String(emp.user), name: account.full_name || account.email || emp.employee_code || emp.user, code: emp.employee_code });
      }
      choices.set(String(user.id), { id: String(user.id), name: user.full_name || user.email || 'حسابي' });
      setPeople([...choices.values()].sort((a, b) => a.name.localeCompare(b.name, 'ar')));
    }).catch((err) => { if (!cancelled) setPeopleError(formatApiError(err, 'تعذر تحميل الموظفين')); })
      .finally(() => { if (!cancelled) setPeopleLoading(false); });
    return () => { cancelled = true; };
  }, [editingTask, manage, peopleRetry, user.id, user.full_name, user.email]);

  const changeTab = (next) => {
    if (next === tab) return;
    setTab(next); setQuery(''); setStatus('all'); setKind('all'); setMine(false); setPage(1);
  };
  const q = query.trim().toLowerCase();
  const filtered = (tab === 'requests' ? requests : tasks).filter((item) => {
    if (status !== 'all' && item.status !== status) return false;
    if (kind !== 'all' && (tab === 'requests' ? item.request_type : item.priority) !== kind) return false;
    if (tab === 'tasks' && mine && String(item.assigned_to) !== String(user.id)) return false;
    const fields = tab === 'requests' ? [item.worker_name, REQUEST_TYPES[item.request_type], item.reason] : [item.title, item.assigned_to_name, item.description];
    return fields.some((value) => String(value ?? '').toLowerCase().includes(q));
  });
  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const visible = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);
  const open = (type, item = null, event) => {
    if (lock.current) return;
    dialogButton.current = event?.currentTarget || null;
    setDialogError(''); setNotice('');
    if (type === 'task') {
      setPeople([]); setPeopleError(''); setPeopleLoading(true);
      setForm({ title: item?.title || '', description: item?.description || '', assigned_to: String(item?.assigned_to || ''), deadline: localDateTime(item?.deadline), priority: item?.priority || 'MEDIUM' });
    } else if (type === 'progress') setForm({ progress_pct: item.progress_pct ?? 0, cancel: false });
    else setForm({ rejection_reason: '' });
    setDialog({ type, item });
  };
  const close = () => {
    if (lock.current) return;
    setDialog(null); setDialogError('');
    dialogButton.current?.focus();
  };
  const update = (key, value) => setForm((old) => ({ ...old, [key]: value }));
  const canProgress = (task) => task.status !== 'CANCELLED' && (manage || String(task.assigned_to) === String(user.id));
  const submit = async (event) => {
    event.preventDefault();
    if (lock.current || !dialog) return;
    setDialogError('');
    const { type, item } = dialog;
    const allowed = item ? requestActions(role, item.status) : {};
    let operation;
    if (type === 'preliminary' && allowed.preliminary) operation = () => supervisorApproveRequest(item.id);
    if (type === 'final' && allowed.final) operation = () => finalApproveRequest(item.id);
    if (type === 'reject' && allowed.reject) {
      if (!form.rejection_reason.trim()) { setDialogError('اكتب سبب الرفض.'); return; }
      operation = () => rejectEmployeeRequest(item.id, form.rejection_reason.trim());
    }
    if (type === 'delete' && manage && item) operation = () => deleteTask(item.id);
    if (type === 'progress' && canProgress(item)) {
      const pct = Number(form.progress_pct);
      if (form.progress_pct === '' || !Number.isInteger(pct) || pct < 0 || pct > 100) { setDialogError('نسبة الإنجاز يجب أن تكون عدداً صحيحاً من 0 إلى 100.'); return; }
      operation = () => updateTaskProgress(item.id, { progress_pct: pct, status: form.cancel && manage ? 'CANCELLED' : progressStatus(pct) });
    }
    if (type === 'task' && manage) {
      if (peopleLoading || peopleError) return;
      const validAssignee = people.some((person) => person.id === form.assigned_to) || (item && String(item.assigned_to) === form.assigned_to);
      const deadline = new Date(form.deadline);
      if (!form.title.trim() || form.title.trim().length > 200 || !validAssignee || Number.isNaN(deadline.getTime()) || !Object.hasOwn(PRIORITY, form.priority)) { setDialogError('تحقق من العنوان والموظف والموعد النهائي والأولوية.'); return; }
      const payload = { title: form.title.trim(), description: form.description.trim(), assigned_to: form.assigned_to, deadline: deadline.toISOString(), priority: form.priority };
      operation = () => item ? updateTask(item.id, payload) : createTask(payload);
    }
    if (!operation) { setDialogError('هذا الإجراء غير متاح لدورك أو لحالة السجل.'); return; }
    lock.current = true; setBusy(true);
    try {
      const result = await operation();
      if (result?.success === false) throw new Error(result.message || 'تعذر تنفيذ الإجراء');
      if (!mounted.current) return;
      setDialog(null); setNotice('تم تنفيذ الإجراء بنجاح.'); setRefresh((prev) => prev + 1);
    } catch (err) {
      if (mounted.current) setDialogError(formatApiError(err, 'تعذر تنفيذ الإجراء'));
    } finally { lock.current = false; if (mounted.current) setBusy(false); }
  };
  const titles = { details: 'تفاصيل الطلب', preliminary: 'تأكيد الموافقة المبدئية', final: 'تأكيد الاعتماد النهائي', reject: 'رفض الطلب', task: dialog?.item ? 'تعديل المهمة' : 'إنشاء مهمة جديدة', progress: 'تحديث تقدم المهمة', delete: 'حذف المهمة' };
  return (
    <div>
      <div className="page-header">
        <div><h1 className="page-title">الطلبات والمهام</h1><p className="page-subtitle">{senior ? 'طلباتي ومهامي الشخصية' : 'مسار الموافقات ومتابعة مهام العمل داخل المنشأة'}</p></div>
        <button type="button" className="btn btn-ghost" disabled={loading || busy} onClick={() => { setNotice(''); setRefresh((n) => n + 1); }}><RefreshCw size={15} className={loading ? 'spin' : ''} /> تحديث البيانات</button>
      </div>
      {notice && <div className="alert-box alert-success" role="status" style={{ marginBottom: 16 }}>{notice}</div>}
      {loading ? <div className="empty-state">جاري تحميل الطلبات والمهام...</div> : error ? <div className="alert-box alert-error" role="alert">{error}</div> : <>
        <div className="kpi-grid">
          <KpiCard label="الطلبات المتاحة" value={requests.length} icon={ClipboardCheck} accentColor="var(--sotrah-orange)" />
          <KpiCard label="طلبات بانتظار القرار" value={requests.filter((r) => ['PENDING', 'SUPERVISOR_APPROVED'].includes(r.status)).length} icon={Clock} accentColor="var(--sotrah-amber)" />
          <KpiCard label="المهام المتاحة" value={tasks.length} icon={ClipboardCheck} accentColor="var(--sotrah-cyan)" />
          <KpiCard label="المهام المكتملة" value={tasks.filter((t) => t.status === 'DONE').length} icon={CheckCircle2} accentColor="var(--sotrah-emerald)" />
        </div>
        <div className="tabs">
          <button type="button" className={`tab ${tab === 'requests' ? 'active' : ''}`} onClick={() => changeTab('requests')}>طلبات الموظفين</button>
          <button type="button" className={`tab ${tab === 'tasks' ? 'active' : ''}`} onClick={() => changeTab('tasks')}>المهام</button>
        </div>
        <div className="filters-bar">
          <input type="search" className="search-input" style={{ flex: 1 }} aria-label="البحث" placeholder={tab === 'requests' ? 'ابحث باسم مقدم الطلب أو النوع...' : 'ابحث بعنوان المهمة أو الموظف...'} value={query} onChange={(e) => { setQuery(e.target.value); setPage(1); }} />
          <select className="form-select" style={{ width: 180 }} aria-label="الحالة" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}><option value="all">جميع الحالات</option><Options values={tab === 'requests' ? REQUEST_STATUS : TASK_STATUS} /></select>
          <select className="form-select" style={{ width: 180 }} aria-label={tab === 'requests' ? 'نوع الطلب' : 'الأولوية'} value={kind} onChange={(e) => { setKind(e.target.value); setPage(1); }}><option value="all">{tab === 'requests' ? 'جميع الأنواع' : 'جميع الأولويات'}</option><Options values={tab === 'requests' ? REQUEST_TYPES : PRIORITY} /></select>
          {tab === 'tasks' && !senior && <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}><input type="checkbox" checked={mine} onChange={(e) => { setMine(e.target.checked); setPage(1); }} /> مهامي فقط</label>}
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setQuery(''); setStatus('all'); setKind('all'); setMine(false); setPage(1); }}>إعادة ضبط</button>
          {tab === 'tasks' && manage && <button type="button" className="btn btn-primary" onClick={(e) => open('task', null, e)}><Plus size={15} /> إنشاء مهمة</button>}
        </div>
        <div className="table-wrap">
          {visible.length === 0 ? <div className="empty-state">لا توجد نتائج مطابقة.</div> : tab === 'requests' ? <table>
            <thead><tr><th>مقدم الطلب</th><th>النوع</th><th>تاريخ البدء</th><th>عدد الأيام</th><th>الحالة</th><th>الإجراءات</th></tr></thead>
            <tbody>{visible.map((item) => {
              const a = requestActions(role, item.status);
              return <tr key={item.id}>
                <td>{item.worker_name || '—'}</td><td>{item.request_type_display || REQUEST_TYPES[item.request_type] || item.request_type}</td><td>{dateOnly(item.start_date)}</td><td>{item.days_count ?? '—'}</td><td><Badge value={item.status} labels={REQUEST_STATUS} /></td>
                <td><div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={(e) => open('details', item, e)}>التفاصيل</button>
                  {a.preliminary && <button type="button" className="btn btn-success btn-sm" onClick={(e) => open('preliminary', item, e)}>موافقة مبدئية</button>}
                  {a.final && <button type="button" className="btn btn-primary btn-sm" onClick={(e) => open('final', item, e)}>اعتماد نهائي</button>}
                  {a.reject && <button type="button" className="btn btn-danger btn-sm" onClick={(e) => open('reject', item, e)}>رفض</button>}
                </div></td>
              </tr>;
            })}</tbody>
          </table> : <table>
            <thead><tr><th>المهمة</th><th>المسند إليه</th><th>الموعد النهائي</th><th>الأولوية</th><th>الحالة</th><th>نسبة الإنجاز</th><th>الإجراءات</th></tr></thead>
            <tbody>{visible.map((item) => <tr key={item.id}>
              <td><strong style={{ color: 'var(--text-primary)' }}>{item.title}</strong><div style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', maxWidth: 250, marginTop: 4 }}>{item.description}</div></td>
              <td>{item.assigned_to_name || '—'}</td><td>{dateTime(item.deadline)}</td><td><Badge value={item.priority} labels={PRIORITY} /></td><td><Badge value={item.status} labels={TASK_STATUS} /></td>
              <td><div style={{ minWidth: 100 }}><span className="mono">{item.progress_pct ?? 0}%</span><progress aria-label={`إنجاز ${item.title}`} value={item.progress_pct ?? 0} max="100" style={{ display: 'block', width: '100%', accentColor: 'var(--sotrah-orange)' }} /></div></td>
              <td><div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {canProgress(item) && <button type="button" className="btn btn-ghost btn-sm" onClick={(e) => open('progress', item, e)}>تحديث التقدم</button>}
                {manage && <><button type="button" className="btn btn-ghost btn-sm" onClick={(e) => open('task', item, e)}>تعديل</button><button type="button" className="btn btn-danger btn-sm" onClick={(e) => open('delete', item, e)}>حذف</button></>}
              </div></td>
            </tr>)}</tbody>
          </table>}
        </div>
        <div className="pagination"><button type="button" className="page-btn" disabled={currentPage === 1} onClick={() => setPage(currentPage - 1)}>السابق</button><span>صفحة {currentPage} / {totalPages} — {filtered.length} نتيجة</span><button type="button" className="page-btn" disabled={currentPage === totalPages} onClick={() => setPage(currentPage + 1)}>التالي</button></div>
      </>}
      {dialog && <Dialog title={titles[dialog.type]} close={close} busy={busy}>
        {dialog.type === 'details' ? <div className="grid-2" style={{ gap: 16 }}>
          <Info label="مقدم الطلب" value={dialog.item.worker_name} /><Info label="نوع الطلب" value={dialog.item.request_type_display || REQUEST_TYPES[dialog.item.request_type]} />
          <Info label="الحالة" value={REQUEST_STATUS[dialog.item.status] || dialog.item.status} /><Info label="عدد الأيام" value={dialog.item.days_count} />
          <Info label="تاريخ البدء" value={dateOnly(dialog.item.start_date)} /><Info label="تاريخ الانتهاء" value={dateOnly(dialog.item.end_date)} />
          {dialog.item.request_type === 'LOAN' && <Info label="قيمة السلفة" value={dialog.item.amount} />}
          {dialog.item.request_type === 'SHIFT_SWAP' && <Info label="التبديل مع" value={dialog.item.swap_with_name || dialog.item.swap_with} />}
          <Info label="السبب / التفاصيل" value={dialog.item.reason || '—'} /><Info label="تاريخ تقديم الطلب" value={dateTime(dialog.item.created_at)} />
          <Info label="الموافقة المبدئية بواسطة (معرف الحساب)" value={dialog.item.supervisor_approved_by} /><Info label="وقت الموافقة المبدئية" value={dateTime(dialog.item.supervisor_approved_at)} />
          <Info label="الاعتماد النهائي بواسطة (معرف الحساب)" value={dialog.item.final_approved_by} /><Info label="وقت الاعتماد النهائي" value={dateTime(dialog.item.approved_at)} />
          <Info label="سبب الرفض" value={dialog.item.rejection_reason || '—'} />
        </div> : <form onSubmit={submit}>
          {['preliminary', 'final', 'reject'].includes(dialog.type) && <>
            <div className="card" style={{ marginBottom: 16 }}><Info label="الطلب" value={`${dialog.item.worker_name || '—'} — ${REQUEST_TYPES[dialog.item.request_type] || dialog.item.request_type}`} /><Info label="الحالة الحالية" value={REQUEST_STATUS[dialog.item.status]} /><Info label="السبب / التفاصيل" value={dialog.item.reason || '—'} />{dialog.item.request_type === 'LOAN' && <Info label="قيمة السلفة" value={dialog.item.amount} />}</div>
            {dialog.type === 'reject' ? <Field label="سبب الرفض"><textarea className="form-textarea" rows={3} required value={form.rejection_reason} onChange={(e) => update('rejection_reason', e.target.value)} disabled={busy} /></Field> : <div className="alert-box alert-warning">{dialog.type === 'final' ? 'تأكيد الاعتماد النهائي لهذا الطلب؟ قد يترتب عليه تحديثات في أنظمة المنشأة.' : 'تأكيد الموافقة المبدئية على هذا الطلب؟'}</div>}
          </>}
          {dialog.type === 'task' && <>
            <Field label="عنوان المهمة *"><input className="form-input" maxLength={200} required value={form.title} onChange={(e) => update('title', e.target.value)} disabled={busy} /></Field>
            <Field label="الوصف"><textarea className="form-textarea" rows={3} value={form.description} onChange={(e) => update('description', e.target.value)} disabled={busy} /></Field>
            {peopleError && <div className="alert-box alert-error" style={{ marginBottom: 12 }}>{peopleError} <button type="button" className="btn btn-ghost btn-sm" onClick={() => setPeopleRetry((n) => n + 1)}>إعادة المحاولة</button></div>}
            <Field label="الموظف المسند إليه *"><select className="form-select" required value={form.assigned_to} onChange={(e) => update('assigned_to', e.target.value)} disabled={busy || peopleLoading || Boolean(peopleError)}>
              <option value="">{peopleLoading ? 'جاري تحميل الموظفين...' : 'اختر موظفاً'}</option>
              {dialog.item && !people.some((p) => p.id === String(dialog.item.assigned_to)) && <option value={String(dialog.item.assigned_to)}>{dialog.item.assigned_to_name || 'الموظف الحالي'} (التخصيص الحالي)</option>}
              {people.map((p) => <option key={p.id} value={p.id}>{p.name}{p.code ? ` — ${p.code}` : ''}</option>)}
            </select></Field>
            <Field label="الموعد النهائي (بالتوقيت المحلي) *"><input type="datetime-local" className="form-input" required value={form.deadline} onChange={(e) => update('deadline', e.target.value)} disabled={busy} /></Field>
            <Field label="الأولوية"><select className="form-select" value={form.priority} onChange={(e) => update('priority', e.target.value)} disabled={busy}><Options values={PRIORITY} /></select></Field>
          </>}
          {dialog.type === 'progress' && <>
            <Info label="المهمة" value={dialog.item.title} />
            <Field label={`نسبة الإنجاز: ${form.progress_pct}%`}><input type="range" min="0" max="100" step="1" value={form.progress_pct} style={{ width: '100%', accentColor: 'var(--sotrah-orange)' }} onChange={(e) => update('progress_pct', Number(e.target.value))} disabled={busy} /></Field>
            <Field label="النسبة بالأرقام"><input type="number" className="form-input" required min="0" max="100" step="1" value={form.progress_pct} onChange={(e) => update('progress_pct', e.target.value)} disabled={busy} /></Field>
            {manage && <label style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 12 }}><input type="checkbox" checked={form.cancel} onChange={(e) => update('cancel', e.target.checked)} disabled={busy} /> إلغاء المهمة</label>}
            <Info label="الحالة بعد الحفظ" value={TASK_STATUS[form.cancel ? 'CANCELLED' : progressStatus(Number(form.progress_pct))]} />
          </>}
          {dialog.type === 'delete' && <div className="alert-box alert-warning">سيتم حذف المهمة «{dialog.item.title}» نهائياً. هل تريد المتابعة؟</div>}
          {dialogError && <div className="alert-box alert-error" role="alert" style={{ marginTop: 12 }}>{dialogError}</div>}
          <div className="modal-actions"><button type="button" className="btn btn-ghost" onClick={close} disabled={busy}>إلغاء</button><button type="submit" className={`btn ${['reject', 'delete'].includes(dialog.type) ? 'btn-danger' : 'btn-primary'}`} disabled={busy || (dialog.type === 'task' && (peopleLoading || Boolean(peopleError)))}>{busy ? 'جاري التنفيذ...' : 'تأكيد وحفظ'}</button></div>
        </form>}
      </Dialog>}
    </div>
  );
}
