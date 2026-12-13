import React, { useEffect, useRef, useState } from 'react';
import { RefreshCw, Plus, Bell, ShieldAlert, Lock } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { canAccess, isManagementOrHR, isSupervisorOrAbove, isSafetyOrMedical } from '../utils/rbac';
import { formatApiError } from '../api/client';
import {
  getWorkerNotes, updateWorkerNoteStatus, getAnnouncements, createAnnouncement,
  getNotifications, markNotificationRead, markAllNotificationsRead,
  getCommsDepartments, getCommsSites, noteImageUrl,
} from '../api/commsApi';
import { sendEmergencyBroadcast } from '../api/iotSafetyApi';

const NOTE_STATUS = { OPEN: 'مفتوح', IN_REVIEW: 'قيد المراجعة', RESOLVED: 'تم الحل' };
const NOTE_CATEGORY = { MALFUNCTION: 'عطل فني / صيانة', FEEDBACK: 'مقترح / ملاحظة', COMPLAINT: 'شكوى سرية' };
const STATUS_WRITERS = new Set(['FACTORY_OWNER', 'MANAGER', 'HR_MANAGER', 'SUPERVISOR']);
const PAGE_SIZE = 10;
const dateTime = (value) => value ? new Date(value).toLocaleString('ar-EG') : '—';
const byDate = (a, b) => String(b.created_at || '').localeCompare(String(a.created_at || ''));

async function loadAll(fetchPage, params = {}, cancelled = () => false) {
  const rows = new Map();
  let count;
  for (let page = 1; ; page += 1) {
    if (cancelled()) return [];
    const result = await fetchPage({ ...params, page });
    if (cancelled()) return [];
    if (!Array.isArray(result.items)) throw new Error('استجابة القائمة غير صالحة');
    if (page === 1) count = Number(result.count ?? result.items.length);
    if (!Number.isSafeInteger(count) || count < 0) throw new Error('عدد السجلات غير صالح');
    const before = rows.size;
    result.items.forEach((row) => {
      if (!row?.id) throw new Error('معرف سجل غير صالح');
      rows.set(String(row.id), row);
    });
    if (rows.size >= count) return [...rows.values()];
    if (rows.size === before) throw new Error('تعذر تحميل جميع الصفحات');
  }
}

function visibleTabs(role) {
  return [
    ['malfunctions', 'الأعطال الفنية'],
    ...(isManagementOrHR(role) ? [['private', 'الشكاوى والمقترحات']] : []),
    ['announcements', 'التعميمات'],
    ...(isSafetyOrMedical(role) ? [['emergency', 'بث الطوارئ']] : []),
    ['notifications', 'إشعاراتي'],
  ];
}
function noteAuthor(note) {
  return note.is_anonymous ? 'مجهول الهوية' : (note.author_name || 'غير محدد');
}
function sanitizeNote(note) {
  return note.is_anonymous ? { ...note, author: null, author_id: null, author_name: null } : note;
}
function NoteBadge({ status }) {
  const color = { OPEN: 'amber', IN_REVIEW: 'cyan', RESOLVED: 'green' }[status] || 'gray';
  return <span className={`badge badge-${color}`}>{NOTE_STATUS[status] || status || '—'}</span>;
}
function Field({ label, children }) {
  return <label className="form-group" style={{ display: 'block' }}><span className="form-label">{label}</span>{children}</label>;
}
function Dialog({ title, busy, close, children }) {
  return <div className="modal-overlay" onKeyDown={(e) => { if (e.key === 'Escape' && !busy) close(); }}>
    <section className="modal-box" role="dialog" aria-modal="true" aria-labelledby="comms-dialog-title">
      <div className="modal-header"><h2 className="modal-title" id="comms-dialog-title">{title}</h2><button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={close}>إغلاق</button></div>
      {children}
    </section>
  </div>;
}
const errorText = (err, fallback) => formatApiError(err, fallback) || fallback;

export default function CommsCenterPage() {
  const { user, normalizedRole, orgId } = useAuth();
  if (!user || !orgId || !canAccess(normalizedRole, 'comms')) return null;
  return <CommsContent key={`${orgId}:${user.id}:${normalizedRole}`} role={normalizedRole} />;
}

