import React, { useState, useEffect, useCallback } from 'react';
import {
  CalendarClock,
  Layers,
  ArrowLeftRight,
  Plus,
  Edit2,
  Trash2,
  Users,
  Clock,
  CheckCircle2,
} from 'lucide-react';
import {
  getShiftTemplates,
  createShiftTemplate,
  updateShiftTemplate,
  deleteShiftTemplate,
  getSchedules,
  bulkSaveSchedules,
  deleteSchedule,
  getTransfers,
  createTransfer,
  updateTransfer,
  deleteTransfer,
} from '../api/shiftsApi';
import { getSites, getWorkLines } from '../api/orgApi';
import { getEmployees } from '../api/workforceApi';
import { formatApiError } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { isManagementOrHR, isSupervisorOrAbove } from '../utils/rbac';
import Modal from '../components/common/Modal';
import StatusBadge from '../components/common/StatusBadge';
import { useToast } from '../components/common/Toast';

const SHIFT_TYPES = [
  { code: 'MORNING', label: 'صباحي (Morning)' },
  { code: 'EVENING', label: 'مسائي (Evening)' },
  { code: 'NIGHT', label: 'ليلي (Night)' },
];

const getTodayStr = () => new Date().toISOString().slice(0, 10);
const addDaysStr = (baseStr, days) => {
  const d = new Date(baseStr);
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
};

