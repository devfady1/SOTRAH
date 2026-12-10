import React, { useState, useEffect, useCallback } from 'react';
import {
  Wallet,
  Plus,
  Check,
  Trash2,
  Lock,
  Calculator,
  Eye,
  AlertTriangle,
  CheckCircle2,
} from 'lucide-react';
import {
  getAdjustments,
  createAdjustment,
  updateAdjustment,
  deleteAdjustment,
  getMonthlyPayroll,
  generateMonthlyPayroll,
  getClosingPreview,
  closeMonthlyPayroll,
} from '../api/payrollApi';
import { getEmployees } from '../api/workforceApi';
import { formatApiError } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { isManagementOrHR, normalizeRole } from '../utils/rbac';
import Modal from '../components/common/Modal';
import KpiCard from '../components/common/KpiCard';
import { useToast } from '../components/common/Toast';

const ADJUSTMENT_TYPES = [
  { code: 'BONUS', label: 'حافز / مكافأة (Bonus)', kind: 'add' },
  { code: 'OVERTIME', label: 'أجر إضافي (Overtime)', kind: 'add' },
  { code: 'LATE', label: 'خصم تأخير (Lateness)', kind: 'deduct' },
  { code: 'ABSENCE', label: 'خصم غياب (Absence)', kind: 'deduct' },
  { code: 'LOAN', label: 'قسط سلفة (Loan)', kind: 'deduct' },
  { code: 'PENALTY', label: 'جزاء إداري (Penalty)', kind: 'deduct' },
];

