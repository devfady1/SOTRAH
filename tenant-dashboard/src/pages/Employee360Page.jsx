import React, { useState, useEffect, useCallback } from 'react';
import { useParams, Link } from 'react-router-dom';
import {
  ArrowRight,
  User,
  HeartPulse,
  CalendarClock,
  Radio,
  Clock,
  Wallet,
  ClipboardList,
  Save,
  ShieldAlert,
} from 'lucide-react';
import { getEmployeeProfile360, updateMedicalRecord } from '../api/workforceApi';
import { formatApiError } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { canViewMedicalRecord, isSafetyOrMedical, isManagementOrHR } from '../utils/rbac';
import StatusBadge from '../components/common/StatusBadge';
import KpiCard from '../components/common/KpiCard';
import { useToast } from '../components/common/Toast';

const BLOOD_TYPES = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-', 'UNKNOWN'];

export default function Employee360Page() {
  const { id } = useParams();
  const { user } = useAuth();
  const { showToast } = useToast();

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [activeTab, setActiveTab] = useState('profile');

  // Medical edit form
  const canViewMed = canViewMedicalRecord(user?.role);
  const canEditMed = isSafetyOrMedical(user?.role);
  const canViewSalary = isManagementOrHR(user?.role);

  const [medForm, setMedForm] = useState({
    blood_type: 'UNKNOWN',
    chronic_conditions_text: '',
    allergies: '',
    medications: '',
    notes: '',
    last_checkup_date: '',
    hr_min: 55,
    hr_max: 115,
    rr_normal: 16,
    temp_normal: 36.8,
  });
  const [savingMed, setSavingMed] = useState(false);

  const loadProfile = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const p360 = await getEmployeeProfile360(id);
      setData(p360);
      const mr = p360?.medical_record;
      if (mr) {
        const vit = mr.baseline_vitals || {};
        setMedForm({
          blood_type: mr.blood_type || 'UNKNOWN',
          chronic_conditions_text: Array.isArray(mr.chronic_conditions) ? mr.chronic_conditions.join(', ') : '',
          allergies: mr.allergies || '',
          medications: mr.medications || '',
          notes: mr.notes || '',
          last_checkup_date: mr.last_checkup_date || '',
          hr_min: vit.hr_min ?? 55,
          hr_max: vit.hr_max ?? 115,
          rr_normal: vit.rr_normal ?? 16,
          temp_normal: vit.temp_normal ?? 36.8,
        });
      }
    } catch (err) {
      setError(formatApiError(err, 'تعذر تحميل الملف الشامل للموظف.'));
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    loadProfile();
  }, [loadProfile]);

  const handleSaveMedical = async (e) => {
    e.preventDefault();
    setSavingMed(true);
    try {
      const chronicList = medForm.chronic_conditions_text
        .split(',')
        .map((x) => x.trim())
        .filter(Boolean);

      await updateMedicalRecord(id, {
        blood_type: medForm.blood_type,
        chronic_conditions: chronicList,
        allergies: medForm.allergies,
        medications: medForm.medications,
        notes: medForm.notes,
        last_checkup_date: medForm.last_checkup_date || null,
        baseline_vitals: {
          hr_min: Number(medForm.hr_min) || 55,
          hr_max: Number(medForm.hr_max) || 115,
          rr_normal: Number(medForm.rr_normal) || 16,
          temp_normal: Number(medForm.temp_normal) || 36.8,
        },
      });
      showToast('تم تحديث الملف الطبي والمؤشرات المرجعية بنجاح');
      loadProfile();
    } catch (err) {
      showToast(formatApiError(err), 'error');
    } finally {
      setSavingMed(false);
    }
  };

  if (loading) {
    return <div className="card empty-state">جاري تحميل الملف الموحد 360°...</div>;
  }

  if (error || !data?.profile) {
    return (
      <div className="card" style={{ maxWidth: 560, margin: '40px auto', textAlign: 'center', padding: 32 }}>
        <p className="alert-box alert-error mb-4">{error || 'لم يتم العثور على الموظف'}</p>
        <Link to="/workforce" className="btn btn-primary btn-sm">
          <ArrowRight size={14} /> العودة للقوى العاملة
        </Link>
      </div>
    );
  }

  const { profile, medical_record, today_schedule, active_transfer, attendance_summary, payroll_summary, iot_safety, recent_requests } = data;
  const userDetails = profile.user_details || {};

  return (
    <div>
      {/* Back Header */}
      <div className="page-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <Link to="/workforce" className="btn btn-ghost btn-sm">
            <ArrowRight size={15} />
          </Link>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <h1 className="page-title">{userDetails.full_name || userDetails.email}</h1>
              <span className="badge badge-orange mono">{profile.employee_code}</span>
              <StatusBadge status={profile.status} label={profile.status_display} />
            </div>
            <p className="page-subtitle">
              {profile.job_title || '—'} · {profile.department_name || 'بدون قسم'} ·{' '}
              {profile.primary_site_name || 'بدون موقع'}
            </p>
          </div>
        </div>
      </div>

      {/* 7 Tabs Navigation */}
      <div className="tabs">
        <button className={`tab ${activeTab === 'profile' ? 'active' : ''}`} onClick={() => setActiveTab('profile')}>
          <User size={14} /> البيانات الوظيفية
        </button>
        <button className={`tab ${activeTab === 'medical' ? 'active' : ''}`} onClick={() => setActiveTab('medical')}>
          <HeartPulse size={14} /> الملف الطبي
        </button>
        <button className={`tab ${activeTab === 'schedule' ? 'active' : ''}`} onClick={() => setActiveTab('schedule')}>
          <CalendarClock size={14} /> الشيفت والنقل المؤقت
        </button>
        <button className={`tab ${activeTab === 'iot' ? 'active' : ''}`} onClick={() => setActiveTab('iot')}>
          <Radio size={14} /> السترة والـ SOS
        </button>
        <button className={`tab ${activeTab === 'attendance' ? 'active' : ''}`} onClick={() => setActiveTab('attendance')}>
          <Clock size={14} /> الحضور الشهري
        </button>
        <button className={`tab ${activeTab === 'payroll' ? 'active' : ''}`} onClick={() => setActiveTab('payroll')}>
          <Wallet size={14} /> الراتب والخصومات
        </button>
        <button className={`tab ${activeTab === 'requests' ? 'active' : ''}`} onClick={() => setActiveTab('requests')}>
          <ClipboardList size={14} /> آخر الطلبات
        </button>
      </div>

      {/* TAB 1: PROFILE */}
      {activeTab === 'profile' && (
        <div className="card">
          <div className="grid-3">
            <InfoItem label="الاسم الكامل" value={userDetails.full_name} />
            <InfoItem label="البريد الإلكتروني" value={userDetails.email} mono />
            <InfoItem label="الدور الوظيفي" value={userDetails.role_display || userDetails.role} />
            <InfoItem label="رقم الهاتف" value={userDetails.phone_number} mono />
            <InfoItem label="الرقم القومي" value={userDetails.national_id} mono />
            <InfoItem label="القسم" value={profile.department_name} />
            <InfoItem label="الموقع الأساسي" value={profile.primary_site_name} />
            <InfoItem label="خط العمل الأساسي" value={profile.primary_work_line_name} />
            <InfoItem label="المدير المباشر" value={profile.direct_manager_name} />
            <InfoItem label="تاريخ التعيين" value={profile.hire_date} mono />
            {canViewSalary && <InfoItem label="الراتب الأساسي" value={`${profile.base_salary} ج.م`} mono />}
            <InfoItem
              label="جهة اتصال الطوارئ"
              value={
                profile.emergency_contact_name
                  ? `${profile.emergency_contact_name} (${profile.emergency_contact_phone || '—'})`
                  : '—'
              }
            />
          </div>
        </div>
      )}

      {/* TAB 2: MEDICAL RECORD */}
      {activeTab === 'medical' && (
        <div className="card">
          {!canViewMed ? (
            <div className="alert-box alert-warning" style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
              <ShieldAlert size={18} />
              <span>الاطلاع على السجل الطبي مقصور على الإدارة العليا والموارد البشرية والطاقم الطبي والسلامة المهنية.</span>
            </div>
          ) : (
            <form onSubmit={handleSaveMedical}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
                <div>
                  <h3 style={{ fontSize: 16, fontWeight: 700 }}>السجل الطبي المهني والحدود المرجعية (Baseline Vitals)</h3>
                  <p style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
                    {canEditMed
                      ? 'متاح لك تعديل الفصيلة والأمراض المزمنة والمؤشرات المرجعية'
                      : 'عرض فقط — التعديل متاح لمسؤول السلامة والطب المهني أو مالك المنشأة'}
                  </p>
                </div>
                {medical_record?.blood_type && (
                  <span className="badge badge-red mono" style={{ fontSize: 14, padding: '5px 14px' }}>
                    فصيلة: {medical_record.blood_type_display || medical_record.blood_type}
                  </span>
                )}
              </div>

              <div className="grid-2">
                <div className="form-group">
                  <label className="form-label">فصيلة الدم</label>
                  <select
                    className="form-select mono"
                    disabled={!canEditMed}
                    value={medForm.blood_type}
                    onChange={(e) => setMedForm({ ...medForm, blood_type: e.target.value })}
                  >
                    {BLOOD_TYPES.map((bt) => (
                      <option key={bt} value={bt}>
                        {bt === 'UNKNOWN' ? 'غير محدد' : bt}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="form-group">
                  <label className="form-label">تاريخ آخر فحص طبي</label>
                  <input
                    type="date"
                    className="form-input mono"
                    disabled={!canEditMed}
                    value={medForm.last_checkup_date}
                    onChange={(e) => setMedForm({ ...medForm, last_checkup_date: e.target.value })}
                  />
                </div>

                <div className="form-group">
                  <label className="form-label">الأمراض المزمنة (مفصولة بفاصلة ,)</label>
                  <input
                    className="form-input"
                    disabled={!canEditMed}
                    placeholder="مثال: ضغط دم, حساسية صدر"
                    value={medForm.chronic_conditions_text}
                    onChange={(e) => setMedForm({ ...medForm, chronic_conditions_text: e.target.value })}
                  />
                </div>

                <div className="form-group">
                  <label className="form-label">الحساسية</label>
                  <input
                    className="form-input"
                    disabled={!canEditMed}
                    value={medForm.allergies}
                    onChange={(e) => setMedForm({ ...medForm, allergies: e.target.value })}
                  />
                </div>
              </div>

              <div className="form-group">
                <label className="form-label">الأدوية الدائمة</label>
                <input
                  className="form-input"
                  disabled={!canEditMed}
                  value={medForm.medications}
                  onChange={(e) => setMedForm({ ...medForm, medications: e.target.value })}
                />
              </div>

              <div className="grid-4" style={{ marginTop: 12, marginBottom: 14 }}>
                <div className="form-group">
                  <label className="form-label">أدنى نبض طبيعي (BPM)</label>
                  <input
                    type="number"
                    className="form-input mono"
                    disabled={!canEditMed}
                    value={medForm.hr_min}
                    onChange={(e) => setMedForm({ ...medForm, hr_min: e.target.value })}
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">أقصى نبض طبيعي (BPM)</label>
                  <input
                    type="number"
                    className="form-input mono"
                    disabled={!canEditMed}
                    value={medForm.hr_max}
                    onChange={(e) => setMedForm({ ...medForm, hr_max: e.target.value })}
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">معدل التنفس المرجعي</label>
                  <input
                    type="number"
                    className="form-input mono"
                    disabled={!canEditMed}
                    value={medForm.rr_normal}
                    onChange={(e) => setMedForm({ ...medForm, rr_normal: e.target.value })}
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">الحرارة الطبيعية (°C)</label>
                  <input
                    type="number"
                    step="0.1"
                    className="form-input mono"
                    disabled={!canEditMed}
                    value={medForm.temp_normal}
                    onChange={(e) => setMedForm({ ...medForm, temp_normal: e.target.value })}
                  />
                </div>
              </div>

              <div className="form-group">
                <label className="form-label">ملاحظات طبية</label>
                <textarea
                  rows={3}
                  className="form-textarea"
                  disabled={!canEditMed}
                  value={medForm.notes}
                  onChange={(e) => setMedForm({ ...medForm, notes: e.target.value })}
                />
              </div>

              {canEditMed && (
                <button type="submit" className="btn btn-primary" disabled={savingMed}>
                  <Save size={15} />
                  <span>{savingMed ? 'جاري حفظ الملف الطبي...' : 'حفظ تعديلات الملف الطبي'}</span>
                </button>
              )}
            </form>
          )}
        </div>
      )}

      {/* TAB 3: SCHEDULE & TRANSFER */}
      {activeTab === 'schedule' && (
        <div className="grid-2">
          <div className="card">
            <h3 style={{ fontSize: 15, fontWeight: 700, marginBottom: 14 }}>جدول اليوم</h3>
            {!today_schedule ? (
              <div className="empty-state" style={{ padding: 24 }}>لا توجد وردية مجدولة لهذا اليوم.</div>
            ) : today_schedule.is_rest_day ? (
              <span className="badge badge-cyan">اليوم يوم راحة أسبوعية</span>
            ) : (
              <div className="grid-2">
                <InfoItem label="الموقع" value={today_schedule.site_name} />
                <InfoItem label="خط العمل" value={today_schedule.work_line_name} />
                <InfoItem label="الوردية" value={today_schedule.shift_name} />
                <InfoItem label="التوقيت" value={`${today_schedule.start_time} - ${today_schedule.end_time}`} mono />
              </div>
            )}
          </div>

          <div className="card">
            <h3 style={{ fontSize: 15, fontWeight: 700, marginBottom: 14 }}>النقل المؤقت النشط</h3>
            {!active_transfer ? (
              <div className="empty-state" style={{ padding: 24 }}>لا يوجد نقل مؤقت نشط حالياً.</div>
            ) : (
              <div className="grid-2">
                <InfoItem label="من خط" value={active_transfer.from_line} />
                <InfoItem label="إلى خط" value={`${active_transfer.to_line} (${active_transfer.to_site})`} />
                <InfoItem label="البداية" value={new Date(active_transfer.start_dt).toLocaleString('ar-EG')} />
                <InfoItem label="النهاية" value={new Date(active_transfer.end_dt).toLocaleString('ar-EG')} />
                <InfoItem label="السبب" value={active_transfer.reason} />
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 4: IOT SAFETY */}
      {activeTab === 'iot' && (
        <div>
          <div className="grid-2" style={{ marginBottom: 20 }}>
            <div className="card">
              <h3 style={{ fontSize: 15, fontWeight: 700, marginBottom: 14 }}>السترة الذكية المربوطة</h3>
              {!iot_safety?.assigned_vest ? (
                <div className="empty-state" style={{ padding: 24 }}>لا توجد سترة ذكية مخصصة لهذا الموظف.</div>
              ) : (
                <div className="grid-2">
                  <InfoItem label="الرقم التسلسلي" value={iot_safety.assigned_vest.serial_number} mono />
                  <InfoItem label="الحالة" value={<StatusBadge status={iot_safety.assigned_vest.status} />} />
                  <InfoItem label="صحة البطارية" value={`${iot_safety.assigned_vest.battery_health_pct}%`} mono />
                  <InfoItem
                    label="آخر اتصال"
                    value={
                      iot_safety.assigned_vest.last_seen_at
                        ? new Date(iot_safety.assigned_vest.last_seen_at).toLocaleString('ar-EG')
                        : '—'
                    }
                  />
                </div>
              )}
            </div>

            <div className="card">
              <h3 style={{ fontSize: 15, fontWeight: 700, marginBottom: 14 }}>آخر قراءة حيوية (Telemetry)</h3>
              {!iot_safety?.latest_telemetry ? (
                <div className="empty-state" style={{ padding: 24 }}>لم تصل قراءات حيوية بعد.</div>
              ) : (
                <div className="grid-3">
                  <InfoItem label="النبض" value={`${iot_safety.latest_telemetry.heart_rate} BPM`} mono />
                  <InfoItem label="التنفس" value={`${iot_safety.latest_telemetry.respiration_rate}/min`} mono />
                  <InfoItem label="الحرارة" value={`${iot_safety.latest_telemetry.temp}°C`} mono />
                  <InfoItem label="الحركة" value={iot_safety.latest_telemetry.activity_state} />
                  <InfoItem label="البطارية" value={`${iot_safety.latest_telemetry.battery}%`} mono />
                </div>
              )}
            </div>
          </div>

          <div className="table-wrap">
            <div style={{ padding: '12px 16px', borderBottom: '1px solid var(--border-subtle)', fontWeight: 700 }}>
              آخر تنبيهات السلامة
            </div>
            {(iot_safety?.recent_alerts || []).length === 0 ? (
              <div className="empty-state" style={{ padding: 24 }}>لا توجد تنبيهات مسجلة لهذا العامل.</div>
            ) : (
              <table>
                <thead>
                  <tr>
                    <th>النوع</th>
                    <th>الخطورة</th>
                    <th>الحالة</th>
                    <th>التوقيت</th>
                  </tr>
                </thead>
                <tbody>
                  {iot_safety.recent_alerts.map((a) => (
                    <tr key={a.id}>
                      <td>{a.alert_type}</td>
                      <td><StatusBadge status={a.severity} /></td>
                      <td><StatusBadge status={a.status} /></td>
                      <td className="mono">{new Date(a.created_at).toLocaleString('ar-EG')}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {/* TAB 5: ATTENDANCE */}
      {activeTab === 'attendance' && (
        <div className="kpi-grid">
          <KpiCard label="أيام الحضور المسجلة" value={attendance_summary?.days_logged ?? 0} sub={`شهر ${attendance_summary?.month}/${attendance_summary?.year}`} />
          <KpiCard label="حضور في الموعد" value={attendance_summary?.on_time_days ?? 0} accentColor="var(--sotrah-emerald)" />
          <KpiCard label="أيام التأخير" value={attendance_summary?.late_days ?? 0} sub={`إجمالي: ${attendance_summary?.total_late_minutes ?? 0} دقيقة`} accentColor="var(--sotrah-amber)" />
          <KpiCard label="ساعات العمل الفعلية" value={`${attendance_summary?.total_active_hours ?? 0} س`} sub={`الراحة: ${attendance_summary?.total_rest_hours ?? 0} س · أوفرتايم: ${attendance_summary?.total_overtime_minutes ?? 0} د`} accentColor="var(--sotrah-cyan)" />
        </div>
      )}

      {/* TAB 6: PAYROLL */}
      {activeTab === 'payroll' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          <div className="card">
            <h3 style={{ fontSize: 15, fontWeight: 700, marginBottom: 14 }}>آخر مسير راتب شهري</h3>
            {!payroll_summary?.latest_payroll ? (
              <div className="empty-state" style={{ padding: 24 }}>لم يُحتسب مسير راتب لهذا الموظف بعد.</div>
            ) : (
              <div className="kpi-grid" style={{ marginBottom: 0 }}>
                <KpiCard label="الشهر" value={`${payroll_summary.latest_payroll.month}/${payroll_summary.latest_payroll.year}`} sub={payroll_summary.latest_payroll.is_closed ? 'مغلق نهائياً' : 'مفتوح'} />
                <KpiCard label="الراتب الأساسي" value={`${payroll_summary.latest_payroll.base_salary} ج.م`} />
                <KpiCard label="الإضافات" value={`${payroll_summary.latest_payroll.total_additions} ج.م`} accentColor="var(--sotrah-emerald)" />
                <KpiCard label="الخصومات" value={`${payroll_summary.latest_payroll.total_deductions} ج.م`} accentColor="var(--sotrah-red)" />
                <KpiCard label="الصافي المستحق" value={`${payroll_summary.latest_payroll.net_salary} ج.م`} accentColor="var(--sotrah-orange)" />
              </div>
            )}
          </div>

          <div className="table-wrap">
            <div style={{ padding: '12px 16px', borderBottom: '1px solid var(--border-subtle)', fontWeight: 700 }}>
              تسويات الشهر الجاري
            </div>
            {(payroll_summary?.recent_adjustments || []).length === 0 ? (
              <div className="empty-state" style={{ padding: 24 }}>لا توجد تسويات مالية هذا الشهر.</div>
            ) : (
              <table>
                <thead>
                  <tr>
                    <th>النوع</th>
                    <th>المبلغ</th>
                    <th>التاريخ</th>
                    <th>السبب</th>
                    <th>الاعتماد</th>
                  </tr>
                </thead>
                <tbody>
                  {payroll_summary.recent_adjustments.map((adj) => (
                    <tr key={adj.id}>
                      <td>{adj.type}</td>
                      <td className="mono">{adj.amount} ج.م</td>
                      <td className="mono">{adj.date}</td>
                      <td>{adj.reason || '—'}</td>
                      <td>
                        <span className={`badge ${adj.is_approved ? 'badge-green' : 'badge-amber'}`}>
                          {adj.is_approved ? 'معتمد' : 'بانتظار الاعتماد'}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {/* TAB 7: REQUESTS */}
      {activeTab === 'requests' && (
        <div className="table-wrap">
          {(recent_requests || []).length === 0 ? (
            <div className="empty-state">لا توجد طلبات مسجلة لهذا الموظف.</div>
          ) : (
            <table>
              <thead>
                <tr>
                  <th>نوع الطلب</th>
                  <th>تاريخ البدء</th>
                  <th>الحالة</th>
                  <th>تاريخ التقديم</th>
                </tr>
              </thead>
              <tbody>
                {recent_requests.map((r) => (
                  <tr key={r.id}>
                    <td>{r.request_type}</td>
                    <td className="mono">{r.start_date}</td>
                    <td><StatusBadge status={r.status} /></td>
                    <td className="mono">{new Date(r.created_at).toLocaleString('ar-EG')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}
    </div>
  );
}

function InfoItem({ label, value, mono = false }) {
  return (
    <div>
      <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginBottom: 4 }}>{label}</div>
      <div className={mono ? 'mono' : ''} style={{ fontSize: 13.5, fontWeight: 600, color: 'var(--text-primary)' }}>
        {value || '—'}
      </div>
    </div>
  );
}
