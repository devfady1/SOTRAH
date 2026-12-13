import React, { useEffect, useRef, useState } from 'react';
import { RefreshCw, Plus, ShieldAlert } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { canAccess } from '../utils/rbac';
import { formatApiError } from '../api/client';
import { getTenantManagers, createTenantManager, updateTenantManager, getTenantAuditLogs } from '../api/tenantAdminApi';
import { getVitalThresholds, updateVitalThresholds } from '../api/iotSafetyApi';

const ROLES = { FACTORY_OWNER: 'مالك المنشأة', MANAGER: 'مدير عام', HR_MANAGER: 'مدير الموارد البشرية', SAFETY_MEDICAL: 'مسؤول السلامة والطب', SUPERVISOR: 'مشرف', SENIOR: 'مراقب خط' };
const ASSIGNABLE = Object.keys(ROLES).filter((r) => r !== 'FACTORY_OWNER');
const ALIASES = { COMPANY_ADMIN: 'FACTORY_OWNER', SAFETY_OFFICER: 'SAFETY_MEDICAL', MEDICAL_STAFF: 'SAFETY_MEDICAL', FIELD_SUPERVISOR: 'SUPERVISOR' };
const canonical = (role) => ALIASES[role] || role;
const FIELDS = [
  ['hr_min', 'الحد الأدنى لنبض القلب', 'نبضة/دقيقة'], ['hr_max', 'الحد الأعلى لنبض القلب', 'نبضة/دقيقة'],
  ['rr_min', 'الحد الأدنى لمعدل التنفس', 'نفس/دقيقة'], ['rr_max', 'الحد الأعلى لمعدل التنفس', 'نفس/دقيقة'],
  ['temp_max', 'الحد الأعلى لدرجة الحرارة', '°C'], ['battery_low_pct', 'حد انخفاض البطارية', '%'],
  ['gateway_offline_minutes', 'مدة انقطاع البوابة قبل التنبيه', 'دقيقة'],
];
const PAGE_SIZE = 10;
const AUDIT_PAGE_SIZE = 20;
const EMPTY_FILTER = { action: '', actor: '', module: '', date_from: '', date_to: '' };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const dateTime = (v) => v ? new Date(v).toLocaleString('ar-EG') : '—';
const errorText = (err, fallback) => formatApiError(err, fallback) || fallback;
const sameId = (a,b) => a != null && b != null && String(a) === String(b);
export function visibleSettingsTabs(role) {
  return role === 'FACTORY_OWNER' ? ['managers','audit','thresholds'] : role === 'SAFETY_MEDICAL' ? ['thresholds'] : [];
}
export function managerPayload(form, target, userId) {
  const create = !target;
  const data = { first_name: form.first_name.trim(), last_name: form.last_name.trim(), phone_number: form.phone_number.trim(), job_title: form.job_title.trim() };
  if (!data.first_name || !data.last_name) throw new Error('الاسم الأول واسم العائلة مطلوبان.');
  if (create) {
    if (!form.email.trim() || !form.email.includes('@')) throw new Error('أدخل بريدًا إلكترونيًا صحيحًا.');
    if (form.password.length < 8) throw new Error('كلمة المرور لا تقل عن 8 أحرف.');
    if (!ASSIGNABLE.includes(form.role)) throw new Error('الدور غير مسموح.');
    return { ...data, email: form.email.trim(), password: form.password, role: form.role };
  }
  // Protect existing owner accounts, including the signed-in owner; profile fields remain editable.
  if (!sameId(target.id, userId) && canonical(target.role) !== 'FACTORY_OWNER') {
    if (!ASSIGNABLE.includes(form.role)) throw new Error('الدور غير مسموح.');
    if (form.role !== canonical(target.role)) data.role = form.role;
    if (form.is_active !== target.is_active) data.is_active = form.is_active;
  }
  return Object.fromEntries(Object.entries(data).filter(([k,v]) => v !== (target[k] ?? '')));
}
export function thresholdValues(result) {
  const t = result?.thresholds;
  if (!t || FIELDS.some(([k]) => t[k] == null || String(t[k]).trim() === '' || !Number.isFinite(Number(t[k])))) throw new Error('استجابة الحدود الحيوية غير مكتملة.');
  return Object.fromEntries(FIELDS.map(([k]) => [k,String(t[k])]));
}
export function thresholdPatch(form, baseline) {
  const values = {};
  for (const [k,label] of FIELDS) {
    const raw = String(form[k] ?? '').trim(); const n = Number(raw);
    if (!raw || !Number.isFinite(n) || n < 0 || (k !== 'temp_max' && !Number.isInteger(n))) throw new Error(`قيمة غير صالحة: ${label}`);
    if (k === 'battery_low_pct' && n > 100) throw new Error('نسبة البطارية يجب أن تكون بين 0 و100.');
    if (k === 'gateway_offline_minutes' && n < 1) throw new Error('مدة الانقطاع يجب أن تكون دقيقة واحدة على الأقل.');
    if (Number(baseline[k]) !== n) values[k] = n;
  }
  if (Number(form.hr_min) >= Number(form.hr_max) || Number(form.rr_min) >= Number(form.rr_max)) throw new Error('الحد الأدنى يجب أن يكون أصغر من الحد الأعلى.');
  return values;
}
async function loadManagers(cancelled) {
  const rows = new Map();
  for (let page = 1; ; page++) {
    const result = await getTenantManagers({page});
    if (cancelled()) return [];
    if (!Array.isArray(result.items)) throw new Error('استجابة قائمة الحسابات غير صالحة.');
    const count = Number(result.count ?? result.items.length), before = rows.size;
    if (!Number.isSafeInteger(count) || count < 0) throw new Error('عدد الحسابات غير صالح.');
    for (const item of result.items) { if (!item.id) throw new Error('معرف حساب غير صالح.'); rows.set(String(item.id),item); }
    if (rows.size >= count) return [...rows.values()].filter((item) => Object.hasOwn(ROLES,canonical(item.role)));
    if (before === rows.size) throw new Error('تعذر تحميل باقي الحسابات.');
  }
}
function Field({label,children}) { return <label className="form-group" style={{display:'block'}}><span className="form-label">{label}</span>{children}</label>; }
function Dialog({title,close,busy,children}) { return <div className="modal-overlay" onKeyDown={(e)=>{if(e.key==='Escape'&&!busy)close();}}><section className="modal-box" role="dialog" aria-modal="true" aria-labelledby="settings-dialog-title"><div className="modal-header"><h2 className="modal-title" id="settings-dialog-title">{title}</h2><button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={close}>إغلاق</button></div>{children}</section></div>; }
function Pager({page,count,size,onPage}) { const max=Math.max(1,Math.ceil(count/size)); return <div className="pagination"><button className="page-btn" disabled={page<=1} onClick={()=>onPage(page-1)}>السابق</button><span>صفحة {page} / {max} — {count} نتيجة</span><button className="page-btn" disabled={page>=max} onClick={()=>onPage(page+1)}>التالي</button></div>; }
export default function SettingsAuditPage() {
  const { user,normalizedRole,orgId }=useAuth();
  if (!user || !orgId || !canAccess(normalizedRole,'settings') || !visibleSettingsTabs(normalizedRole).length) return null;
  return <SettingsContent key={`${orgId}:${user.id}:${normalizedRole}`} role={normalizedRole} userId={user.id}/>;
}
function SettingsContent({role,userId}) {
  const tabs=visibleSettingsTabs(role), [tab,setTab]=useState(tabs[0]);
  const [revision,setRevision]=useState(0), [notice,setNotice]=useState('');
  const names={managers:'المديرون والصلاحيات',audit:'سجل التدقيق',thresholds:'الحدود الحيوية'};
  return <><div className="page-header"><div><h1 className="page-title">المديرون والتدقيق والحدود الحيوية</h1><p className="page-subtitle">إدارة صلاحيات المنشأة ومراجعة العمليات وإعدادات السلامة</p></div></div>
    <div className="tabs" style={{flexWrap:'wrap'}}>{tabs.map(t=><button key={t} className={`tab ${tab===t?'active':''}`} onClick={()=>{setTab(t);setNotice('');}}>{names[t]}</button>)}</div>
    {notice&&<div className="alert-box alert-success" role="status">{notice}</div>}
    {tab==='managers'&&role==='FACTORY_OWNER'&&<Managers userId={userId} onSaved={setNotice}/>}
    {tab==='audit'&&role==='FACTORY_OWNER'&&<Audit/>}
    {tab==='thresholds'&&<Thresholds revision={revision} onReload={()=>setRevision(v=>v+1)} onSaved={setNotice}/>}
  </>;
}
function Managers({userId,onSaved}) {
  const [rows,setRows]=useState([]),[loading,setLoading]=useState(true),[error,setError]=useState(''),[reload,setReload]=useState(0);
  const [search,setSearch]=useState(''),[roleFilter,setRoleFilter]=useState(''),[active,setActive]=useState(''),[page,setPage]=useState(1);
  const [dialog,setDialog]=useState(null),[form,setForm]=useState({}),[formError,setFormError]=useState(''),[busy,setBusy]=useState(false);
  const lock=useRef(false), alive=useRef(true);
  useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
  useEffect(()=>{let stop=false;setLoading(true);setError('');setRows([]);loadManagers(()=>stop).then(r=>{if(!stop)setRows(r);}).catch(e=>{if(!stop)setError(errorText(e,'تعذر تحميل الحسابات'));}).finally(()=>{if(!stop)setLoading(false);});return()=>{stop=true;};},[reload]);
  const q=search.trim().toLowerCase();
  const filtered=rows.filter(r=>(!q||[r.full_name,r.email,r.job_title].some(v=>String(v||'').toLowerCase().includes(q)))&&(!roleFilter||canonical(r.role)===roleFilter)&&(!active||String(r.is_active)===active));
  const safePage=Math.min(page,Math.max(1,Math.ceil(filtered.length/PAGE_SIZE)));
  function open(target=null) {setDialog({target});setForm({email:target?.email||'',first_name:target?.first_name||'',last_name:target?.last_name||'',password:'',role:canonical(target?.role)||'MANAGER',phone_number:target?.phone_number||'',job_title:target?.job_title||'',is_active:target?.is_active??true});setFormError('');}
  function close(){if(!lock.current){setDialog(null);setForm({});setFormError('');}}
  const change=(k,v)=>{setForm(f=>({...f,[k]:v}));setFormError('');};
  async function save(e){e.preventDefault();if(lock.current||!dialog)return;let payload;try{payload=managerPayload(form,dialog.target,userId);}catch(err){setFormError(err.message);return;}
    if(!Object.keys(payload).length){setFormError('لا توجد تغييرات للحفظ.');return;}
    if(dialog.target&&('role'in payload||'is_active'in payload)&&!window.confirm('تأكيد تغيير صلاحية أو حالة هذا الحساب؟'))return;
    lock.current=true;setBusy(true);setFormError('');try{if(dialog.target)await updateTenantManager(dialog.target.id,payload);else await createTenantManager(payload);if(alive.current){setDialog(null);setForm({});onSaved('تم حفظ الحساب بنجاح. راجع سجل التدقيق.');setPage(1);setReload(v=>v+1);}}catch(err){if(alive.current)setFormError(errorText(err,'تعذر حفظ الحساب'));}finally{lock.current=false;if(alive.current)setBusy(false);}}
  const protectedRole=dialog?.target&&(sameId(dialog.target.id,userId)||canonical(dialog.target.role)==='FACTORY_OWNER');
  return <><div className="filters-bar" style={{flexWrap:'wrap'}}><input className="search-input" aria-label="بحث الحسابات" placeholder="بحث بالاسم أو البريد..." value={search} onChange={e=>{setSearch(e.target.value);setPage(1);}}/><select className="form-select" aria-label="الدور" value={roleFilter} onChange={e=>{setRoleFilter(e.target.value);setPage(1);}}><option value="">كل الأدوار</option>{Object.entries(ROLES).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select><select className="form-select" aria-label="حالة الحساب" value={active} onChange={e=>{setActive(e.target.value);setPage(1);}}><option value="">كل الحالات</option><option value="true">نشط</option><option value="false">معطل</option></select><button className="btn btn-ghost" onClick={()=>{setSearch('');setRoleFilter('');setActive('');setPage(1);}}>إعادة ضبط</button><button className="btn btn-ghost" disabled={loading} onClick={()=>setReload(v=>v+1)}><RefreshCw size={15}/> تحديث</button><button className="btn btn-primary" disabled={loading||!!error} onClick={()=>open()}><Plus size={16}/> إنشاء مدير</button></div>
    <p className="page-subtitle">حسابات الإدارة والإشراف فقط؛ إدارة العمال من شاشة القوى العاملة. أدوار المالك الحالية محمية من التغيير هنا.</p>
    {loading?<div className="empty-state">جارٍ التحميل...</div>:error?<div className="alert-box alert-error">{error}</div>:<><div className="table-wrap" style={{overflowX:'auto'}}><table style={{minWidth:780}}><thead><tr><th>الاسم</th><th>البريد</th><th>الدور</th><th>المسمى الوظيفي</th><th>الحالة</th><th>الإجراءات</th></tr></thead><tbody>{filtered.slice((safePage-1)*PAGE_SIZE,safePage*PAGE_SIZE).map(r=><tr key={r.id}><td>{r.full_name||r.email}{sameId(r.id,userId)&&' (حسابك)'}</td><td dir="ltr">{r.email}</td><td>{ROLES[canonical(r.role)]||r.role}</td><td>{r.job_title||'—'}</td><td><span className={`badge badge-${r.is_active?'green':'gray'}`}>{r.is_active?'نشط':'معطل'}</span></td><td><button className="btn btn-ghost btn-sm" onClick={()=>open(r)}>تعديل</button></td></tr>)}</tbody></table></div>{!filtered.length&&<div className="empty-state">لا توجد حسابات مطابقة</div>}<Pager page={safePage} count={filtered.length} size={PAGE_SIZE} onPage={setPage}/></>}
    {dialog&&<Dialog title={dialog.target?'تعديل حساب إداري':'إنشاء حساب إداري'} busy={busy} close={close}><form onSubmit={save}><fieldset disabled={busy} style={{border:0,padding:0,margin:0}}><div className="grid-2"><Field label="الاسم الأول *"><input className="form-input" required value={form.first_name} onChange={e=>change('first_name',e.target.value)}/></Field><Field label="اسم العائلة *"><input className="form-input" required value={form.last_name} onChange={e=>change('last_name',e.target.value)}/></Field></div><Field label="البريد الإلكتروني *"><input className="form-input" dir="ltr" type="email" required readOnly={!!dialog.target} value={form.email} onChange={e=>change('email',e.target.value)}/></Field>
      {!dialog.target&&<Field label="كلمة المرور * (8 أحرف على الأقل)"><input className="form-input" type="password" autoComplete="new-password" required minLength={8} value={form.password} onChange={e=>change('password',e.target.value)}/></Field>}
      <Field label="الدور *"><select className="form-select" disabled={!!protectedRole} value={form.role} onChange={e=>change('role',e.target.value)}>{protectedRole&&<option value={form.role}>{ROLES[form.role]||form.role}</option>}{!protectedRole&&ASSIGNABLE.map(r=><option key={r} value={r}>{ROLES[r]}</option>)}</select></Field><div className="grid-2"><Field label="رقم الهاتف"><input className="form-input" dir="ltr" value={form.phone_number} onChange={e=>change('phone_number',e.target.value)}/></Field><Field label="المسمى الوظيفي"><input className="form-input" value={form.job_title} onChange={e=>change('job_title',e.target.value)}/></Field></div>
      {dialog.target&&<label className="form-group"><input type="checkbox" disabled={!!protectedRole} checked={form.is_active} onChange={e=>change('is_active',e.target.checked)}/> حساب نشط</label>}{protectedRole&&<div className="alert-box alert-warning">لا يمكن تغيير دور المالك أو تعطيل حسابه من هذه الشاشة.</div>}</fieldset>{formError&&<div className="alert-box alert-error" role="alert">{formError}</div>}<div className="modal-actions"><button className="btn btn-ghost" type="button" disabled={busy} onClick={close}>إلغاء</button><button className="btn btn-primary" disabled={busy} type="submit">{busy?'جارٍ الحفظ...':'تأكيد وحفظ'}</button></div></form></Dialog>}
  </>;
}
function Audit(){
  const [draft,setDraft]=useState({...EMPTY_FILTER}),[filters,setFilters]=useState({...EMPTY_FILTER}),[page,setPage]=useState(1),[reload,setReload]=useState(0);
  const [rows,setRows]=useState([]),[count,setCount]=useState(0),[loading,setLoading]=useState(true),[error,setError]=useState(''),[filterError,setFilterError]=useState(''),[detail,setDetail]=useState(null);
  useEffect(()=>{let stop=false;setLoading(true);setRows([]);setError('');const params={page,...Object.fromEntries(Object.entries(filters).filter(([,v])=>v))};getTenantAuditLogs(params).then(r=>{if(stop)return;if(!Array.isArray(r.items))throw new Error('استجابة سجل التدقيق غير صالحة');setRows(r.items);setCount(Number(r.count??r.items.length));}).catch(e=>{if(!stop)setError(errorText(e,'تعذر تحميل سجل التدقيق'));}).finally(()=>{if(!stop)setLoading(false);});return()=>{stop=true;};},[filters,page,reload]);
  function apply(e){e.preventDefault();const clean=Object.fromEntries(Object.entries(draft).map(([k,v])=>[k,v.trim()]));if(clean.actor&&!UUID.test(clean.actor)){setFilterError('معرف المنفذ يجب أن يكون UUID صالحًا.');return;}if(clean.date_from&&clean.date_to&&clean.date_from>clean.date_to){setFilterError('تاريخ البداية يجب ألا يتجاوز النهاية.');return;}setFilterError('');setPage(1);setFilters(clean);}
  return <><form onSubmit={apply}><div className="card"><div className="grid-3">{[['action','الإجراء (Action)','text'],['actor','معرف المنفذ (UUID)','text'],['module','الوحدة (Module)','text'],['date_from','من تاريخ','date'],['date_to','إلى تاريخ','date']].map(([k,label,type])=><Field key={k} label={label}><input className="form-input" dir="ltr" type={type} value={draft[k]} onChange={e=>setDraft(v=>({...v,[k]:e.target.value}))}/></Field>)}</div><div className="modal-actions"><button type="submit" className="btn btn-primary">تطبيق الفلاتر</button><button type="button" className="btn btn-ghost" onClick={()=>{setDraft({...EMPTY_FILTER});setFilters({...EMPTY_FILTER});setPage(1);setFilterError('');}}>إعادة ضبط</button><button type="button" className="btn btn-ghost" disabled={loading} onClick={()=>{setPage(1);setReload(v=>v+1);}}><RefreshCw size={15}/> تحديث</button></div>{filterError&&<div className="alert-box alert-error">{filterError}</div>}</div></form>
    {loading?<div className="empty-state">جارٍ تحميل سجل التدقيق...</div>:error?<div className="alert-box alert-error">{error}<button className="btn btn-ghost btn-sm" onClick={()=>{setPage(1);setReload(v=>v+1);}}>إعادة المحاولة</button></div>:<><div className="table-wrap" style={{overflowX:'auto'}}><table style={{minWidth:900}}><thead><tr><th>المنفذ</th><th>الإجراء</th><th>الوحدة</th><th>الهدف</th><th>IP</th><th>الوقت</th><th>التفاصيل</th></tr></thead><tbody>{rows.map(r=><tr key={r.id}><td>{r.actor_name||'النظام'}<div dir="ltr">{r.actor_email||'—'}</div></td><td>{r.action}</td><td>{r.module}</td><td>{r.target_type} — {r.target_label||'—'}</td><td dir="ltr">{r.ip_address||'—'}</td><td>{dateTime(r.created_at)}</td><td><button className="btn btn-ghost btn-sm" onClick={()=>setDetail(r)}>تفاصيل</button></td></tr>)}</tbody></table></div>{!rows.length&&<div className="empty-state">لا توجد سجلات مطابقة</div>}<Pager page={page} size={AUDIT_PAGE_SIZE} count={count} onPage={setPage}/></>}
    {detail&&<Dialog title="تفاصيل سجل التدقيق" close={()=>setDetail(null)}><dl style={{overflowWrap:'anywhere'}}>{[['المنفذ',detail.actor_name],['البريد',detail.actor_email],['معرف المنفذ',detail.actor],['الإجراء',detail.action],['الوحدة',detail.module],['نوع الهدف',detail.target_type],['الهدف',detail.target_label],['معرف الهدف',detail.target_id],['IP',detail.ip_address],['الوقت',dateTime(detail.created_at)]].map(([k,v])=><React.Fragment key={k}><dt className="form-label">{k}</dt><dd style={{margin:'0 0 10px'}}>{v??'—'}</dd></React.Fragment>)}</dl><div className="form-label">البيانات الإضافية (Metadata)</div><pre dir="ltr" style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere',maxHeight:240,overflow:'auto'}}>{JSON.stringify(detail.metadata??{},null,2)}</pre><div className="modal-actions"><button className="btn btn-ghost" onClick={()=>setDetail(null)}>إغلاق</button></div></Dialog>}
  </>;
}
function Thresholds({revision,onReload,onSaved}){
  const [baseline,setBaseline]=useState(null),[form,setForm]=useState({}),[loading,setLoading]=useState(true),[error,setError]=useState(''),[saveError,setSaveError]=useState(''),[pending,setPending]=useState(null),[busy,setBusy]=useState(false);
  const lock=useRef(false),alive=useRef(true);
  useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
  useEffect(()=>{let stop=false;setLoading(true);setBaseline(null);setError('');setSaveError('');getVitalThresholds().then(r=>{if(!stop){const v=thresholdValues(r);setBaseline(v);setForm(v);}}).catch(e=>{if(!stop)setError(errorText(e,'تعذر تحميل الحدود الحيوية'));}).finally(()=>{if(!stop)setLoading(false);});return()=>{stop=true;};},[revision]);
  const dirty=baseline&&FIELDS.some(([k])=>Number(form[k])!==Number(baseline[k])||String(form[k]).trim()==='');
  function review(e){e.preventDefault();if(!baseline||lock.current)return;try{const patch=thresholdPatch(form,baseline);if(!Object.keys(patch).length)throw new Error('لا توجد تغييرات للحفظ.');setSaveError('');setPending(patch);}catch(err){setSaveError(err.message);}}
  async function save(){if(!pending||lock.current)return;lock.current=true;setBusy(true);setSaveError('');try{const r=await updateVitalThresholds(pending);if(alive.current){const v=thresholdValues(r);setBaseline(v);setForm(v);setPending(null);onSaved('تم حفظ الحدود الحيوية. راجع سجل التدقيق إن كانت لديك الصلاحية.');}}catch(e){if(alive.current)setSaveError(errorText(e,'تعذر تأكيد حفظ الحدود؛ حدّث البيانات قبل إعادة المحاولة.'));}finally{lock.current=false;if(alive.current)setBusy(false);}}
  return <><div className="alert-box alert-warning"><ShieldAlert size={18}/> هذه الحدود تؤثر على توليد تنبيهات السلامة للمنشأة بالكامل. لا تغيّرها إلا وفق إعدادات السلامة المعتمدة. القيم المعروضة من السيرفر وليست توصيات طبية.</div><div className="card"><div className="page-header"><h2 className="page-title" style={{fontSize:'1.1rem'}}>الحدود المرجعية الحالية</h2><button className="btn btn-ghost" disabled={loading||busy} onClick={()=>{if(!dirty||window.confirm('تجاهل التعديلات غير المحفوظة؟'))onReload();}}><RefreshCw size={15}/> تحديث البيانات</button></div>{loading?<div className="empty-state">جارٍ التحميل...</div>:error?<div className="alert-box alert-error">{error}</div>:baseline&&<form onSubmit={review}><div className="grid-2">{FIELDS.map(([k,label,unit])=><Field key={k} label={`${label} (${unit})`}><input className="form-input" dir="ltr" type="number" required min={k==='gateway_offline_minutes'?1:0} max={k==='battery_low_pct'?100:undefined} step={k==='temp_max'?'any':1} disabled={busy} value={form[k]} onChange={e=>{setForm(f=>({...f,[k]:e.target.value}));setSaveError('');}}/><small className="page-subtitle">القيمة المحفوظة: {baseline[k]}</small></Field>)}</div>{saveError&&!pending&&<div className="alert-box alert-error">{saveError}</div>}<div className="modal-actions"><button type="button" className="btn btn-ghost" disabled={!dirty||busy} onClick={()=>{setForm({...baseline});setSaveError('');}}>استرجاع القيم المحفوظة</button><button type="submit" className="btn btn-primary" disabled={!dirty||busy}>مراجعة وحفظ الحدود</button></div></form>}</div>
    {pending&&<Dialog title="تأكيد تحديث الحدود الحيوية" busy={busy} close={()=>{if(!lock.current)setPending(null);}}><div className="alert-box alert-warning">سيطبق التغيير على المنشأة بالكامل. تأكد من القيم المعتمدة قبل الحفظ.</div><div className="table-wrap"><table><thead><tr><th>المؤشر</th><th>القيمة الحالية</th><th>القيمة الجديدة</th></tr></thead><tbody>{FIELDS.filter(([k])=>Object.hasOwn(pending,k)).map(([k,label])=><tr key={k}><td>{label}</td><td>{baseline[k]}</td><td>{pending[k]}</td></tr>)}</tbody></table></div>{saveError&&<div className="alert-box alert-error">{saveError}</div>}<div className="modal-actions"><button className="btn btn-ghost" disabled={busy} onClick={()=>setPending(null)}>رجوع</button><button className="btn btn-danger" disabled={busy} onClick={save}>{busy?'جارٍ الحفظ...':'تأكيد التحديث'}</button></div></Dialog>}
  </>;
}