export default function ScheduleBuilderPage() {
  const { user } = useAuth();
  const { showToast } = useToast();

  const canManageShifts = isManagementOrHR(user?.role);
  const canCreateTransfer = isSupervisorOrAbove(user?.role) && user?.role !== 'SAFETY_MEDICAL';

  const [activeTab, setActiveTab] = useState('builder');
  const [loading, setLoading] = useState(true);

  // Reference Data
  const [templates, setTemplates] = useState([]);
  const [sites, setSites] = useState([]);
  const [workLines, setWorkLines] = useState([]);
  const [employees, setEmployees] = useState([]);

  // Schedule Builder State
  const [viewMode, setViewMode] = useState('employee'); // 'employee' | 'shift'
  const [dateFrom, setDateFrom] = useState(getTodayStr());
  const [dateTo, setDateTo] = useState(addDaysStr(getTodayStr(), 6));
  const [siteFilter, setSiteFilter] = useState('');
  const [groups, setGroups] = useState({});

  // Transfers State
  const [transfers, setTransfers] = useState([]);

  // Modals
  const [tplModal, setTplModal] = useState(null);
  const [tplForm, setTplForm] = useState({
    name: '',
    shift_type: 'MORNING',
    start_time: '08:00',
    end_time: '16:00',
    max_hours: '8.00',
    overtime_rate: '1.50',
    is_active: true,
  });

  const [bulkModalOpen, setBulkModalOpen] = useState(false);
  const [bulkForm, setBulkForm] = useState({
    selectedWorkerIds: [],
    site: '',
    work_line: '',
    shift_template: '',
    date_from: getTodayStr(),
    date_to: addDaysStr(getTodayStr(), 4),
    is_rest_day: false,
  });

  const [transferModal, setTransferModal] = useState(null);
  const [transferForm, setTransferForm] = useState({
    worker: '',
    from_line: '',
    to_line: '',
    start_dt: '',
    end_dt: '',
    reason: '',
    is_active: true,
  });

  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');

  const loadRefs = useCallback(async () => {
    const [tRes, sRes, lRes, eRes] = await Promise.all([
      getShiftTemplates({ page_size: 100 }).catch(() => ({ items: [] })),
      getSites({ page_size: 100 }).catch(() => ({ items: [] })),
      getWorkLines({ page_size: 200 }).catch(() => ({ items: [] })),
      getEmployees({ page_size: 200 }).catch(() => ({ items: [] })),
    ]);
    setTemplates(tRes.items || []);
    setSites(sRes.items || []);
    setWorkLines(lRes.items || []);
    setEmployees(eRes.items || []);
  }, []);

  const loadSchedules = useCallback(async () => {
    setLoading(true);
    try {
      const res = await getSchedules({
        view: viewMode,
        date_from: dateFrom || undefined,
        date_to: dateTo || undefined,
        site: siteFilter || undefined,
      });
      setGroups(res?.groups || {});
    } catch (err) {
      showToast(formatApiError(err, 'تعذر تحميل جدول الورديات'), 'error');
    } finally {
      setLoading(false);
    }
  }, [viewMode, dateFrom, dateTo, siteFilter, showToast]);

  const loadTransfers = useCallback(async () => {
    setLoading(true);
    try {
      const res = await getTransfers({ page_size: 100 });
      setTransfers(res.items || []);
    } catch (err) {
      showToast(formatApiError(err, 'تعذر تحميل التنقلات المؤقتة'), 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadRefs();
  }, [loadRefs]);

  useEffect(() => {
    if (activeTab === 'builder') loadSchedules();
    else if (activeTab === 'transfers') loadTransfers();
    else if (activeTab === 'templates') {
      setLoading(true);
      loadRefs().finally(() => setLoading(false));
    }
  }, [activeTab, loadSchedules, loadTransfers, loadRefs]);

  // Helper to resolve Group Title
  const getGroupLabel = (key, rows) => {
    if (viewMode === 'employee') {
      return rows[0]?.worker_name || key;
    }
    if (key === 'REST_DAY') return 'أيام الراحة الأسبوعية';
    const tpl = templates.find((t) => t.id === key);
    return rows[0]?.shift_name || tpl?.name || key;
  };

  // --- Template Handlers ---
  const openCreateTemplate = () => {
    setFormError('');
    setTplForm({
      name: '',
      shift_type: 'MORNING',
      start_time: '08:00',
      end_time: '16:00',
      max_hours: '8.00',
      overtime_rate: '1.50',
      is_active: true,
    });
    setTplModal({ mode: 'create' });
  };

  const openEditTemplate = (item) => {
    setFormError('');
    setTplForm({
      name: item.name || '',
      shift_type: item.shift_type || 'MORNING',
      start_time: (item.start_time || '08:00').slice(0, 5),
      end_time: (item.end_time || '16:00').slice(0, 5),
      max_hours: item.max_hours || '8.00',
      overtime_rate: item.overtime_rate || '1.50',
      is_active: item.is_active ?? true,
    });
    setTplModal({ mode: 'edit', item });
  };

  const handleSaveTemplate = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setFormError('');
    try {
      const payload = {
        ...tplForm,
        start_time: tplForm.start_time.length === 5 ? `${tplForm.start_time}:00` : tplForm.start_time,
        end_time: tplForm.end_time.length === 5 ? `${tplForm.end_time}:00` : tplForm.end_time,
      };
      if (tplModal.mode === 'create') {
        await createShiftTemplate(payload);
        showToast('تم إنشاء قالب الوردية بنجاح');
      } else {
        await updateShiftTemplate(tplModal.item.id, payload);
        showToast('تم تحديث قالب الوردية');
      }
      setTplModal(null);
      loadRefs();
    } catch (err) {
      setFormError(formatApiError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteTemplate = async (item) => {
    if (!window.confirm(`هل أنت متأكد من حذف قالب "${item.name}"؟`)) return;
    try {
      await deleteShiftTemplate(item.id);
      showToast('تم حذف قالب الوردية');
      loadRefs();
    } catch (err) {
      showToast(formatApiError(err), 'error');
    }
  };

  // --- Bulk Builder Handler ---
  const openBulkBuilder = () => {
    setFormError('');
    setBulkForm({
      selectedWorkerIds: employees.slice(0, 3).map((e) => e.user || e.user_details?.id).filter(Boolean),
      site: sites[0]?.id || '',
      work_line: '',
      shift_template: templates[0]?.id || '',
      date_from: dateFrom || getTodayStr(),
      date_to: dateTo || addDaysStr(getTodayStr(), 4),
      is_rest_day: false,
    });
    setBulkModalOpen(true);
  };

  const toggleWorkerCheck = (userId) => {
    setBulkForm((prev) => {
      const exists = prev.selectedWorkerIds.includes(userId);
      return {
        ...prev,
        selectedWorkerIds: exists
          ? prev.selectedWorkerIds.filter((id) => id !== userId)
          : [...prev.selectedWorkerIds, userId],
      };
    });
  };

  const handleBulkSubmit = async (e) => {
    e.preventDefault();
    if (bulkForm.selectedWorkerIds.length === 0) {
      setFormError('يرجى اختيار موظف واحد على الأقل.');
      return;
    }
    if (!bulkForm.is_rest_day && !bulkForm.shift_template) {
      setFormError('يرجى اختيار قالب الوردية لأيام العمل.');
      return;
    }

    // Generate date array from date_from to date_to (cap at 31 days safely)
    const dates = [];
    let cur = new Date(bulkForm.date_from);
    const end = new Date(bulkForm.date_to);
    if (cur > end) {
      setFormError('تاريخ البداية يجب أن يكون قبل أو يساوي تاريخ النهاية.');
      return;
    }
    while (cur <= end && dates.length < 31) {
      dates.push(cur.toISOString().slice(0, 10));
      cur.setDate(cur.getDate() + 1);
    }

    const schedules = [];
    for (const workerId of bulkForm.selectedWorkerIds) {
      for (const dateStr of dates) {
        schedules.push({
          worker: workerId,
          site: bulkForm.site,
          work_line: bulkForm.work_line || null,
          shift_template: bulkForm.is_rest_day ? null : bulkForm.shift_template,
          date: dateStr,
          is_rest_day: bulkForm.is_rest_day,
        });
      }
    }

    setSubmitting(true);
    setFormError('');
    try {
      const res = await bulkSaveSchedules(schedules);
      showToast(`تم الحفظ بنجاح: إنشاء ${res.created ?? 0} وتحديث ${res.updated ?? 0} وردية.`);
      setBulkModalOpen(false);
      loadSchedules();
    } catch (err) {
      setFormError(formatApiError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteSchedule = async (id) => {
    if (!window.confirm('هل تريد حذف هذه الوردية المجدولة؟')) return;
    try {
      await deleteSchedule(id);
      showToast('تم حذف الوردية');
      loadSchedules();
    } catch (err) {
      showToast(formatApiError(err), 'error');
    }
  };

  // --- Transfers Handlers ---
  const openCreateTransfer = () => {
    setFormError('');
    const now = new Date();
    const tomorrow = new Date(now.getTime() + 48 * 3600 * 1000);
    setTransferForm({
      worker: employees[0]?.user || employees[0]?.user_details?.id || '',
      from_line: workLines[0]?.id || '',
      to_line: workLines[1]?.id || workLines[0]?.id || '',
      start_dt: now.toISOString().slice(0, 16),
      end_dt: tomorrow.toISOString().slice(0, 16),
      reason: '',
      is_active: true,
    });
    setTransferModal({ mode: 'create' });
  };

  const handleSaveTransfer = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setFormError('');
    try {
      const payload = {
        ...transferForm,
        start_dt: new Date(transferForm.start_dt).toISOString(),
        end_dt: new Date(transferForm.end_dt).toISOString(),
      };
      if (transferModal.mode === 'create') {
        await createTransfer(payload);
        showToast('تم إصدار قرار النقل المؤقت بنجاح');
      } else {
        await updateTransfer(transferModal.item.id, payload);
        showToast('تم تحديث قرار النقل');
      }
      setTransferModal(null);
      loadTransfers();
    } catch (err) {
      setFormError(formatApiError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteTransfer = async (item) => {
    if (!window.confirm('هل تريد إلغاء وحذف قرار النقل المؤقت؟')) return;
    try {
      await deleteTransfer(item.id);
      showToast('تم حذف قرار النقل');
      loadTransfers();
    } catch (err) {
      showToast(formatApiError(err), 'error');
    }
  };

  const isTransferActiveNow = (t) => {
    if (!t.is_active) return false;
    const now = Date.now();
    return now >= new Date(t.start_dt).getTime() && now <= new Date(t.end_dt).getTime();
  };

  const bulkFilteredLines = bulkForm.site
    ? workLines.filter((wl) => wl.site === bulkForm.site)
    : workLines;

  return (
    <div>
      {/* Header */}
      <div className="page-header">
        <div>
          <h1 className="page-title">بناء الشيفتات والنقل المؤقت</h1>
          <p className="page-subtitle">
            تحديد قوالب الورديات، بناء وتوزيع جداول العمال دفعة واحدة، وإدارة التنقلات المؤقتة بين خطوط العمل
          </p>
        </div>

        <div style={{ display: 'flex', gap: 10 }}>
          {activeTab === 'templates' && canManageShifts && (
            <button className="btn btn-primary" onClick={openCreateTemplate}>
              <Plus size={16} /> إضافة قالب وردية
            </button>
          )}
          {activeTab === 'builder' && canManageShifts && (
            <button className="btn btn-primary" onClick={openBulkBuilder}>
              <Plus size={16} /> بناء جداول دفعة واحدة (Bulk)
            </button>
          )}
          {activeTab === 'transfers' && canCreateTransfer && (
            <button className="btn btn-primary" onClick={openCreateTransfer}>
              <Plus size={16} /> قرار نقل مؤقت جديد
            </button>
          )}
        </div>
      </div>

      {/* Tabs */}
      <div className="tabs">
        <button className={`tab ${activeTab === 'builder' ? 'active' : ''}`} onClick={() => setActiveTab('builder')}>
          <CalendarClock size={15} /> جدول الشيفتات (Schedule Builder)
        </button>
        <button className={`tab ${activeTab === 'templates' ? 'active' : ''}`} onClick={() => setActiveTab('templates')}>
          <Layers size={15} /> قوالب الشيفتات ({templates.length})
        </button>
        <button className={`tab ${activeTab === 'transfers' ? 'active' : ''}`} onClick={() => setActiveTab('transfers')}>
          <ArrowLeftRight size={15} /> قرارات النقل المؤقت ({transfers.length})
        </button>
      </div>

      {/* TAB 1: SCHEDULE BUILDER */}
      {activeTab === 'builder' && (
        <div>
          <div className="filters-bar" style={{ justifyContent: 'space-between' }}>
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>من:</span>
                <input
                  type="date"
                  className="form-input mono"
                  style={{ width: 155 }}
                  value={dateFrom}
                  onChange={(e) => setDateFrom(e.target.value)}
                />
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>إلى:</span>
                <input
                  type="date"
                  className="form-input mono"
                  style={{ width: 155 }}
                  value={dateTo}
                  onChange={(e) => setDateTo(e.target.value)}
                />
              </div>
              <select
                className="form-select"
                style={{ width: 210 }}
                value={siteFilter}
                onChange={(e) => setSiteFilter(e.target.value)}
              >
                <option value="">كل المواقع</option>
                {sites.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>

            {/* View Toggle */}
            <div style={{ display: 'flex', gap: 6 }}>
              <button
                type="button"
                className={`btn btn-sm ${viewMode === 'employee' ? 'btn-primary' : 'btn-ghost'}`}
                onClick={() => setViewMode('employee')}
              >
                <Users size={14} /> عرض حسب الموظف
              </button>
              <button
                type="button"
                className={`btn btn-sm ${viewMode === 'shift' ? 'btn-primary' : 'btn-ghost'}`}
                onClick={() => setViewMode('shift')}
              >
                <Clock size={14} /> عرض حسب الوردية
              </button>
            </div>
          </div>

          {loading ? (
            <div className="card empty-state">جاري تحميل جداول الورديات...</div>
          ) : Object.keys(groups).length === 0 ? (
            <div className="card empty-state">
              لا توجد ورديات مجدولة في هذه الفترة. استخدم زر "بناء جداول دفعة واحدة" لإضافة الورديات.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              {Object.entries(groups).map(([key, rows]) => (
                <div key={key} className="table-wrap">
                  <div
                    style={{
                      padding: '12px 18px',
                      borderBottom: '1px solid var(--border-subtle)',
                      background: 'rgba(255, 93, 26, 0.05)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                    }}
                  >
                    <div style={{ fontWeight: 700, fontSize: 14.5, color: 'var(--text-primary)' }}>
                      {getGroupLabel(key, rows)}
                    </div>
                    <span className="badge badge-cyan mono">{rows.length} يوم / وردية</span>
                  </div>
                  <table>
                    <thead>
                      <tr>
                        <th>التاريخ</th>
                        <th>{viewMode === 'employee' ? 'الوردية والتوقيت' : 'العامل'}</th>
                        <th>الموقع</th>
                        <th>خط العمل</th>
                        <th>الحالة</th>
                        {canManageShifts && <th>حذف</th>}
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((row) => (
                        <tr key={row.id}>
                          <td className="mono" style={{ color: 'var(--sotrah-orange)', fontWeight: 600 }}>
                            {row.date}
                          </td>
                          <td>
                            {viewMode === 'employee' ? (
                              row.is_rest_day ? (
                                <span className="badge badge-cyan">يوم راحة</span>
                              ) : (
                                <div>
                                  <div style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{row.shift_name}</div>
                                  <div className="mono" style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                                    {row.start_time?.slice(0, 5)} - {row.end_time?.slice(0, 5)}
                                  </div>
                                </div>
                              )
                            ) : (
                              <span style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{row.worker_name}</span>
                            )}
                          </td>
                          <td>{row.site_name}</td>
                          <td>{row.work_line_name || '—'}</td>
                          <td>
                            {row.is_rest_day ? (
                              <span className="badge badge-gray">راحة أسبوعية</span>
                            ) : (
                              <span className="badge badge-green">مجدول للعمل</span>
                            )}
                          </td>
                          {canManageShifts && (
                            <td>
                              <button className="btn btn-danger btn-sm" onClick={() => handleDeleteSchedule(row.id)}>
                                <Trash2 size={13} />
                              </button>
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: SHIFT TEMPLATES */}
      {activeTab === 'templates' && (
        <div className="table-wrap">
          {templates.length === 0 ? (
            <div className="empty-state">لا توجد قوالب ورديات بعد.</div>
          ) : (
            <table>
              <thead>
                <tr>
                  <th>اسم الوردية</th>
                  <th>النوع</th>
                  <th>وقت البدء</th>
                  <th>وقت الانتهاء</th>
                  <th>الحد الأقصى للساعات</th>
                  <th>معامل الأوفرتايم</th>
                  <th>الحالة</th>
                  {canManageShifts && <th>إجراءات</th>}
                </tr>
              </thead>
              <tbody>
                {templates.map((t) => (
                  <tr key={t.id}>
                    <td style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{t.name}</td>
                    <td><span className="badge badge-cyan">{t.shift_type_display || t.shift_type}</span></td>
                    <td className="mono">{t.start_time?.slice(0, 5)}</td>
                    <td className="mono">{t.end_time?.slice(0, 5)}</td>
                    <td className="mono">{t.max_hours} س</td>
                    <td className="mono">×{t.overtime_rate}</td>
                    <td><StatusBadge status={t.is_active ? 'ACTIVE' : 'INACTIVE'} /></td>
                    {canManageShifts && (
                      <td>
                        <div style={{ display: 'flex', gap: 6 }}>
                          <button className="btn btn-ghost btn-sm" onClick={() => openEditTemplate(t)}>
                            <Edit2 size={13} />
                          </button>
                          <button className="btn btn-danger btn-sm" onClick={() => handleDeleteTemplate(t)}>
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {/* TAB 3: TEMPORARY TRANSFERS */}
      {activeTab === 'transfers' && (
        <div className="table-wrap">
          {loading ? (
            <div className="empty-state">جاري تحميل قرارات النقل المؤقت...</div>
          ) : transfers.length === 0 ? (
            <div className="empty-state">لا توجد قرارات نقل مؤقت مسجلة.</div>
          ) : (
            <table>
              <thead>
                <tr>
                  <th>العامل</th>
                  <th>من خط / موقع</th>
                  <th>إلى خط / موقع</th>
                  <th>الفترة الزمنية</th>
                  <th>السبب</th>
                  <th>الحالة</th>
                  {canCreateTransfer && <th>إجراءات</th>}
                </tr>
              </thead>
              <tbody>
                {transfers.map((tr) => {
                  const activeNow = isTransferActiveNow(tr);
                  return (
                    <tr key={tr.id}>
                      <td style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{tr.worker_name}</td>
                      <td>
                        <div>{tr.from_line_name}</div>
                        <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{tr.from_site_name}</div>
                      </td>
                      <td>
                        <div style={{ color: 'var(--sotrah-cyan)', fontWeight: 600 }}>{tr.to_line_name}</div>
                        <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{tr.to_site_name}</div>
                      </td>
                      <td className="mono" style={{ fontSize: 11.5 }}>
                        <div>من: {new Date(tr.start_dt).toLocaleString('ar-EG')}</div>
                        <div>إلى: {new Date(tr.end_dt).toLocaleString('ar-EG')}</div>
                      </td>
                      <td style={{ maxWidth: 200 }}>{tr.reason || '—'}</td>
                      <td>
                        {activeNow ? (
                          <span className="badge badge-green">
                            <CheckCircle2 size={11} /> نشط الآن
                          </span>
                        ) : (
                          <span className="badge badge-gray">{tr.is_active ? 'مجدول / منتهي' : 'موقوف'}</span>
                        )}
                      </td>
                      {canCreateTransfer && (
                        <td>
                          <button className="btn btn-danger btn-sm" onClick={() => handleDeleteTransfer(tr)}>
                            <Trash2 size={13} />
                          </button>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      )}

      {/* MODAL: SHIFT TEMPLATE */}
      {tplModal && (
        <Modal
          title={tplModal.mode === 'create' ? 'إضافة قالب وردية جديد' : `تعديل قالب: ${tplModal.item.name}`}
          onClose={() => setTplModal(null)}
        >
          <form onSubmit={handleSaveTemplate}>
            {formError && <div className="alert-box alert-error mb-4">{formError}</div>}
            <div className="grid-2">
              <div className="form-group">
                <label className="form-label">اسم الوردية *</label>
                <input
                  className="form-input"
                  required
                  placeholder="الوردية الصباحية"
                  value={tplForm.name}
                  onChange={(e) => setTplForm({ ...tplForm, name: e.target.value })}
                />
              </div>
              <div className="form-group">
                <label className="form-label">النوع *</label>
                <select
                  className="form-select"
                  value={tplForm.shift_type}
                  onChange={(e) => setTplForm({ ...tplForm, shift_type: e.target.value })}
                >
                  {SHIFT_TYPES.map((st) => (
                    <option key={st.code} value={st.code}>
                      {st.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="form-group">
                <label className="form-label">وقت البدء *</label>
                <input
                  type="time"
                  className="form-input mono"
                  required
                  value={tplForm.start_time}
                  onChange={(e) => setTplForm({ ...tplForm, start_time: e.target.value })}
                />
              </div>
              <div className="form-group">
                <label className="form-label">وقت الانتهاء *</label>
                <input
                  type="time"
                  className="form-input mono"
                  required
                  value={tplForm.end_time}
                  onChange={(e) => setTplForm({ ...tplForm, end_time: e.target.value })}
                />
              </div>
              <div className="form-group">
                <label className="form-label">الحد الأقصى للساعات</label>
                <input
                  type="number"
                  step="0.5"
                  className="form-input mono"
                  value={tplForm.max_hours}
                  onChange={(e) => setTplForm({ ...tplForm, max_hours: e.target.value })}
                />
              </div>
              <div className="form-group">
                <label className="form-label">معامل الأوفرتايم</label>
                <input
                  type="number"
                  step="0.1"
                  className="form-input mono"
                  value={tplForm.overtime_rate}
                  onChange={(e) => setTplForm({ ...tplForm, overtime_rate: e.target.value })}
                />
              </div>
            </div>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
              <input
                type="checkbox"
                checked={tplForm.is_active}
                onChange={(e) => setTplForm({ ...tplForm, is_active: e.target.checked })}
              />
              <span>قالب نشط</span>
            </label>
            <div className="modal-actions">
              <button type="button" className="btn btn-ghost" onClick={() => setTplModal(null)}>
                إلغاء
              </button>
              <button type="submit" className="btn btn-primary" disabled={submitting}>
                {submitting ? 'جاري الحفظ...' : 'حفظ القالب'}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* MODAL: BULK SCHEDULE BUILDER */}
      {bulkModalOpen && (
        <Modal
          title="بناء وحفظ جداول الورديات دفعة واحدة (Bulk Schedule Builder)"
          onClose={() => setBulkModalOpen(false)}
          maxWidth={720}
        >
          <form onSubmit={handleBulkSubmit}>
            {formError && <div className="alert-box alert-error mb-4">{formError}</div>}
            <div className="grid-2">
              <div className="form-group">
                <label className="form-label">من تاريخ *</label>
                <input
                  type="date"
                  className="form-input mono"
                  required
                  value={bulkForm.date_from}
                  onChange={(e) => setBulkForm({ ...bulkForm, date_from: e.target.value })}
                />
              </div>
              <div className="form-group">
                <label className="form-label">إلى تاريخ *</label>
                <input
                  type="date"
                  className="form-input mono"
                  required
                  value={bulkForm.date_to}
                  onChange={(e) => setBulkForm({ ...bulkForm, date_to: e.target.value })}
                />
              </div>
              <div className="form-group">
                <label className="form-label">الموقع *</label>
                <select
                  className="form-select"
                  required
                  value={bulkForm.site}
                  onChange={(e) => setBulkForm({ ...bulkForm, site: e.target.value, work_line: '' })}
                >
                  <option value="">اختر الموقع</option>
                  {sites.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="form-group">
                <label className="form-label">خط العمل (اختياري)</label>
                <select
                  className="form-select"
                  value={bulkForm.work_line}
                  onChange={(e) => setBulkForm({ ...bulkForm, work_line: e.target.value })}
                >
                  <option value="">بدون خط محدد</option>
                  {bulkFilteredLines.map((wl) => (
                    <option key={wl.id} value={wl.id}>
                      {wl.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 18, marginBottom: 14 }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
                <input
                  type="checkbox"
                  checked={bulkForm.is_rest_day}
                  onChange={(e) => setBulkForm({ ...bulkForm, is_rest_day: e.target.checked })}
                />
                <span>تعيين هذه الفترة كـ يوم راحة أسبوعية (Rest Day)</span>
              </label>
            </div>

            {!bulkForm.is_rest_day && (
              <div className="form-group">
                <label className="form-label">قالب الوردية *</label>
                <select
                  className="form-select"
                  required
                  value={bulkForm.shift_template}
                  onChange={(e) => setBulkForm({ ...bulkForm, shift_template: e.target.value })}
                >
                  <option value="">اختر قالب الوردية</option>
                  {templates.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name} ({t.start_time?.slice(0, 5)} - {t.end_time?.slice(0, 5)})
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="form-group">
              <label className="form-label">
                اختر العمال والموظفين ({bulkForm.selectedWorkerIds.length} محدد):
              </label>
              <div
                style={{
                  maxHeight: 190,
                  overflowY: 'auto',
                  background: 'var(--bg-elevated)',
                  border: '1px solid var(--border-subtle)',
                  borderRadius: 8,
                  padding: 10,
                  display: 'grid',
                  gridTemplateColumns: '1fr 1fr',
                  gap: 8,
                }}
              >
                {employees.map((emp) => {
                  const uid = emp.user || emp.user_details?.id;
                  if (!uid) return null;
                  const checked = bulkForm.selectedWorkerIds.includes(uid);
                  return (
                    <label
                      key={uid}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 8,
                        fontSize: 12.5,
                        padding: '6px 8px',
                        borderRadius: 6,
                        background: checked ? 'rgba(255, 93, 26, 0.14)' : 'transparent',
                        cursor: 'pointer',
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleWorkerCheck(uid)}
                      />
                      <span>
                        <strong className="mono" style={{ color: 'var(--sotrah-orange)' }}>{emp.employee_code}</strong>{' '}
                        {emp.user_details?.full_name || emp.user_details?.email}
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>

            <div className="modal-actions">
              <button type="button" className="btn btn-ghost" onClick={() => setBulkModalOpen(false)}>
                إلغاء
              </button>
              <button type="submit" className="btn btn-primary" disabled={submitting}>
                {submitting ? 'جاري حفظ الجداول...' : 'حفظ الدفعة الآن'}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* MODAL: TEMPORARY TRANSFER */}
      {transferModal && (
        <Modal title="إصدار قرار نقل مؤقت بين خطوط العمل" onClose={() => setTransferModal(null)}>
          <form onSubmit={handleSaveTransfer}>
            {formError && <div className="alert-box alert-error mb-4">{formError}</div>}
            <div className="form-group">
              <label className="form-label">العامل / الموظف *</label>
              <select
                className="form-select"
                required
                value={transferForm.worker}
                onChange={(e) => setTransferForm({ ...transferForm, worker: e.target.value })}
              >
                <option value="">اختر الموظف</option>
                {employees.map((emp) => {
                  const uid = emp.user || emp.user_details?.id;
                  return (
                    <option key={uid} value={uid}>
                      {emp.employee_code} — {emp.user_details?.full_name || emp.user_details?.email}
                    </option>
                  );
                })}
              </select>
            </div>

            <div className="grid-2">
              <div className="form-group">
                <label className="form-label">من خط العمل *</label>
                <select
                  className="form-select"
                  required
                  value={transferForm.from_line}
                  onChange={(e) => setTransferForm({ ...transferForm, from_line: e.target.value })}
                >
                  <option value="">اختر خط العمل</option>
                  {workLines.map((wl) => (
                    <option key={wl.id} value={wl.id}>
                      {wl.site_name} — {wl.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="form-group">
                <label className="form-label">إلى خط العمل *</label>
                <select
                  className="form-select"
                  required
                  value={transferForm.to_line}
                  onChange={(e) => setTransferForm({ ...transferForm, to_line: e.target.value })}
                >
                  <option value="">اختر خط العمل الهدف</option>
                  {workLines.map((wl) => (
                    <option key={wl.id} value={wl.id}>
                      {wl.site_name} — {wl.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="form-group">
                <label className="form-label">تاريخ ووقت البدء *</label>
                <input
                  type="datetime-local"
                  className="form-input mono"
                  required
                  value={transferForm.start_dt}
                  onChange={(e) => setTransferForm({ ...transferForm, start_dt: e.target.value })}
                />
              </div>
              <div className="form-group">
                <label className="form-label">تاريخ ووقت الانتهاء *</label>
                <input
                  type="datetime-local"
                  className="form-input mono"
                  required
                  value={transferForm.end_dt}
                  onChange={(e) => setTransferForm({ ...transferForm, end_dt: e.target.value })}
                />
              </div>
            </div>

            <div className="form-group">
              <label className="form-label">سبب النقل المؤقت</label>
              <textarea
                rows={2}
                className="form-textarea"
                placeholder="سد عجز وردية أو دعم صيانة..."
                value={transferForm.reason}
                onChange={(e) => setTransferForm({ ...transferForm, reason: e.target.value })}
              />
            </div>

            <div className="modal-actions">
              <button type="button" className="btn btn-ghost" onClick={() => setTransferModal(null)}>
                إلغاء
              </button>
              <button type="submit" className="btn btn-primary" disabled={submitting}>
                {submitting ? 'جاري الإصدار...' : 'تأكيد قرار النقل'}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