export default function PayrollClosingPage() {
  const { user } = useAuth();
  const { showToast } = useToast();

  const role = normalizeRole(user?.role);
  const canViewMonthly = isManagementOrHR(role);
  const canCloseMonth = role === 'FACTORY_OWNER' || role === 'HR_MANAGER';

  const now = new Date();
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [year, setYear] = useState(now.getFullYear());
  const [activeTab, setActiveTab] = useState(canViewMonthly ? 'monthly' : 'adjustments');

  // Data
  const [employees, setEmployees] = useState([]);
  const [adjustments, setAdjustments] = useState([]);
  const [adjFilters, setAdjFilters] = useState({ adjustment_type: '', is_approved: '' });
  const [payrolls, setPayrolls] = useState([]);
  const [preview, setPreview] = useState(null);
  const [loading, setLoading] = useState(true);

  // Modals
  const [adjModalOpen, setAdjModalOpen] = useState(false);
  const [adjForm, setAdjForm] = useState({
    worker: '',
    adjustment_type: 'BONUS',
    amount: '',
    date: now.toISOString().slice(0, 10),
    reason: '',
  });
  const [closeConfirmOpen, setCloseConfirmOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');

  useEffect(() => {
    getEmployees({ page_size: 200 })
      .then((res) => setEmployees(res.items || []))
      .catch(() => {});
  }, []);

  const loadAdjustments = useCallback(async () => {
    setLoading(true);
    try {
      const res = await getAdjustments({
        month,
        year,
        page_size: 100,
        adjustment_type: adjFilters.adjustment_type || undefined,
        is_approved: adjFilters.is_approved || undefined,
      });
      setAdjustments(res.items || []);
    } catch (err) {
      showToast(formatApiError(err, 'تعذر تحميل التسويات المالية'), 'error');
    } finally {
      setLoading(false);
    }
  }, [month, year, adjFilters, showToast]);

  const loadMonthly = useCallback(async () => {
    if (!canViewMonthly) return;
    setLoading(true);
    try {
      const [mRes, pRes] = await Promise.all([
        getMonthlyPayroll({ month, year }),
        getClosingPreview(month, year).catch(() => null),
      ]);
      setPayrolls(mRes?.results || []);
      setPreview(pRes?.preview || null);
    } catch (err) {
      showToast(formatApiError(err, 'تعذر تحميل مسير الرواتب'), 'error');
    } finally {
      setLoading(false);
    }
  }, [canViewMonthly, month, year, showToast]);

  useEffect(() => {
    if (activeTab === 'adjustments') loadAdjustments();
    else loadMonthly();
  }, [activeTab, loadAdjustments, loadMonthly]);

  const isMonthClosed =
    Boolean(preview?.is_closed) ||
    (payrolls.length > 0 && payrolls.every((p) => p.is_closed));

  const openCreateAdj = () => {
    setFormError('');
    setAdjForm({
      worker: employees[0]?.user || employees[0]?.user_details?.id || '',
      adjustment_type: role === 'SUPERVISOR' ? 'PENALTY' : 'BONUS',
      amount: '',
      date: `${year}-${String(month).padStart(2, '0')}-10`,
      reason: '',
    });
    setAdjModalOpen(true);
  };

  const handleCreateAdj = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setFormError('');
    try {
      await createAdjustment(adjForm);
      showToast(
        role === 'SUPERVISOR'
          ? 'تم إرسال توصية الجزاء/الحافز (بانتظار اعتماد HR)'
          : 'تم تسجيل التسوية المالية بنجاح'
      );
      setAdjModalOpen(false);
      loadAdjustments();
      if (canViewMonthly) loadMonthly();
    } catch (err) {
      setFormError(formatApiError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleApproveAdj = async (id) => {
    try {
      await updateAdjustment(id, { is_approved: true });
      showToast('تم اعتماد التسوية المالية');
      loadAdjustments();
      if (canViewMonthly) loadMonthly();
    } catch (err) {
      showToast(formatApiError(err), 'error');
    }
  };

  const handleDeleteAdj = async (id) => {
    if (!window.confirm('هل أنت متأكد من حذف هذه التسوية؟')) return;
    try {
      await deleteAdjustment(id);
      showToast('تم حذف التسوية');
      loadAdjustments();
      if (canViewMonthly) loadMonthly();
    } catch (err) {
      showToast(formatApiError(err), 'error');
    }
  };

  const handleGenerate = async () => {
    setSubmitting(true);
    try {
      const res = await generateMonthlyPayroll(month, year);
      showToast(res.message || 'تم احتساب مسير الرواتب بنجاح');
      loadMonthly();
    } catch (err) {
      showToast(formatApiError(err), 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRefreshPreview = async () => {
    try {
      const res = await getClosingPreview(month, year);
      setPreview(res?.preview || null);
      showToast('تم تحديث معاينة الإغلاق الشهري');
    } catch (err) {
      showToast(formatApiError(err), 'error');
    }
  };

  const handleCloseMonth = async () => {
    setSubmitting(true);
    try {
      const res = await closeMonthlyPayroll(month, year);
      showToast(res.message || 'تم اعتماد وإغلاق الشهر نهائياً');
      setCloseConfirmOpen(false);
      loadMonthly();
      loadAdjustments();
    } catch (err) {
      showToast(formatApiError(err), 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div>
      {/* Header */}
      <div className="page-header">
        <div>
          <h1 className="page-title">الرواتب والإغلاق الشهري</h1>
          <p className="page-subtitle">
            إدارة التسويات (خصم/حافز/سلف/أوفرتايم)، احتساب مسير الرواتب، وقفل الشهر نهائياً
          </p>
        </div>

        <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          <select
            className="form-select mono"
            style={{ width: 110 }}
            value={month}
            onChange={(e) => setMonth(Number(e.target.value))}
          >
            {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
              <option key={m} value={m}>
                شهر {m}
              </option>
            ))}
          </select>
          <input
            type="number"
            className="form-input mono"
            style={{ width: 95 }}
            value={year}
            onChange={(e) => setYear(Number(e.target.value))}
          />

          <button
            className="btn btn-primary"
            onClick={openCreateAdj}
            disabled={isMonthClosed}
            title={isMonthClosed ? 'الشهر مغلق نهائياً' : ''}
          >
            <Plus size={16} /> {role === 'SUPERVISOR' ? 'إرسال توصية جزاء/حافز' : 'إضافة تسوية مالية'}
          </button>
        </div>
      </div>

      {/* Month Locked Banner */}
      {isMonthClosed && (
        <div className="alert-box alert-success mb-4" style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <Lock size={17} />
          <strong>
            شهر {month}/{year} مغلق مالياً ونهائياً — جميع أزرار التعديل والحذف لهذا الشهر معطّلة تلقائياً.
          </strong>
        </div>
      )}

      {/* Tabs */}
      <div className="tabs">
        {canViewMonthly && (
          <button className={`tab ${activeTab === 'monthly' ? 'active' : ''}`} onClick={() => setActiveTab('monthly')}>
            <Wallet size={15} /> مسير الرواتب والإغلاق الشهري
          </button>
        )}
        <button className={`tab ${activeTab === 'adjustments' ? 'active' : ''}`} onClick={() => setActiveTab('adjustments')}>
          <Calculator size={15} /> التسويات والخصومات والجزاءات
        </button>
      </div>

      {/* TAB 1: MONTHLY PAYROLL & CLOSING SCREEN */}
      {activeTab === 'monthly' && canViewMonthly && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          {/* Net Salary Formula */}
          <div
            className="card"
            style={{
              background: 'rgba(255, 93, 26, 0.06)',
              borderColor: 'rgba(255, 93, 26, 0.25)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: 14,
            }}
          >
            <div>
              <div style={{ fontSize: 12, color: 'var(--sotrah-orange)', fontWeight: 700, marginBottom: 4 }}>
                معادلة الاحتساب المعتمدة
              </div>
              <code className="mono" dir="ltr" style={{ fontSize: 13, color: 'var(--text-primary)' }}>
                Net Salary = Base Salary + Overtime + Incentives - (Lateness + Absence + Loans + Penalties)
              </code>
            </div>

            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              <button className="btn btn-ghost btn-sm" onClick={handleRefreshPreview}>
                <Eye size={14} /> تصفية المعلقات (Closing Preview)
              </button>
              {!isMonthClosed && (
                <button className="btn btn-primary btn-sm" onClick={handleGenerate} disabled={submitting}>
                  <Calculator size={14} /> احتساب الرواتب
                </button>
              )}
              {canCloseMonth && !isMonthClosed && (
                <button
                  className="btn btn-danger btn-sm"
                  onClick={() => setCloseConfirmOpen(true)}
                  disabled={submitting}
                >
                  <Lock size={14} /> اعتماد وإغلاق الشهر نهائياً
                </button>
              )}
            </div>
          </div>

          {/* Preview Summary KPIs */}
          {preview && (
            <div className="kpi-grid" style={{ marginBottom: 0 }}>
              <KpiCard label="عدد الموظفين بالمسير" value={preview.employees_count} />
              <KpiCard label="إجمالي صافي الرواتب" value={`${preview.total_net_payroll} ج.م`} accentColor="var(--sotrah-emerald)" />
              <KpiCard
                label="تسويات بانتظار الاعتماد"
                value={preview.pending_adjustments_count}
                accentColor={preview.pending_adjustments_count > 0 ? 'var(--sotrah-amber)' : 'var(--sotrah-cyan)'}
              />
              <KpiCard
                label="طلبات موظفين معلقة بالشهر"
                value={preview.pending_requests_count}
                accentColor={preview.pending_requests_count > 0 ? 'var(--sotrah-amber)' : 'var(--sotrah-cyan)'}
              />
            </div>
          )}

          {/* Pending Adjustments Quick Action Box inside Closing Preview */}
          {preview?.pending_adjustments?.length > 0 && (
            <div className="card" style={{ borderColor: 'rgba(245, 158, 11, 0.35)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12, color: 'var(--sotrah-amber)', fontWeight: 700 }}>
                <AlertTriangle size={16} />
                <span>توصيات وحركات مالية غير معتمدة قبل قفل الشهر ({preview.pending_adjustments.length}):</span>
              </div>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>العامل</th>
                      <th>النوع</th>
                      <th>المبلغ</th>
                      <th>التاريخ</th>
                      <th>السبب</th>
                      <th>اعتماد فوري</th>
                    </tr>
                  </thead>
                  <tbody>
                    {preview.pending_adjustments.map((pa) => (
                      <tr key={pa.id}>
                        <td style={{ fontWeight: 600 }}>{pa.worker_name}</td>
                        <td>{pa.adjustment_type}</td>
                        <td className="mono">{pa.amount} ج.م</td>
                        <td className="mono">{pa.date}</td>
                        <td>{pa.reason || '—'}</td>
                        <td>
                          {!isMonthClosed && (
                            <button className="btn btn-success btn-sm" onClick={() => handleApproveAdj(pa.id)}>
                              <Check size={13} /> اعتماد
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Payrolls Table */}
          <div className="table-wrap">
            {loading ? (
              <div className="empty-state">جاري تحميل مسير الرواتب...</div>
            ) : payrolls.length === 0 ? (
              <div className="empty-state">
                لم يتم احتساب مسير الرواتب لشهر {month}/{year} بعد. اضغط "احتساب الرواتب" للتوليد.
              </div>
            ) : (
              <table>
                <thead>
                  <tr>
                    <th>الكود</th>
                    <th>الموظف</th>
                    <th>الأساسي</th>
                    <th>إضافي + حوافز</th>
                    <th>تأخير / غياب / سلف / جزاء</th>
                    <th>صافي الراتب</th>
                    <th>الحالة</th>
                  </tr>
                </thead>
                <tbody>
                  {payrolls.map((p) => (
                    <tr key={p.id}>
                      <td className="mono" style={{ color: 'var(--sotrah-orange)' }}>{p.employee_code || '—'}</td>
                      <td style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{p.worker_name}</td>
                      <td className="mono">{p.base_salary}</td>
                      <td className="mono" style={{ color: 'var(--sotrah-emerald)' }}>
                        +{p.total_additions}
                        <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                          OT: {p.total_overtime} · حوافز: {p.total_incentives}
                        </div>
                      </td>
                      <td className="mono" style={{ color: 'var(--sotrah-red)' }}>
                        -{p.total_deductions}
                        <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                          تأخير: {p.total_lateness} · غياب: {p.total_absence} · سلف: {p.total_loans} · جزاء: {p.total_penalties}
                        </div>
                      </td>
                      <td className="mono" style={{ fontWeight: 800, fontSize: 14.5, color: 'var(--text-primary)' }}>
                        {p.net_salary} ج.م
                      </td>
                      <td>
                        {p.is_closed ? (
                          <span className="badge badge-green">
                            <Lock size={11} /> مغلق
                          </span>
                        ) : (
                          <span className="badge badge-amber">مفتوح</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: ADJUSTMENTS */}
      {activeTab === 'adjustments' && (
        <div>
          <div className="filters-bar">
            <select
              className="form-select"
              style={{ maxWidth: 220 }}
              value={adjFilters.adjustment_type}
              onChange={(e) => setAdjFilters({ ...adjFilters, adjustment_type: e.target.value })}
            >
              <option value="">كل أنواع التسويات</option>
              {ADJUSTMENT_TYPES.map((t) => (
                <option key={t.code} value={t.code}>
                  {t.label}
                </option>
              ))}
            </select>
            <select
              className="form-select"
              style={{ maxWidth: 190 }}
              value={adjFilters.is_approved}
              onChange={(e) => setAdjFilters({ ...adjFilters, is_approved: e.target.value })}
            >
              <option value="">كل حالات الاعتماد</option>
              <option value="true">معتمد</option>
              <option value="false">بانتظار الاعتماد</option>
            </select>
          </div>

          <div className="table-wrap">
            {loading ? (
              <div className="empty-state">جاري تحميل التسويات...</div>
            ) : adjustments.length === 0 ? (
              <div className="empty-state">لا توجد تسويات أو جزاءات مسجلة في هذا الشهر.</div>
            ) : (
              <table>
                <thead>
                  <tr>
                    <th>الموظف</th>
                    <th>النوع</th>
                    <th>القيمة</th>
                    <th>التاريخ</th>
                    <th>السبب</th>
                    <th>الاعتماد</th>
                    {canViewMonthly && <th>إجراءات</th>}
                  </tr>
                </thead>
                <tbody>
                  {adjustments.map((adj) => (
                    <tr key={adj.id}>
                      <td style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{adj.worker_name}</td>
                      <td>{adj.adjustment_type_display || adj.adjustment_type}</td>
                      <td className="mono" style={{ fontWeight: 700 }}>{adj.amount} ج.م</td>
                      <td className="mono">{adj.date}</td>
                      <td>{adj.reason || '—'}</td>
                      <td>
                        {adj.is_approved ? (
                          <span className="badge badge-green">
                            <CheckCircle2 size={11} /> معتمد
                          </span>
                        ) : (
                          <span className="badge badge-amber">بانتظار الاعتماد</span>
                        )}
                      </td>
                      {canViewMonthly && (
                        <td>
                          <div style={{ display: 'flex', gap: 6 }}>
                            {!adj.is_approved && !isMonthClosed && (
                              <button className="btn btn-success btn-sm" onClick={() => handleApproveAdj(adj.id)}>
                                <Check size={13} /> اعتماد
                              </button>
                            )}
                            {!isMonthClosed && (
                              <button className="btn btn-danger btn-sm" onClick={() => handleDeleteAdj(adj.id)}>
                                <Trash2 size={13} />
                              </button>
                            )}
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

      {/* MODAL: ADD ADJUSTMENT */}
      {adjModalOpen && (
        <Modal
          title={role === 'SUPERVISOR' ? 'إرسال توصية جزاء / حافز للاعتماد' : 'إضافة تسوية مالية جديدة'}
          onClose={() => setAdjModalOpen(false)}
        >
          <form onSubmit={handleCreateAdj}>
            {formError && <div className="alert-box alert-error mb-4">{formError}</div>}
            <div className="form-group">
              <label className="form-label">الموظف *</label>
              <select
                className="form-select"
                required
                value={adjForm.worker}
                onChange={(e) => setAdjForm({ ...adjForm, worker: e.target.value })}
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
                <label className="form-label">نوع التسوية *</label>
                <select
                  className="form-select"
                  value={adjForm.adjustment_type}
                  onChange={(e) => setAdjForm({ ...adjForm, adjustment_type: e.target.value })}
                >
                  {ADJUSTMENT_TYPES.map((t) => (
                    <option key={t.code} value={t.code}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="form-group">
                <label className="form-label">القيمة (ج.م) *</label>
                <input
                  type="number"
                  step="0.01"
                  min="1"
                  required
                  className="form-input mono"
                  value={adjForm.amount}
                  onChange={(e) => setAdjForm({ ...adjForm, amount: e.target.value })}
                />
              </div>
            </div>

            <div className="form-group">
              <label className="form-label">التاريخ *</label>
              <input
                type="date"
                required
                className="form-input mono"
                value={adjForm.date}
                onChange={(e) => setAdjForm({ ...adjForm, date: e.target.value })}
              />
            </div>

            <div className="form-group">
              <label className="form-label">السبب والملاحظات *</label>
              <textarea
                rows={2}
                required
                className="form-textarea"
                value={adjForm.reason}
                onChange={(e) => setAdjForm({ ...adjForm, reason: e.target.value })}
              />
            </div>

            <div className="modal-actions">
              <button type="button" className="btn btn-ghost" onClick={() => setAdjModalOpen(false)}>
                إلغاء
              </button>
              <button type="submit" className="btn btn-primary" disabled={submitting}>
                {submitting ? 'جاري الحفظ...' : 'تأكيد الإضافة'}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* MODAL: CONFIRM MONTH CLOSE */}
      {closeConfirmOpen && (
        <Modal title="تأكيد الإغلاق الشهري النهائي للرواتب" onClose={() => setCloseConfirmOpen(false)} maxWidth={500}>
          <div className="alert-box alert-warning mb-4">
            تنبيه هام: سيتم احتساب وتثبيت جميع رواتب شهر <strong>{month}/{year}</strong> وقفل أي إضافة أو حذف أو تعديل على تسويات هذا الشهر نهائياً. هل أنت متأكد؟
          </div>
          <div className="modal-actions">
            <button type="button" className="btn btn-ghost" onClick={() => setCloseConfirmOpen(false)}>
              تراجع
            </button>
            <button type="button" className="btn btn-danger" onClick={handleCloseMonth} disabled={submitting}>
              <Lock size={14} /> {submitting ? 'جاري الإغلاق...' : 'نعم، أغلق الشهر نهائياً'}
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
