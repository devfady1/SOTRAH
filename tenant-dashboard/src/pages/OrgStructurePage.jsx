import React, { useState, useEffect, useCallback } from 'react';
import {
  Building2,
  MapPin,
  GitBranch,
  Plus,
  Edit2,
  Trash2,
  Map as MapIcon,
  ShieldCheck,
  Search,
  Navigation,
} from 'lucide-react';
import {
  getDepartments,
  createDepartment,
  updateDepartment,
  deleteDepartment,
  getSites,
  createSite,
  updateSite,
  deleteSite,
  getWorkLines,
  createWorkLine,
  updateWorkLine,
  deleteWorkLine,
} from '../api/orgApi';
import { getEmployees, getTenantManagersSafe } from '../api/workforceApi';
import { formatApiError } from '../api/client';
import { searchEgyptPlaces } from '../utils/egyptLocations';
import { useAuth } from '../context/AuthContext';
import { isFactoryOwnerOrManager } from '../utils/rbac';
import Modal from '../components/common/Modal';
import StatusBadge from '../components/common/StatusBadge';
import GeofenceDrawMap from '../components/maps/GeofenceDrawMap';
import { useToast } from '../components/common/Toast';

const SITE_TYPES = [
  { code: 'FACTORY', label: 'مصنع / منشأة صناعية' },
  { code: 'CONSTRUCTION', label: 'موقع إنشاءات ومقاولات' },
  { code: 'OIL_FIELD', label: 'حقل بترول / غاز' },
  { code: 'WAREHOUSE', label: 'مخزن / مركز لوجستي' },
  { code: 'REMOTE', label: 'موقع ميداني نائي' },
];

