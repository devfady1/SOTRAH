import React, { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { Users, Plus, Search, Edit2, Eye, Building2, MapPin } from 'lucide-react';
import {
  getEmployees,
  createEmployee,
  updateEmployee,
  getTenantManagersSafe,
} from '../api/workforceApi';
import { getDepartments, getSites, getWorkLines } from '../api/orgApi';
import { formatApiError } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { isManagementOrHR, ROLE_LABELS } from '../utils/rbac';
import Modal from '../components/common/Modal';
import StatusBadge from '../components/common/StatusBadge';
import Pagination from '../components/common/Pagination';
import { useToast } from '../components/common/Toast';

const EMP_STATUSES = [
  { code: 'ACTIVE', label: 'نشط على رأس العمل' },
  { code: 'ON_LEAVE', label: 'في إجازة' },
  { code: 'SUSPENDED', label: 'موقوف مؤقتاً' },
  { code: 'TERMINATED', label: 'منتهي الخدمة' },
];

const CREATABLE_ROLES = [
  { code: 'WORKER', label: 'عامل ميداني (Worker)' },
  { code: 'SENIOR', label: 'مراقب خط عمل (Senior)' },
  { code: 'SUPERVISOR', label: 'مشرف موقع / وردية (Supervisor)' },
  { code: 'SAFETY_MEDICAL', label: 'السلامة والطب المهني (Safety & Medical)' },
  { code: 'HR_MANAGER', label: 'مدير الموارد البشرية (HR Manager)' },
  { code: 'MANAGER', label: 'مدير عام / قطاع (Manager)' },
];

const DEFAULT_FORM = {
  email: '',
  first_name: '',
  last_name: '',
  password: '',
  role: 'WORKER',
  phone_number: '',
  employee_code: '',
  department: '',
  direct_manager: '',
  primary_site: '',
  primary_work_line: '',
  job_title: '',
  base_salary: '6000.00',
  hire_date: '',
  status: 'ACTIVE',
  emergency_contact_name: '',
  emergency_contact_phone: '',
};

export default function WorkforcePage() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const canManage = isManagementOrHR(user?.role);

  const [data, setData] = useState({ items: [], count: 0 });
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);

  const [filters, setFilters] = useState({
    search: '',
    department: '',
    site: '',
    status: '',
    role: '',
  });

  // Reference lists
  const [departments, setDepartments] = useState([]);
  const [sites, setSites] = useState([]);
  const [workLines, setWorkLines] = useState([]);
  const [managers, setManagers] = useState([]);

  // Modal state
  const [modalMode, setModalMode] = useState(null); // null | 'create' | 'edit'
  const [editingEmp, setEditingEmp] = useState(null);
  const [form, setForm] = useState(DEFAULT_FORM);
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadRefs = useCallback(async () => {
    const [dRes, sRes, lRes, mgrList, empsForMgr] = await Promise.all([
      getDepartments({ page_size: 200 }).catch(() => ({ items: [] })),
      getSites({ page_size: 200 }).catch(() => ({ items: [] })),
      getWorkLines({ page_size: 200 }).catch(() => ({ items: [] })),
      getTenantManagersSafe(),
      getEmployees({ page_size: 200 }).catch(() => ({ items: [] })),
    ]);

    setDepartments(dRes.items || []);
    setSites(sRes.items || []);
    setWorkLines(lRes.items || []);

    const mgrMap = new Map();
    mgrList.forEach((m) => mgrMap.set(m.id, { id: m.id, label: m.full_name || m.email }));
    (empsForMgr.items || []).forEach((e) => {
      const uid = e.user || e.user_details?.id;
      if (uid && !mgrMap.has(uid)) {
        mgrMap.set(uid, { id: uid, label: e.user_details?.full_name || e.user_details?.email });
      }
    });
    setManagers(Array.from(mgrMap.values()));
  }, []);

  const loadEmployees = useCallback(async () => {
    setLoading(true);
    try {
      const params = {
        page,
        page_size: 15,
        search: filters.search.trim() || undefined,
        department: filters.department || undefined,
        site: filters.site || undefined,
        status: filters.status || undefined,
        role: filters.role || undefined,
      };
      const res = await getEmployees(params);
      setData(res);
    } catch (err) {
      showToast(formatApiError(err, 'تعذر تحميل قائمة القوى العاملة'), 'error');
    } finally {
      setLoading(false);
    }
  }, [page, filters, showToast]);

  useEffect(() => {
    loadRefs();
  }, [loadRefs]);

  useEffect(() => {
    loadEmployees();
  }, [loadEmployees]);

  const setFilter = (k, v) => {
    setFilters((f) => ({ ...f, [k]: v }));
    setPage(1);
  };

  const openCreate = () => {
    setFormError('');
    setEditingEmp(null);
    setForm(DEFAULT_FORM);
    setModalMode('create');
  };

  const openEdit = (emp) => {
    setFormError('');
    setEditingEmp(emp);
    const u = emp.user_details || {};
    setForm({
      ...DEFAULT_FORM,
      first_name: u.first_name || '',
      last_name: u.last_name || '',
      email: u.email || '',
      phone_number: u.phone_number || '',
      role: u.role || 'WORKER',
      employee_code: emp.employee_code || '',
      department: emp.department || '',
      direct_manager: emp.direct_manager || '',
      primary_site: emp.primary_site || '',
      primary_work_line: emp.primary_work_line || '',
      job_title: emp.job_title || '',
      base_salary: emp.base_salary || '0.00',
      hire_date: emp.hire_date || '',
      status: emp.status || 'ACTIVE',
      emergency_contact_name: emp.emergency_contact_name || '',
      emergency_contact_phone: emp.emergency_contact_phone || '',
    });
    setModalMode('edit');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setFormError('');
    try {
      if (modalMode === 'create') {
        const payload = {
          email: form.email.trim(),
          first_name: form.first_name.trim(),
          last_name: form.last_name.trim(),
          password: form.password,
          role: form.role,
          phone_number: form.phone_number,
          employee_code: form.employee_code.trim(),
          department: form.department || null,
          direct_manager: form.direct_manager || null,
          primary_site: form.primary_site || null,
          primary_work_line: form.primary_work_line || null,
          job_title: form.job_title,
          base_salary: form.base_salary || '0.00',
          hire_date: form.hire_date || null,
          status: form.status,
          emergency_contact_name: form.emergency_contact_name,
          emergency_contact_phone: form.emergency_contact_phone,
        };
        await createEmployee(payload);
        showToast('تم إنشاء ملف الموظف وحسابه والسجل الطبي المبدئي بنجاح');
      } else {
        const payload = {
          first_name: form.first_name.trim(),
          last_name: form.last_name.trim(),
          phone_number: form.phone_number,
          email: form.email.trim(),
          employee_code: form.employee_code.trim(),
          department: form.department || null,
          direct_manager: form.direct_manager || null,
          primary_site: form.primary_site || null,
          primary_work_line: form.primary_work_line || null,
          job_title: form.job_title,
          base_salary: form.base_salary || '0.00',
          hire_date: form.hire_date || null,
          status: form.status,
          emergency_contact_name: form.emergency_contact_name,
          emergency_contact_phone: form.emergency_contact_phone,
        };
        await updateEmployee(editingEmp.id, payload);
        showToast('تم تحديث اسم وبيانات الموظف بنجاح');
      }
      setModalMode(null);
      loadEmployees();
      loadRefs();
    } catch (err) {
      setFormError(formatApiError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const filteredLines = form.primary_site
    ? workLines.filter((wl) => wl.site === form.primary_site)
    : workLines;

  return (
    <div>
      {/* Header */}
      <div className="page-header">
        <div>
          <h1 className="page-title">القوى العاملة والملف 360°</h1>
          <p className="page-subtitle">
            سجل العاملين والموظفين داخل المنشأة مع إمكانية فتح الملف الطبي والوظيفي الشامل 360°
          </p>
        </div>

        {canManage && (
          <button className="btn btn-primary" onClick={openCreate}>
            <Plus size={16} /> إضافة موظف جديد
          </button>
        )}
      </div>

      {/* Filters Bar */}
      <div className="filters-bar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flex: 1, minWidth: 220 }}>
          <Search size={15} color="var(--text-muted)" />
          <input
            className="search-input"
            style={{ width: '100%' }}
            placeholder="البحث بالكود الوظيفي، الاسم، المسمى، أو البريد..."
            value={filters.search}
            onChange={(e) => setFilter('search', e.target.value)}
          />
        </div>

        <select
          className="form-select"
          style={{ maxWidth: 180 }}
          value={filters.department}
          onChange={(e) => setFilter('department', e.target.value)}
        >
          <option value="">كل الأقسام</option>
          {departments.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </select>

        <select
          className="form-select"
          style={{ maxWidth: 190 }}
          value={filters.site}
          onChange={(e) => setFilter('site', e.target.value)}
        >
          <option value="">كل المواقع</option>
          {sites.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>

        <select
          className="form-select"
          style={{ maxWidth: 170 }}
          value={filters.status}
          onChange={(e) => setFilter('status', e.target.value)}
        >
          <option value="">كل الحالات</option>
          {EMP_STATUSES.map((st) => (
            <option key={st.code} value={st.code}>
              {st.label}
            </option>
          ))}
        </select>

        <select
          className="form-select"
          style={{ maxWidth: 170 }}
          value={filters.role}
          onChange={(e) => setFilter('role', e.target.value)}
        >
          <option value="">كل الأدوار</option>
          {Object.entries(ROLE_LABELS).map(([code, label]) => (
            <option key={code} value={code}>
              {label}
            </option>
          ))}
        </select>
      </div>

      {/* Employees Table */}
      <div className="table-wrap">
        {loading ? (
          <div className="empty-state">جاري تحميل بيانات القوى العاملة...</div>
        ) : data.items.length === 0 ? (
          <div className="empty-state">لا يوجد موظفون مطابقون للفلاتر الحالية.</div>
        ) : (
          <table>
            <thead>
              <tr>
                <th>الكود الوظيفي</th>
                <th>الموظف</th>
                <th>الدور</th>
                <th>القسم والمسمى</th>
                <th>الموقع / خط العمل</th>
                <th>الحالة</th>
                <th>الإجراءات</th>
              </tr>
            </thead>
            <tbody>
              {data.items.map((emp) => (
                <tr key={emp.id}>
                  <td className="mono" style={{ color: 'var(--sotrah-orange)', fontWeight: 700 }}>
                    {emp.employee_code}
                  </td>
                  <td>
                    <div style={{ fontWeight: 600, color: 'var(--text-primary)' }}>
                      {emp.user_details?.full_name || emp.user_details?.email}
                    </div>
                    <div className="mono" style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                      {emp.user_details?.email}
                    </div>
                  </td>
                  <td>
                    <span className="badge badge-cyan">
                      {ROLE_LABELS[emp.user_details?.role] || emp.user_details?.role_display || emp.user_details?.role}
                    </span>
                  </td>
                  <td>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, color: 'var(--text-primary)' }}>
                      <Building2 size={13} color="var(--text-muted)" />
                      <span>{emp.department_name || '—'}</span>
                    </div>
                    <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{emp.job_title || '—'}</div>
                  </td>
                  <td>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <MapPin size={13} color="var(--text-muted)" />
                      <span>{emp.primary_site_name || '—'}</span>
                    </div>
                    <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{emp.primary_work_line_name || ''}</div>
                  </td>
                  <td>
                    <StatusBadge status={emp.status} label={emp.status_display} />
                  </td>
                  <td>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <Link to={`/workforce/${emp.id}`} className="btn btn-primary btn-sm">
                        <Eye size={13} /> ملف 360°
                      </Link>
                      {canManage && (
                        <button className="btn btn-ghost btn-sm" onClick={() => openEdit(emp)}>
                          <Edit2 size={13} />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <Pagination count={data.count} page={page} pageSize={15} onChange={setPage} />

      {/* CREATE / EDIT EMPLOYEE MODAL */}
      {modalMode && (
        <Modal
          title={
            modalMode === 'create'
              ? 'إضافة موظف وحساب جديد بالمنشأة'
              : `تعديل ملف الموظف: ${editingEmp?.user_details?.full_name || editingEmp?.employee_code}`
          }
          onClose={() => setModalMode(null)}
          maxWidth={740}
        >
          <form onSubmit={handleSubmit}>
            {formError && <div className="alert-box alert-error mb-4">{formError}</div>}

            <h4
              style={{
                color: 'var(--sotrah-orange)',
                fontSize: 13,
                marginBottom: 12,
                paddingBottom: 6,
                borderBottom: '1px solid var(--border-subtle)',
              }}
            >
              1. البيانات الشخصية وحساب الدخول
            </h4>
            <div className="grid-2">
              <div className="form-group">
                <label className="form-label">الاسم الأول *</label>
                <input
                  className="form-input"
                  required
                  value={form.first_name}
                  onChange={(e) => setForm({ ...form, first_name: e.target.value })}
                />
              </div>
              <div className="form-group">
                <label className="form-label">اسم العائلة *</label>
                <input
                  className="form-input"
                  required
                  value={form.last_name}
                  onChange={(e) => setForm({ ...form, last_name: e.target.value })}
                />
              </div>
              <div className="form-group">
                <label className="form-label">البريد الإلكتروني *</label>
                <input
                  type="email"
                  dir="ltr"
                  className="form-input"
                  required
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                />
              </div>
              <div className="form-group">
                <label className="form-label">رقم المحمول</label>
                <input
                  className="form-input mono"
                  dir="ltr"
                  value={form.phone_number}
                  onChange={(e) => setForm({ ...form, phone_number: e.target.value })}
                />
              </div>
              {modalMode === 'create' && (
                <>
                  <div className="form-group">
                    <label className="form-label">كلمة المرور *</label>
                    <input
                      type="password"
                      dir="ltr"
                      minLength={8}
                      className="form-input"
                      required
                      placeholder="على الأقل 8 أحرف"
                      value={form.password}
                      onChange={(e) => setForm({ ...form, password: e.target.value })}
                    />
                  </div>
                  <div className="form-group">
                    <label className="form-label">الدور الوظيفي *</label>
                    <select
                      className="form-select"
                      value={form.role}
                      onChange={(e) => setForm({ ...form, role: e.target.value })}
                    >
                      {CREATABLE_ROLES.map((r) => (
                        <option key={r.code} value={r.code}>
                          {r.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </>
              )}
            </div>

            <h4
              style={{
                color: 'var(--sotrah-cyan)',
                fontSize: 13,
                marginTop: 8,
                marginBottom: 12,
                paddingBottom: 6,
                borderBottom: '1px solid var(--border-subtle)',
              }}
            >
              2. الملف الوظيفي والموقع والتعاقد
            </h4>

            <div className="grid-2">
              <div className="form-group">
                <label className="form-label">الكود الوظيفي (Employee Code) *</label>
                <input
                  className="form-input mono"
                  dir="ltr"
                  required
                  placeholder="EMP-1020"
                  value={form.employee_code}
                  onChange={(e) => setForm({ ...form, employee_code: e.target.value })}
                />
              </div>
              <div className="form-group">
                <label className="form-label">المسمى الوظيفي</label>
                <input
                  className="form-input"
                  placeholder="فني تشغيل ميداني"
                  value={form.job_title}
                  onChange={(e) => setForm({ ...form, job_title: e.target.value })}
                />
              </div>
              <div className="form-group">
                <label className="form-label">القسم</label>
                <select
                  className="form-select"
                  value={form.department}
                  onChange={(e) => setForm({ ...form, department: e.target.value })}
                >
                  <option value="">اختر القسم</option>
                  {departments.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="form-group">
                <label className="form-label">المدير المباشر</label>
                <select
                  className="form-select"
                  value={form.direct_manager}
                  onChange={(e) => setForm({ ...form, direct_manager: e.target.value })}
                >
                  <option value="">بدون تعيين</option>
                  {managers.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="form-group">
                <label className="form-label">الموقع الأساسي</label>
                <select
                  className="form-select"
                  value={form.primary_site}
                  onChange={(e) =>
                    setForm({ ...form, primary_site: e.target.value, primary_work_line: '' })
                  }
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
                <label className="form-label">خط العمل الأساسي</label>
                <select
                  className="form-select"
                  value={form.primary_work_line}
                  onChange={(e) => setForm({ ...form, primary_work_line: e.target.value })}
                >
                  <option value="">اختر خط العمل</option>
                  {filteredLines.map((wl) => (
                    <option key={wl.id} value={wl.id}>
                      {wl.name} ({wl.site_name})
                    </option>
                  ))}
                </select>
              </div>
              <div className="form-group">
                <label className="form-label">الراتب الأساسي (ج.م)</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  className="form-input mono"
                  value={form.base_salary}
                  onChange={(e) => setForm({ ...form, base_salary: e.target.value })}
                />
              </div>
              <div className="form-group">
                <label className="form-label">تاريخ التعيين</label>
                <input
                  type="date"
                  className="form-input mono"
                  value={form.hire_date}
                  onChange={(e) => setForm({ ...form, hire_date: e.target.value })}
                />
              </div>
              <div className="form-group">
                <label className="form-label">الحالة الوظيفية</label>
                <select
                  className="form-select"
                  value={form.status}
                  onChange={(e) => setForm({ ...form, status: e.target.value })}
                >
                  {EMP_STATUSES.map((st) => (
                    <option key={st.code} value={st.code}>
                      {st.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="form-group">
                <label className="form-label">جهة الطوارئ (الاسم)</label>
                <input
                  className="form-input"
                  value={form.emergency_contact_name}
                  onChange={(e) => setForm({ ...form, emergency_contact_name: e.target.value })}
                />
              </div>
              <div className="form-group">
                <label className="form-label">هاتف الطوارئ</label>
                <input
                  className="form-input mono"
                  dir="ltr"
                  value={form.emergency_contact_phone}
                  onChange={(e) => setForm({ ...form, emergency_contact_phone: e.target.value })}
                />
              </div>
            </div>

            <div className="modal-actions">
              <button type="button" className="btn btn-ghost" onClick={() => setModalMode(null)}>
                إلغاء
              </button>
              <button type="submit" className="btn btn-primary" disabled={submitting}>
                {submitting ? 'جاري الحفظ...' : modalMode === 'create' ? 'إنشاء الموظف والحساب' : 'حفظ التعديلات'}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