function CommsContent({ role }) {
  const tabs = visibleTabs(role);
  const [tab, setTab] = useState('malfunctions');
  const [rows, setRows] = useState([]);
  const [loadedTab, setLoadedTab] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [refresh, setRefresh] = useState(0);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('all');
  const [page, setPage] = useState(1);
  const [dialog, setDialog] = useState(null);
  const [form, setForm] = useState({});
  const [dialogError, setDialogError] = useState('');
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const alive = useRef(true);
  const [departments, setDepartments] = useState([]);
  const [sites, setSites] = useState([]);
  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookupError, setLookupError] = useState('');
  const [lookupRefresh, setLookupRefresh] = useState(0);
  const [broadcastResult, setBroadcastResult] = useState(null);
  const isNotes = tab === 'malfunctions' || tab === 'private';
  const canUpdate = STATUS_WRITERS.has(role);
  const canAnnounce = isSupervisorOrAbove(role);
  const canBroadcast = isSafetyOrMedical(role);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);

  useEffect(() => {
    let stopped = false;
    const cancelled = () => stopped;
    setLoading(true); setError(''); setRows([]); setLoadedTab('');
    async function run() {
      try {
        let data = [];
        if (tab === 'malfunctions') {
          data = (await loadAll(getWorkerNotes, { category: 'MALFUNCTION' }, cancelled)).filter((n) => n.category === 'MALFUNCTION').map(sanitizeNote);
        } else if (tab === 'private' && isManagementOrHR(role)) {
          const result = await Promise.all(['COMPLAINT', 'FEEDBACK'].map((category) => loadAll(getWorkerNotes, { category }, cancelled)));
          data = result.flat().filter((n) => ['COMPLAINT', 'FEEDBACK'].includes(n.category)).map(sanitizeNote).sort(byDate);
        } else if (tab === 'announcements') {
          data = await loadAll(getAnnouncements, {}, cancelled);
        } else if (tab === 'notifications') {
          data = await loadAll(getNotifications, {}, cancelled);
        }
        if (!stopped) { setRows(data); setLoadedTab(tab); }
      } catch (err) {
        if (!stopped) setError(errorText(err, 'تعذر تحميل البيانات'));
      } finally { if (!stopped) setLoading(false); }
    }
    run();
    return () => { stopped = true; };
  }, [tab, role, refresh]);

  const needsDepartments = dialog?.type === 'announcement' && canAnnounce;
  const needsSites = tab === 'emergency' && canBroadcast;
  useEffect(() => {
    let stopped = false;
    setLookupError(''); setLookupLoading(false);
    if (!needsDepartments && !needsSites) return undefined;
    setLookupLoading(true);
    if (needsDepartments) setDepartments([]);
    if (needsSites) setSites([]);
    loadAll(needsDepartments ? getCommsDepartments : getCommsSites, {}, () => stopped)
      .then((data) => { if (!stopped) (needsDepartments ? setDepartments : setSites)(data); })
      .catch((err) => { if (!stopped) setLookupError(errorText(err, 'تعذر تحميل قائمة الاختيارات')); })
      .finally(() => { if (!stopped) setLookupLoading(false); });
    return () => { stopped = true; };
  }, [needsDepartments, needsSites, lookupRefresh]);

  function switchTab(value) {
    if (lock.current || !tabs.some(([id]) => id === value) || tab === value) return;
    setTab(value); setRows([]); setLoadedTab(''); setQuery(''); setFilter('all'); setPage(1);
    setNotice(''); setDialog(null); setForm({}); setDialogError('');
  }
  function change(name, value) { setForm((old) => ({ ...old, [name]: value })); setDialogError(''); }
  function open(type, item = null) {
    if (lock.current) return;
    setDialog({ type, item }); setDialogError(''); setNotice('');
    setForm(type === 'announcement' ? { title: '', content: '', department: '' }
      : type === 'emergency' ? { site: '', title: '', message: '', confirmed: false } : {});
  }
  function close() { if (!lock.current) { setDialog(null); setForm({}); setDialogError(''); } }
  async function perform(action, success, { closeAfter = true, emergency = false } = {}) {
    if (lock.current) return;
    lock.current = true; setBusy(true); setDialogError(''); setNotice('');
    try {
      const result = await action();
      if (!alive.current) return;
      if (emergency) setBroadcastResult(result);
      setNotice(success); setRefresh((n) => n + 1);
      if (closeAfter) { setDialog(null); setForm({}); }
    } catch (err) {
      if (!alive.current) return;
      const message = errorText(err, 'تعذر تنفيذ العملية');
      if (emergency) {
        setDialogError(`${message}\nقد يكون الطلب وصل للسيرفر. تحقق من سجل التدقيق والتعميمات قبل محاولة الإرسال مجددًا.`);
        setDialog((old) => old ? { ...old, type: 'emergencyUncertain' } : old);
      } else if (closeAfter) setDialogError(message);
      else setNotice(message);
    } finally { lock.current = false; if (alive.current) setBusy(false); }
  }

  const text = query.trim().toLowerCase();
  const filtered = rows.filter((item) => {
    const matches = !text || (isNotes ? [item.content, item.work_line_name, noteAuthor(item), NOTE_CATEGORY[item.category]] : [item.title, item.content, item.message, item.target_department_name, item.category]).some((v) => String(v ?? '').toLowerCase().includes(text));
    const matchesFilter = filter === 'all' || (isNotes ? item.status === filter : tab === 'notifications' ? (filter === 'unread' ? !item.is_read : item.is_read) : filter === 'emergency' ? item.is_emergency : !item.is_emergency);
    return matches && matchesFilter;
  });
  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const pageRows = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);
  const unread = rows.filter((item) => item.is_read === false).length;
  const scopeLabel = form.site === 'all' ? 'كل مواقع المنشأة' : sites.find((s) => String(s.id) === form.site)?.name;
  const emergencyValid = Boolean(canBroadcast && scopeLabel && form.title?.trim() && form.title.trim().length <= 200 && form.message?.trim());

  const submitAnnouncement = (e) => {
    e.preventDefault();
    if (!canAnnounce || !form.title?.trim() || !form.content?.trim() || form.title.trim().length > 200) return;
    if (form.department && !departments.some((d) => String(d.id) === form.department)) { setDialogError('القسم المحدد غير صالح'); return; }
    perform(() => createAnnouncement({ title: form.title.trim(), content: form.content.trim(), target_department: form.department || null, is_emergency: false }), 'تم نشر التعميم بنجاح.');
  };
  function submitEmergency(e) {
    e.preventDefault();
    if (dialog?.type !== 'emergencyConfirm' || !emergencyValid || !form.confirmed || lookupLoading || lookupError) return;
    const payload = { site_id: form.site === 'all' ? null : form.site, title: form.title.trim(), message: form.message.trim(), buzzer_pattern: 'SOS_CONTINUOUS' };
    perform(() => sendEmergencyBroadcast(payload), 'تم قبول طلب البث من السيرفر. راجع نتيجة MQTT أدناه؛ وصول الأمر للأجهزة غير مؤكد.', { emergency: true });
  }

  return <div>
    <div className="page-header"><div><h1 className="page-title">البلاغات والتعميمات والطوارئ</h1><p className="page-subtitle">متابعة الأعطال، التواصل الداخلي وإدارة الإشعارات</p></div><button className="btn btn-ghost" type="button" disabled={loading || busy} onClick={() => { setRefresh((n) => n + 1); setLookupRefresh((n) => n + 1); }}><RefreshCw size={15} /> تحديث البيانات</button></div>
    <div className="tabs" style={{ flexWrap: 'wrap', marginBottom: 18 }}>{tabs.map(([id, label]) => <button type="button" key={id} className={`tab ${tab === id ? 'active' : ''}`} disabled={busy} onClick={() => switchTab(id)}>{label}</button>)}</div>
    {notice && <div className="card" role="status" style={{ marginBottom: 16, whiteSpace: 'pre-wrap' }}>{notice}</div>}
    {tab === 'emergency' && canBroadcast ? <div className="card">
      <h3 style={{ display: 'flex', alignItems: 'center', gap: 8 }}><ShieldAlert size={22} color="var(--sotrah-red)" /> بث الطوارئ العكسي للسترات</h3>
      <p style={{ margin: '14px 0', color: 'var(--text-secondary)' }}>يرسل هذا الإجراء أمر إنذار إلى السترات في الموقع المحدد أو جميع المواقع، وينشئ إعلان طوارئ. استخدمه فقط وفق إجراءات المنشأة المعتمدة.</p>
      <div className="alert-box alert-warning" style={{ marginBottom: 16 }}>يتطلب البث تأكيدًا على مرحلتين. في بيئة التطوير يجب استخدام أجهزة ومحاكيات محلية فقط.</div>
      {lookupError && <div className="alert-box alert-error">{lookupError}</div>}
      <button className="btn btn-danger" type="button" disabled={busy || lookupLoading || Boolean(lookupError)} onClick={() => { setBroadcastResult(null); open('emergency'); }}><ShieldAlert size={16} /> إعداد بث طوارئ</button>
      {broadcastResult && <div className="card" style={{ marginTop: 16 }}><strong>نتيجة آخر طلب بث</strong><p>قبول الطلب: {broadcastResult.success === true ? 'نعم' : 'غير مؤكد'}</p><p>إنشاء الإعلان: {broadcastResult.announcement_id ? 'تم إرجاع معرف الإعلان' : 'غير مؤكد'}</p><p>استجابة MQTT: {broadcastResult.mqtt?.published === true || broadcastResult.mqtt?.success === true ? 'أبلغ السيرفر بنجاح النشر' : broadcastResult.mqtt?.published === false || broadcastResult.mqtt?.success === false ? 'أبلغ السيرفر بفشل النشر' : 'لا توجد نتيجة نشر مؤكدة في الاستجابة'}</p><p style={{ color: 'var(--text-secondary)' }}>هذه ليست شهادة باستلام الإنذار على الأجهزة.</p></div>}
    </div> : <>
      <div className="filters-bar">
        <input type="search" className="form-input" style={{ flex: '1 1 220px' }} aria-label="بحث" placeholder={isNotes ? 'ابحث بالمحتوى أو خط العمل...' : 'ابحث بالعنوان أو المحتوى...'} value={query} onChange={(e) => { setQuery(e.target.value); setPage(1); }} />
        <select className="form-select" style={{ width: 180 }} aria-label="فلتر العرض" value={filter} onChange={(e) => { setFilter(e.target.value); setPage(1); }}><option value="all">الكل</option>{Object.entries(isNotes ? NOTE_STATUS : tab === 'notifications' ? { unread: 'غير مقروءة', read: 'مقروءة' } : { normal: 'تعميمات عادية', emergency: 'إعلانات طوارئ' }).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select>
        <button className="btn btn-ghost btn-sm" type="button" onClick={() => { setQuery(''); setFilter('all'); setPage(1); }}>إعادة ضبط</button>
        {tab === 'announcements' && canAnnounce && <button type="button" className="btn btn-primary" disabled={busy} onClick={() => open('announcement')}><Plus size={15} /> نشر تعميم</button>}
        {tab === 'notifications' && <button type="button" className="btn btn-primary" disabled={busy || loading || loadedTab !== tab || unread === 0} onClick={() => perform(markAllNotificationsRead, 'تم تعليم جميع الإشعارات كمقروءة.', { closeAfter: false })}><Bell size={15} /> قراءة الكل ({unread})</button>}
      </div>
      {loading || (loadedTab !== tab && !error) ? <div className="empty-state">جاري تحميل البيانات...</div> : error ? <div className="alert-box alert-error" role="alert">{error}</div> : !pageRows.length ? <div className="empty-state">لا توجد نتائج مطابقة</div> : <div className="table-wrap" style={{ minWidth: 0, maxWidth: '100%', overflowX: 'auto' }}><table>
        {isNotes ? <><thead><tr><th>التصنيف / المحتوى</th><th>خط العمل</th><th>المرسل</th><th>التاريخ</th><th>الحالة</th><th>الإجراءات</th></tr></thead><tbody>{pageRows.map((note) => <tr key={note.id}>
          <td style={{ maxWidth: 320, overflowWrap: 'anywhere' }}><strong>{NOTE_CATEGORY[note.category] || note.category}</strong><div style={{ whiteSpace: 'pre-wrap', marginTop: 4 }}>{note.content}</div></td><td>{note.work_line_name || '—'}</td><td>{note.is_anonymous ? <span className="badge badge-gray"><Lock size={12} /> مجهول الهوية</span> : noteAuthor(note)}</td><td>{dateTime(note.created_at)}</td><td><NoteBadge status={note.status} /></td><td><div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}><button type="button" className="btn btn-ghost btn-sm" onClick={() => open('note', note)}>التفاصيل</button>{canUpdate && note.status !== 'RESOLVED' && <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={() => { open('noteStatus', note); setForm({ status: note.status === 'OPEN' ? 'IN_REVIEW' : 'RESOLVED' }); }}>تحديث الحالة</button>}</div></td>
        </tr>)}</tbody></> : tab === 'announcements' ? <><thead><tr><th>العنوان / النص</th><th>القسم</th><th>النوع</th><th>الناشر</th><th>التاريخ</th></tr></thead><tbody>{pageRows.map((a) => <tr key={a.id}><td style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}><strong>{a.title}</strong><div>{a.content}</div></td><td>{a.target_department_name || (a.target_department ? 'قسم محدد' : 'كل الأقسام')}</td><td><span className={`badge badge-${a.is_emergency ? 'red' : 'cyan'}`}>{a.is_emergency ? 'طوارئ' : 'تعميم'}</span></td><td>{a.created_by_name || '—'}</td><td>{dateTime(a.created_at)}</td></tr>)}</tbody></> : <><thead><tr><th>الإشعار</th><th>الأولوية</th><th>التاريخ</th><th>الحالة</th><th>الإجراء</th></tr></thead><tbody>{pageRows.map((n) => <tr key={n.id}><td style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}><strong>{n.title}</strong><div>{n.message}</div></td><td><span className={`badge badge-${n.priority === 'CRITICAL' ? 'red' : n.priority === 'HIGH' ? 'amber' : 'gray'}`}>{({ LOW: 'منخفضة', NORMAL: 'عادية', HIGH: 'عالية', CRITICAL: 'حرجة' })[n.priority] || n.priority}</span></td><td>{dateTime(n.created_at)}</td><td>{n.is_read ? 'مقروء' : 'غير مقروء'}</td><td>{!n.is_read && <button className="btn btn-ghost btn-sm" type="button" disabled={busy} onClick={() => perform(() => markNotificationRead(n.id), 'تم تعليم الإشعار كمقروء.', { closeAfter: false })}>تحديد كمقروء</button>}</td></tr>)}</tbody></>}
      </table></div>}
      {!loading && loadedTab === tab && !error && <div className="pagination" style={{ flexWrap: 'wrap', display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 12, marginTop: 16 }}><button type="button" className="btn btn-ghost btn-sm" disabled={currentPage <= 1} onClick={() => setPage(currentPage - 1)}>السابق</button><span>صفحة {currentPage} / {totalPages} — {filtered.length} نتيجة</span><button type="button" className="btn btn-ghost btn-sm" disabled={currentPage >= totalPages} onClick={() => setPage(currentPage + 1)}>التالي</button></div>}
    </>}
    {dialog && <Dialog busy={busy} close={close} title={({ note: 'تفاصيل البلاغ', noteStatus: 'تحديث حالة البلاغ', announcement: 'نشر تعميم جديد', emergency: 'إعداد بث الطوارئ — 1 من 2', emergencyConfirm: 'التأكيد النهائي للبث — 2 من 2', emergencyUncertain: 'نتيجة البث غير مؤكدة' })[dialog.type]}>
      {dialog.type === 'note' && <><p><strong>{NOTE_CATEGORY[dialog.item.category]}</strong></p><p style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', margin: '12px 0' }}>{dialog.item.content}</p><p>المرسل: {noteAuthor(dialog.item)}</p><p>خط العمل: {dialog.item.work_line_name || '—'}</p><p>تاريخ البلاغ: {dateTime(dialog.item.created_at)}</p><NoteBadge status={dialog.item.status} />{dialog.item.category === 'MALFUNCTION' && noteImageUrl(dialog.item.image) && <img src={noteImageUrl(dialog.item.image)} alt="صورة البلاغ الفني" referrerPolicy="no-referrer" style={{ display: 'block', marginTop: 16, maxWidth: '100%', maxHeight: 360, objectFit: 'contain' }} />}</>}
      {dialog.type === 'noteStatus' && canUpdate && <form onSubmit={(e) => { e.preventDefault(); if (['IN_REVIEW', 'RESOLVED'].includes(form.status)) perform(() => updateWorkerNoteStatus(dialog.item.id, form.status), 'تم تحديث حالة البلاغ.'); }}><p style={{ marginBottom: 12 }}>الحالة الحالية: <NoteBadge status={dialog.item.status} /></p><Field label="الحالة الجديدة"><select className="form-select" value={form.status || ''} disabled={busy} onChange={(e) => change('status', e.target.value)}>{dialog.item.status === 'OPEN' && <option value="IN_REVIEW">قيد المراجعة</option>}<option value="RESOLVED">تم الحل</option></select></Field><div className="modal-actions"><button type="button" className="btn btn-ghost" onClick={close} disabled={busy}>إلغاء</button><button className="btn btn-primary" disabled={busy} type="submit">حفظ الحالة</button></div></form>}
      {dialog.type === 'announcement' && canAnnounce && <form onSubmit={submitAnnouncement}><Field label="العنوان *"><input required maxLength={200} className="form-input" value={form.title} disabled={busy} onChange={(e) => change('title', e.target.value)} /></Field><Field label="نص التعميم *"><textarea required className="form-textarea" rows={4} value={form.content} disabled={busy} onChange={(e) => change('content', e.target.value)} /></Field><Field label="القسم المستهدف"><select className="form-select" value={form.department} disabled={busy || lookupLoading} onChange={(e) => change('department', e.target.value)}><option value="">كل الأقسام</option>{departments.map((d) => <option key={d.id} value={String(d.id)}>{d.name}</option>)}</select></Field>{lookupError && <div className="alert-box alert-error">{lookupError}<button type="button" className="btn btn-ghost btn-sm" onClick={() => setLookupRefresh((n) => n + 1)}>إعادة المحاولة</button></div>}<div className="modal-actions"><button type="button" className="btn btn-ghost" disabled={busy} onClick={close}>إلغاء</button><button type="submit" className="btn btn-primary" disabled={busy || lookupLoading || Boolean(lookupError) || !form.title?.trim() || !form.content?.trim()}>نشر التعميم</button></div></form>}
      {dialog.type === 'emergency' && canBroadcast && <form onSubmit={(e) => { e.preventDefault(); if (emergencyValid && !lookupLoading && !lookupError) { setDialog({ type: 'emergencyConfirm' }); change('confirmed', false); } }}><Field label="الموقع المستهدف *"><select required className="form-select" value={form.site} onChange={(e) => change('site', e.target.value)}><option value="">اختر النطاق صراحةً...</option><option value="all">جميع مواقع المنشأة</option>{sites.map((s) => <option key={s.id} value={String(s.id)}>{s.name}</option>)}</select></Field><Field label="عنوان الطوارئ *"><input required maxLength={200} className="form-input" value={form.title} onChange={(e) => change('title', e.target.value)} /></Field><Field label="رسالة الطوارئ *"><textarea required rows={4} className="form-textarea" value={form.message} onChange={(e) => change('message', e.target.value)} /></Field><p>نمط الإنذار: <span className="mono">SOS_CONTINUOUS</span></p><div className="modal-actions"><button type="button" className="btn btn-ghost" onClick={close}>إلغاء</button><button type="submit" className="btn btn-danger" disabled={!emergencyValid || lookupLoading || Boolean(lookupError)}>مراجعة البث قبل الإرسال</button></div></form>}
      {dialog.type === 'emergencyConfirm' && canBroadcast && <form onSubmit={submitEmergency}><div className="alert-box alert-warning">تنبيه: هذا الإجراء يرسل أمر طوارئ فعليًا إلى نطاق الأجهزة المحدد. تأكد من صحة النطاق والرسالة.</div><p style={{ marginTop: 14 }}>النطاق: <strong>{scopeLabel}</strong></p><p>العنوان: {form.title}</p><p style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>الرسالة: {form.message}</p><label style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 14 }}><input type="checkbox" checked={form.confirmed} disabled={busy} onChange={(e) => change('confirmed', e.target.checked)} /> راجعت النطاق والرسالة وأؤكد إرسال أمر الطوارئ.</label><div className="modal-actions"><button type="button" className="btn btn-ghost" disabled={busy} onClick={() => { setDialog({ type: 'emergency' }); change('confirmed', false); }}>رجوع</button><button type="submit" className="btn btn-danger" disabled={busy || !emergencyValid || !form.confirmed || lookupLoading || Boolean(lookupError)}> {busy ? 'جاري الإرسال...' : 'إرسال أمر الطوارئ الآن'}</button></div></form>}
      {dialog.type === 'emergencyUncertain' && <p>أغلق النافذة وراجع حالة الطلب في سجل التدقيق قبل اتخاذ قرار بإرسال جديد.</p>}
      {dialogError && <div className="alert-box alert-error" role="alert" style={{ marginTop: 12 }}>{dialogError}</div>}
    </Dialog>}
  </div>;
}