export default function OrgStructurePage() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const canEdit = isFactoryOwnerOrManager(user?.role);

  const [activeTab, setActiveTab] = useState('departments');
  const [loading, setLoading] = useState(true);

  const [departments, setDepartments] = useState([]);
  const [sites, setSites] = useState([]);
  const [workLines, setWorkLines] = useState([]);
  const [orgUsers, setOrgUsers] = useState([]);

  const [deptSearch, setDeptSearch] = useState('');
  const [lineSiteFilter, setLineSiteFilter] = useState('');

  // Department Modal
  const [deptModal, setDeptModal] = useState(null); // null | { mode: 'create' | 'edit', item? }
  const [deptForm, setDeptForm] = useState({ name: '', code: '', head_manager: '', is_active: true });

  // Site Modal
  const [siteModal, setSiteModal] = useState(null);
  const [siteForm, setSiteForm] = useState({
    name: '',
    site_type: 'FACTORY',
    grace_period_minutes: 15,
    require_vest_for_clock_in: false,
    address: '',
    is_active: true,
    geofence_polygon: null,
  });
  const [mapTarget, setMapTarget] = useState(null);
  const [locatingAddr, setLocatingAddr] = useState(false);

  // Preview Polygon Modal
  const [previewSite, setPreviewSite] = useState(null);

  // Work Line Modal
  const [lineModal, setLineModal] = useState(null);
  const [lineForm, setLineForm] = useState({
    site: '',
    name: '',
    supervisor: '',
    senior: '',
    is_active: true,
    zone_polygon: null,
  });

  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');

  const loadReferenceUsers = useCallback(async () => {
    const [managers, empsRes] = await Promise.all([
      getTenantManagersSafe(),
      getEmployees({ page_size: 200 }).catch(() => ({ items: [] })),
    ]);

    const userMap = new Map();
    managers.forEach((m) => {
      userMap.set(m.id, {
        id: m.id,
        label: `${m.full_name || m.email} (${m.role_display || m.role})`,
      });
    });
    (empsRes.items || []).forEach((emp) => {
      const uid = emp.user || emp.user_details?.id;
      if (uid && !userMap.has(uid)) {
        const u = emp.user_details || {};
        userMap.set(uid, {
          id: uid,
          label: `${u.full_name || u.email} (${u.role_display || u.role || ''})`,
        });
      }
    });
    setOrgUsers(Array.from(userMap.values()));
  }, []);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [dRes, sRes, lRes] = await Promise.all([
        getDepartments({ page_size: 100, search: deptSearch || undefined }),
        getSites({ page_size: 100 }),
        getWorkLines({ page_size: 100, site: lineSiteFilter || undefined }),
      ]);
      setDepartments(dRes.items || []);
      setSites(sRes.items || []);
      setWorkLines(lRes.items || []);
    } catch (err) {
      showToast(formatApiError(err, 'تعذر تحميل بيانات الهيكلة'), 'error');
    } finally {
      setLoading(false);
    }
  }, [deptSearch, lineSiteFilter, showToast]);

  useEffect(() => {
    loadReferenceUsers();
  }, [loadReferenceUsers]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  // --- Department Handlers ---
  const openCreateDept = () => {
    setFormError('');
    setDeptForm({ name: '', code: '', head_manager: '', is_active: true });
    setDeptModal({ mode: 'create' });
  };

  const openEditDept = (item) => {
    setFormError('');
    setDeptForm({
      name: item.name || '',
      code: item.code || '',
      head_manager: item.head_manager || '',
      is_active: item.is_active ?? true,
    });
    setDeptModal({ mode: 'edit', item });
  };

  const handleSaveDept = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setFormError('');
    try {
      const payload = {
        ...deptForm,
        head_manager: deptForm.head_manager || null,
      };
      if (deptModal.mode === 'create') {
        await createDepartment(payload);
        showToast('تم إنشاء القسم بنجاح');
      } else {
        await updateDepartment(deptModal.item.id, payload);
        showToast('تم تحديث بيانات القسم بنجاح');
      }
      setDeptModal(null);
      loadAll();
    } catch (err) {
      setFormError(formatApiError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteDept = async (item) => {
    if (!window.confirm(`هل أنت متأكد من حذف القسم "${item.name}"؟`)) return;
    try {
      await deleteDepartment(item.id);
      showToast('تم حذف القسم');
      loadAll();
    } catch (err) {
      showToast(formatApiError(err), 'error');
    }
  };

  // --- Site Handlers ---
  const openCreateSite = () => {
    setFormError('');
    setMapTarget(null);
    setSiteForm({
      name: '',
      site_type: 'FACTORY',
      grace_period_minutes: 15,
      require_vest_for_clock_in: false,
      address: '',
      is_active: true,
      geofence_polygon: null,
    });
    setSiteModal({ mode: 'create' });
  };

  const openEditSite = (item) => {
    setFormError('');
    setMapTarget(null);
    setSiteForm({
      name: item.name || '',
      site_type: item.site_type || 'FACTORY',
      grace_period_minutes: item.grace_period_minutes ?? 15,
      require_vest_for_clock_in: Boolean(item.require_vest_for_clock_in),
      address: item.address || '',
      is_active: item.is_active ?? true,
      geofence_polygon: item.geofence_polygon || null,
    });
    setSiteModal({ mode: 'edit', item });
  };

  const handleLocateSiteAddress = async () => {
    const q = (siteForm.address || siteForm.name || '').trim();
    if (!q) {
      showToast('اكتب اسم المدينة أو العنوان التفصيلي أولاً', 'warning');
      return;
    }
    setLocatingAddr(true);
    const list = await searchEgyptPlaces(q);
    setLocatingAddr(false);
    if (list.length > 0) {
      const top = list[0];
      setMapTarget({ lat: top.lat, lng: top.lng, zoom: Math.max(top.zoom || 16, 16), placeZone: true, ts: Date.now() });
      showToast(`تم تحديد: ${top.displayName}`);
    } else {
      showToast('لم يُعثر على الموقع — جرب اختيار المدينة من القائمة داخل الخريطة', 'warning');
    }
  };

  const handleSaveSite = async (e) => {
    e.preventDefault();
    if (!siteForm.geofence_polygon?.coordinates?.[0]?.length) {
      setFormError('يرجى رسم حدود الموقع الجغرافية (Geofence Polygon) على الخريطة أو استخدام الحدود الافتراضية.');
      return;
    }
    setSubmitting(true);
    setFormError('');
    try {
      const payload = {
        ...siteForm,
        grace_period_minutes: Number(siteForm.grace_period_minutes) || 0,
      };
      if (siteModal.mode === 'create') {
        await createSite(payload);
        showToast('تم إضافة الموقع الجغرافي وحدود الـ Geofence بنجاح');
      } else {
        await updateSite(siteModal.item.id, payload);
        showToast('تم تحديث بيانات الموقع بنجاح');
      }
      setSiteModal(null);
      loadAll();
    } catch (err) {
      setFormError(formatApiError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteSite = async (item) => {
    if (!window.confirm(`هل أنت متأكد من حذف الموقع "${item.name}"؟`)) return;
    try {
      await deleteSite(item.id);
      showToast('تم حذف الموقع');
      loadAll();
    } catch (err) {
      showToast(formatApiError(err), 'error');
    }
  };

  // --- Work Line Handlers ---
  const openCreateLine = () => {
    setFormError('');
    setLineForm({
      site: sites[0]?.id || '',
      name: '',
      supervisor: '',
      senior: '',
      is_active: true,
      zone_polygon: null,
    });
    setLineModal({ mode: 'create' });
  };

  const openEditLine = (item) => {
    setFormError('');
    setLineForm({
      site: item.site || '',
      name: item.name || '',
      supervisor: item.supervisor || '',
      senior: item.senior || '',
      is_active: item.is_active ?? true,
      zone_polygon: item.zone_polygon || null,
    });
    setLineModal({ mode: 'edit', item });
  };

  const handleSaveLine = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setFormError('');
    try {
      const payload = {
        ...lineForm,
        supervisor: lineForm.supervisor || null,
        senior: lineForm.senior || null,
        zone_polygon: lineForm.zone_polygon || null,
      };
      if (lineModal.mode === 'create') {
        await createWorkLine(payload);
        showToast('تم إنشاء خط العمل بنجاح');
      } else {
        await updateWorkLine(lineModal.item.id, payload);
        showToast('تم تحديث خط العمل بنجاح');
      }
      setLineModal(null);
      loadAll();
    } catch (err) {
      setFormError(formatApiError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteLine = async (item) => {
    if (!window.confirm(`هل أنت متأكد من حذف خط العمل "${item.name}"؟`)) return;
    try {
      await deleteWorkLine(item.id);
      showToast('تم حذف خط العمل');
      loadAll();
    } catch (err) {
      showToast(formatApiError(err), 'error');
    }
  };

  return (
    <div>
      {/* Header */}
      <div className="page-header">
        <div>
          <h1 className="page-title">الأقسام والمواقع والـ Geofence</h1>
          <p className="page-subtitle">
            إدارة الأقسام الإدارية، رسم الحدود الجغرافية للمواقع (Polygon)، وتعيين مشرفي خطوط العمل
          </p>
        </div>

        {canEdit && (
          <div>
            {activeTab === 'departments' && (
              <button className="btn btn-primary" onClick={openCreateDept}>
                <Plus size={16} /> إضافة قسم جديد
              </button>
            )}
            {activeTab === 'sites' && (
              <button className="btn btn-primary" onClick={openCreateSite}>
                <Plus size={16} /> إضافة موقع + Geofence
              </button>
            )}
            {activeTab === 'lines' && (
              <button className="btn btn-primary" onClick={openCreateLine} disabled={sites.length === 0}>
                <Plus size={16} /> إضافة خط عمل
              </button>
            )}
          </div>
        )}
      </div>

      {/* Tabs */}
      <div className="tabs">
        <button
          className={`tab ${activeTab === 'departments' ? 'active' : ''}`}
          onClick={() => setActiveTab('departments')}
        >
          <Building2 size={15} />
          <span>الأقسام ({departments.length})</span>
        </button>
        <button
          className={`tab ${activeTab === 'sites' ? 'active' : ''}`}
          onClick={() => setActiveTab('sites')}
        >
          <MapPin size={15} />
          <span>المواقع الجغرافية ({sites.length})</span>
        </button>
        <button
          className={`tab ${activeTab === 'lines' ? 'active' : ''}`}
          onClick={() => setActiveTab('lines')}
        >
          <GitBranch size={15} />
          <span>خطوط العمل ({workLines.length})</span>
        </button>
      </div>

      {/* TAB 1: DEPARTMENTS */}
      {activeTab === 'departments' && (
        <div>
          <div className="filters-bar">
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flex: 1 }}>
              <Search size={15} color="var(--text-muted)" />
              <input
                className="search-input"
                style={{ flex: 1 }}
                placeholder="البحث باسم القسم أو الكود..."
                value={deptSearch}
                onChange={(e) => setDeptSearch(e.target.value)}
              />
            </div>
          </div>

          <div className="table-wrap">
            {loading ? (
              <div className="empty-state">جاري تحميل الأقسام...</div>
            ) : departments.length === 0 ? (
              <div className="empty-state">لا توجد أقسام مسجلة.</div>
            ) : (
              <table>
                <thead>
                  <tr>
                    <th>الكود</th>
                    <th>اسم القسم</th>
                    <th>مدير القسم</th>
                    <th>الحالة</th>
                    {canEdit && <th>إجراءات</th>}
                  </tr>
                </thead>
                <tbody>
                  {departments.map((d) => (
                    <tr key={d.id}>
                      <td className="mono" style={{ color: 'var(--sotrah-orange)', fontWeight: 600 }}>
                        {d.code}
                      </td>
                      <td style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{d.name}</td>
                      <td>{d.head_manager_name || 'غير معيّن'}</td>
                      <td>
                        <StatusBadge status={d.is_active ? 'ACTIVE' : 'INACTIVE'} />
                      </td>
                      {canEdit && (
                        <td>
                          <div style={{ display: 'flex', gap: 6 }}>
                            <button className="btn btn-ghost btn-sm" onClick={() => openEditDept(d)}>
                              <Edit2 size={13} />
                            </button>
                            <button className="btn btn-danger btn-sm" onClick={() => handleDeleteDept(d)}>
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
        </div>
      )}

      {/* TAB 2: SITES & GEOFENCES */}
      {activeTab === 'sites' && (
        <div className="table-wrap">
          {loading ? (
            <div className="empty-state">جاري تحميل المواقع الجغرافية...</div>
          ) : sites.length === 0 ? (
            <div className="empty-state">لا توجد مواقع مسجلة.</div>
          ) : (
            <table>
              <thead>
                <tr>
                  <th>الموقع</th>
                  <th>النوع</th>
                  <th>سماحية التأخير</th>
                  <th>اشتراط السترة للـ Clock-In</th>
                  <th>خطوط العمل</th>
                  <th>الحالة</th>
                  <th>الحدود الجغرافية</th>
                  {canEdit && <th>إجراءات</th>}
                </tr>
              </thead>
              <tbody>
                {sites.map((s) => (
                  <tr key={s.id}>
                    <td>
                      <div style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{s.name}</div>
                      <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{s.address || '—'}</div>
                    </td>
                    <td>
                      <span className="badge badge-cyan">{s.site_type_display || s.site_type}</span>
                    </td>
                    <td className="mono">{s.grace_period_minutes} دقيقة</td>
                    <td>
                      {s.require_vest_for_clock_in ? (
                        <span className="badge badge-orange">
                          <ShieldCheck size={12} /> إلزامية
                        </span>
                      ) : (
                        <span className="badge badge-gray">اختيارية</span>
                      )}
                    </td>
                    <td className="mono">{s.work_lines_count ?? 0}</td>
                    <td>
                      <StatusBadge status={s.is_active ? 'ACTIVE' : 'INACTIVE'} />
                    </td>
                    <td>
                      <button className="btn btn-ghost btn-sm" onClick={() => setPreviewSite(s)}>
                        <MapIcon size={13} color="var(--sotrah-cyan)" /> عرض الخريطة
                      </button>
                    </td>
                    {canEdit && (
                      <td>
                        <div style={{ display: 'flex', gap: 6 }}>
                          <button className="btn btn-ghost btn-sm" onClick={() => openEditSite(s)}>
                            <Edit2 size={13} />
                          </button>
                          <button className="btn btn-danger btn-sm" onClick={() => handleDeleteSite(s)}>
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

      {/* TAB 3: WORK LINES */}
      {activeTab === 'lines' && (
        <div>
          <div className="filters-bar">
            <select
              className="form-select"
              style={{ maxWidth: 280 }}
              value={lineSiteFilter}
              onChange={(e) => setLineSiteFilter(e.target.value)}
            >
              <option value="">جميع المواقع</option>
              {sites.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>

          <div className="table-wrap">
            {loading ? (
              <div className="empty-state">جاري تحميل خطوط العمل...</div>
            ) : workLines.length === 0 ? (
              <div className="empty-state">لا توجد خطوط عمل مطابقة.</div>
            ) : (
              <table>
                <thead>
                  <tr>
                    <th>خط العمل</th>
                    <th>الموقع التابع له</th>
                    <th>المشرف (Supervisor)</th>
                    <th>المراقب الأول (Senior)</th>
                    <th>الحالة</th>
                    {canEdit && <th>إجراءات</th>}
                  </tr>
                </thead>
                <tbody>
                  {workLines.map((wl) => (
                    <tr key={wl.id}>
                      <td style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{wl.name}</td>
                      <td>{wl.site_name}</td>
                      <td>{wl.supervisor_name || '—'}</td>
                      <td>{wl.senior_name || '—'}</td>
                      <td>
                        <StatusBadge status={wl.is_active ? 'ACTIVE' : 'INACTIVE'} />
                      </td>
                      {canEdit && (
                        <td>
                          <div style={{ display: 'flex', gap: 6 }}>
                            <button className="btn btn-ghost btn-sm" onClick={() => openEditLine(wl)}>
                              <Edit2 size={13} />
                            </button>
                            <button className="btn btn-danger btn-sm" onClick={() => handleDeleteLine(wl)}>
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
        </div>
      )}

      {/* MODAL: DEPARTMENT */}
      {deptModal && (
        <Modal
          title={deptModal.mode === 'create' ? 'إضافة قسم جديد' : `تعديل القسم: ${deptModal.item.name}`}
          onClose={() => setDeptModal(null)}
        >
          <form onSubmit={handleSaveDept}>
            {formError && <div className="alert-box alert-error mb-4">{formError}</div>}
            <div className="grid-2">
              <div className="form-group">
                <label className="form-label">اسم القسم *</label>
                <input
                  className="form-input"
                  required
                  value={deptForm.name}
                  onChange={(e) => setDeptForm({ ...deptForm, name: e.target.value })}
                />
              </div>
              <div className="form-group">
                <label className="form-label">كود القسم *</label>
                <input
                  className="form-input mono"
                  dir="ltr"
                  required
                  placeholder="OPS-02"
                  value={deptForm.code}
                  onChange={(e) => setDeptForm({ ...deptForm, code: e.target.value })}
                />
              </div>
            </div>
            <div className="form-group">
              <label className="form-label">مدير القسم</label>
              <select
                className="form-select"
                value={deptForm.head_manager}
                onChange={(e) => setDeptForm({ ...deptForm, head_manager: e.target.value })}
              >
                <option value="">بدون تعيين حالياً</option>
                {orgUsers.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.label}
                  </option>
                ))}
              </select>
            </div>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
              <input
                type="checkbox"
                checked={deptForm.is_active}
                onChange={(e) => setDeptForm({ ...deptForm, is_active: e.target.checked })}
              />
              <span>قسم نشط</span>
            </label>
            <div className="modal-actions">
              <button type="button" className="btn btn-ghost" onClick={() => setDeptModal(null)}>
                إلغاء
              </button>
              <button type="submit" className="btn btn-primary" disabled={submitting}>
                {submitting ? 'جاري الحفظ...' : 'حفظ القسم'}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* MODAL: SITE & GEOFENCE */}
      {siteModal && (
        <Modal
          title={siteModal.mode === 'create' ? 'إضافة موقع جغرافي ورسم Geofence' : `تعديل الموقع: ${siteModal.item.name}`}
          onClose={() => setSiteModal(null)}
          maxWidth={760}
        >
          <form onSubmit={handleSaveSite}>
            {formError && <div className="alert-box alert-error mb-4">{formError}</div>}
            <div className="grid-2">
              <div className="form-group">
                <label className="form-label">اسم الموقع *</label>
                <input
                  className="form-input"
                  required
                  value={siteForm.name}
                  onChange={(e) => setSiteForm({ ...siteForm, name: e.target.value })}
                />
              </div>
              <div className="form-group">
                <label className="form-label">نوع الموقع *</label>
                <select
                  className="form-select"
                  value={siteForm.site_type}
                  onChange={(e) => setSiteForm({ ...siteForm, site_type: e.target.value })}
                >
                  {SITE_TYPES.map((st) => (
                    <option key={st.code} value={st.code}>
                      {st.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="form-group">
                <label className="form-label">فترة السماح للتأخير (بالدقائق)</label>
                <input
                  type="number"
                  min="0"
                  className="form-input"
                  value={siteForm.grace_period_minutes}
                  onChange={(e) => setSiteForm({ ...siteForm, grace_period_minutes: e.target.value })}
                />
              </div>
              <div className="form-group">
                <label className="form-label">العنوان / المدينة في مصر</label>
                <div style={{ display: 'flex', gap: 6 }}>
                  <input
                    className="form-input"
                    placeholder="مثال: العاشر من رمضان - المنطقة الصناعية"
                    value={siteForm.address}
                    onChange={(e) => setSiteForm({ ...siteForm, address: e.target.value })}
                  />
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={handleLocateSiteAddress}
                    disabled={locatingAddr}
                    title="انتقال الخريطة لهذا العنوان وتحديد زون محصور"
                  >
                    <Navigation size={13} />
                    <span>{locatingAddr ? '...' : 'تحديد على الخريطة'}</span>
                  </button>
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', gap: 20, marginBottom: 14, flexWrap: 'wrap' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
                <input
                  type="checkbox"
                  checked={siteForm.require_vest_for_clock_in}
                  onChange={(e) => setSiteForm({ ...siteForm, require_vest_for_clock_in: e.target.checked })}
                />
                <span>اشتراط ارتداء وارتباط السترة الذكية لتسجيل الحضور</span>
              </label>

              <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
                <input
                  type="checkbox"
                  checked={siteForm.is_active}
                  onChange={(e) => setSiteForm({ ...siteForm, is_active: e.target.checked })}
                />
                <span>موقع نشط</span>
              </label>
            </div>

            <div className="form-group">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                <label className="form-label" style={{ marginBottom: 0 }}>
                  تحديد ورسم حدود الـ Geofence المحصورة على الموقع *
                </label>
              </div>
              <GeofenceDrawMap
                value={siteForm.geofence_polygon}
                externalTarget={mapTarget}
                onChange={(poly) => setSiteForm({ ...siteForm, geofence_polygon: poly })}
                height={330}
              />
            </div>

            <div className="modal-actions">
              <button type="button" className="btn btn-ghost" onClick={() => setSiteModal(null)}>
                إلغاء
              </button>
              <button type="submit" className="btn btn-primary" disabled={submitting}>
                {submitting ? 'جاري الحفظ...' : 'حفظ الموقع والحدود'}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* MODAL: PREVIEW GEOFENCE */}
      {previewSite && (
        <Modal title={`حدود الموقع: ${previewSite.name}`} onClose={() => setPreviewSite(null)} maxWidth={720}>
          <GeofenceDrawMap value={previewSite.geofence_polygon} readOnly height={360} />
          <pre
            dir="ltr"
            className="mono"
            style={{
              marginTop: 12,
              padding: 12,
              background: 'var(--bg-elevated)',
              borderRadius: 8,
              border: '1px solid var(--border-subtle)',
              fontSize: 11.5,
              maxHeight: 140,
              overflow: 'auto',
              color: 'var(--sotrah-cyan)',
            }}
          >
            {JSON.stringify(previewSite.geofence_polygon, null, 2)}
          </pre>
        </Modal>
      )}

      {/* MODAL: WORK LINE */}
      {lineModal && (
        <Modal
          title={lineModal.mode === 'create' ? 'إضافة خط عمل جديد' : `تعديل خط العمل: ${lineModal.item.name}`}
          onClose={() => setLineModal(null)}
          maxWidth={680}
        >
          <form onSubmit={handleSaveLine}>
            {formError && <div className="alert-box alert-error mb-4">{formError}</div>}
            <div className="grid-2">
              <div className="form-group">
                <label className="form-label">الموقع *</label>
                <select
                  className="form-select"
                  required
                  value={lineForm.site}
                  onChange={(e) => setLineForm({ ...lineForm, site: e.target.value })}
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
                <label className="form-label">اسم خط العمل *</label>
                <input
                  className="form-input"
                  required
                  value={lineForm.name}
                  onChange={(e) => setLineForm({ ...lineForm, name: e.target.value })}
                />
              </div>
              <div className="form-group">
                <label className="form-label">المشرف المسؤول (Supervisor)</label>
                <select
                  className="form-select"
                  value={lineForm.supervisor}
                  onChange={(e) => setLineForm({ ...lineForm, supervisor: e.target.value })}
                >
                  <option value="">بدون تعيين</option>
                  {orgUsers.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="form-group">
                <label className="form-label">المراقب الأول (Senior)</label>
                <select
                  className="form-select"
                  value={lineForm.senior}
                  onChange={(e) => setLineForm({ ...lineForm, senior: e.target.value })}
                >
                  <option value="">بدون تعيين</option>
                  {orgUsers.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="form-group">
              <label className="form-label">منطقة الخط الفرعية (Zone Polygon - اختياري)</label>
              <GeofenceDrawMap
                value={lineForm.zone_polygon}
                onChange={(poly) => setLineForm({ ...lineForm, zone_polygon: poly })}
                height={230}
              />
            </div>

            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
              <input
                type="checkbox"
                checked={lineForm.is_active}
                onChange={(e) => setLineForm({ ...lineForm, is_active: e.target.checked })}
              />
              <span>خط عمل نشط</span>
            </label>

            <div className="modal-actions">
              <button type="button" className="btn btn-ghost" onClick={() => setLineModal(null)}>
                إلغاء
              </button>
              <button type="submit" className="btn btn-primary" disabled={submitting}>
                {submitting ? 'جاري الحفظ...' : 'حفظ خط العمل'}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
