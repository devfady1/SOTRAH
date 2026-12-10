import React, { useEffect, useState, useCallback } from 'react';
import { Link } from 'react-router-dom';
import {
  Users,
  Radio,
  ShieldAlert,
  Clock,
  Activity,
  Server,
  ClipboardList,
  RefreshCw,
  ArrowUpLeft,
  CheckCircle2,
  Lock,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Cell,
} from 'recharts';
import { useAuth } from '../context/AuthContext';
import {
  getHrOverview,
  getSafetyOverview,
  getOpenAlerts,
  getEmployees,
} from '../api/workforceApi';
import { isManagementOrHR, isSupervisorOrAbove, ROLE_LABELS } from '../utils/rbac';
import KpiCard from '../components/common/KpiCard';
import StatusBadge from '../components/common/StatusBadge';

export default function OverviewPage() {
  const { user, normalizedRole, organization } = useAuth();
  const [loading, setLoading] = useState(true);
  const [hrData, setHrData] = useState(null);
  const [safetyData, setSafetyData] = useState(null);
  const [alerts, setAlerts] = useState([]);
  const [teamEmployees, setTeamEmployees] = useState([]);

  const showHr = isManagementOrHR(user?.role);
  const showSafety = isSupervisorOrAbove(user?.role);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const promises = [
        showHr ? getHrOverview().catch(() => null) : Promise.resolve(null),
        showSafety ? getSafetyOverview().catch(() => null) : Promise.resolve(null),
        getOpenAlerts({ status: 'OPEN', page_size: 8 }).catch(() => ({ items: [] })),
        getEmployees({ page_size: 6 }).catch(() => ({ items: [] })),
      ];
      const [hrRes, safetyRes, alertsRes, empRes] = await Promise.all(promises);
      setHrData(hrRes?.kpis || null);
      setSafetyData(safetyRes?.overview || null);
      setAlerts(alertsRes?.items || []);
      setTeamEmployees(empRes?.items || []);
    } finally {
      setLoading(false);
    }
  }, [showHr, showSafety]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const attendanceChartData = hrData
    ? [
        { name: 'مجدولون اليوم', value: hrData.scheduled_today ?? 0, color: '#38bdf8' },
        { name: 'حاضرون الآن', value: hrData.present_today ?? 0, color: '#10b981' },
        { name: 'تأخير', value: hrData.late_today ?? 0, color: '#f59e0b' },
        { name: 'غياب', value: hrData.absent_today ?? 0, color: '#ef4444' },
      ]
    : [];

  const hoursChartData = hrData
    ? [
        { name: 'ساعات العمل الفعلية', value: hrData.active_hours_today ?? 0, color: '#ff5d1a' },
        { name: 'ساعات الراحة', value: hrData.rest_hours_today ?? 0, color: '#858a96' },
      ]
    : [];

  const vestsChartData = safetyData?.vests
    ? [
        { name: 'نشطة بالميدان', value: safetyData.vests.active ?? 0, color: '#10b981' },
        { name: 'مخصصة وجاهزة', value: safetyData.vests.assigned_available ?? 0, color: '#38bdf8' },
        { name: 'صيانة', value: safetyData.vests.maintenance ?? 0, color: '#f59e0b' },
        { name: 'بطارية منخفضة', value: safetyData.vests.low_battery ?? 0, color: '#ef4444' },
      ]
    : [];

  return (
    <div>
      {/* Header */}
      <div className="page-header">
        <div>
          <h1 className="page-title">نظرة عامة والتحليلات</h1>
          <p className="page-subtitle">
            مرحباً {user?.full_name || user?.first_name} ({ROLE_LABELS[normalizedRole] || normalizedRole}) —{' '}
            {organization?.name}
          </p>
        </div>

        <button type="button" className="btn btn-ghost btn-sm" onClick={loadData} disabled={loading}>
          <RefreshCw size={14} className={loading ? 'spin' : ''} />
          <span>تحديث المؤشرات</span>
        </button>
      </div>

      {/* KPI Grid */}
      {loading && !hrData && !safetyData ? (
        <div className="card empty-state">جاري تحميل مؤشرات المنشأة...</div>
      ) : (
        <>
          <div className="kpi-grid">
            {hrData && (
              <>
                <KpiCard
                  label="القوى العاملة"
                  value={hrData.total_employees}
                  sub={`نشط على رأس العمل: ${hrData.active_employees} · المواقع: ${hrData.sites_count}`}
                  accentColor="var(--sotrah-cyan)"
                  icon={Users}
                />
                <KpiCard
                  label="تغطية الحضور اليوم"
                  value={`${hrData.coverage_pct}%`}
                  sub={`حاضر ${hrData.present_today} من أصل ${hrData.scheduled_today} · تأخير: ${hrData.late_today}`}
                  accentColor="var(--sotrah-emerald)"
                  icon={CheckCircle2}
                />
                <KpiCard
                  label="ساعات العمل مقابل الراحة"
                  value={`${hrData.active_hours_today} س`}
                  sub={`ساعات الراحة المرصودة اليوم: ${hrData.rest_hours_today} س`}
                  accentColor="var(--sotrah-orange)"
                  icon={Clock}
                />
                <KpiCard
                  label={`إغلاق رواتب (${hrData.payroll_month}/${hrData.payroll_year})`}
                  value={hrData.is_payroll_closed ? 'مغلق' : 'مفتوح'}
                  sub={hrData.is_payroll_closed ? 'تم اعتماد وإغلاق مسير الشهر' : 'متاح لإضافة التسويات'}
                  accentColor={hrData.is_payroll_closed ? 'var(--sotrah-emerald)' : 'var(--sotrah-amber)'}
                  icon={Lock}
                />
              </>
            )}

            {safetyData && (
              <>
                <KpiCard
                  label="السترات الذكية بالمنشأة"
                  value={`${safetyData.vests?.active ?? 0} / ${safetyData.vests?.total ?? 0}`}
                  sub={`صيانة: ${safetyData.vests?.maintenance ?? 0} · بطارية منخفضة: ${safetyData.vests?.low_battery ?? 0}`}
                  accentColor="var(--sotrah-emerald)"
                  icon={Radio}
                />
                <KpiCard
                  label="البوابات المحلية (RPi4)"
                  value={`${safetyData.gateways?.online ?? 0} / ${safetyData.gateways?.total ?? 0}`}
                  sub={`منقطعة الآن: ${safetyData.gateways?.offline ?? 0}`}
                  accentColor={safetyData.gateways?.offline > 0 ? 'var(--sotrah-amber)' : 'var(--sotrah-cyan)'}
                  icon={Server}
                />
                <KpiCard
                  label="تنبيهات الطوارئ المفتوحة"
                  value={safetyData.alerts?.open_total ?? 0}
                  sub={`حرج (SOS/سقوط): ${safetyData.alerts?.open_sos ?? 0} · متوسط الاستجابة: ${safetyData.alerts?.avg_response_time_sec ?? 0} ث`}
                  accentColor={(safetyData.alerts?.open_sos ?? 0) > 0 ? 'var(--sotrah-red)' : 'var(--sotrah-emerald)'}
                  icon={ShieldAlert}
                />
                <KpiCard
                  label="الطلبات والمهام الجارية"
                  value={(safetyData.pending_requests_count ?? 0) + (safetyData.pending_tasks_count ?? 0)}
                  sub={`طلبات معلقة: ${safetyData.pending_requests_count ?? 0} · مهام نشطة: ${safetyData.pending_tasks_count ?? 0}`}
                  accentColor="var(--sotrah-amber)"
                  icon={ClipboardList}
                />
              </>
            )}
          </div>

          {/* Charts Row */}
          {(hrData || safetyData) && (
            <div className="grid-2" style={{ marginBottom: 24 }}>
              {hrData && (
                <div className="card">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
                    <h3 style={{ fontSize: 15, fontWeight: 700 }}>تحليل الحضور والساعات اليومية</h3>
                    <span className="mono" style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                      TODAY HR TELEMETRY
                    </span>
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                    <div style={{ height: 220 }}>
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={attendanceChartData}>
                          <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                          <XAxis dataKey="name" stroke="#858a96" fontSize={11} />
                          <YAxis stroke="#858a96" fontSize={11} />
                          <Tooltip
                            contentStyle={{ background: '#101218', border: '1px solid rgba(255,255,255,0.12)', borderRadius: 8 }}
                          />
                          <Bar dataKey="value" radius={[6, 6, 0, 0]}>
                            {attendanceChartData.map((item) => (
                              <Cell key={item.name} fill={item.color} />
                            ))}
                          </Bar>
                        </BarChart>
                      </ResponsiveContainer>
                    </div>

                    <div style={{ height: 220 }}>
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={hoursChartData}>
                          <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                          <XAxis dataKey="name" stroke="#858a96" fontSize={11} />
                          <YAxis stroke="#858a96" fontSize={11} />
                          <Tooltip
                            contentStyle={{ background: '#101218', border: '1px solid rgba(255,255,255,0.12)', borderRadius: 8 }}
                          />
                          <Bar dataKey="value" radius={[6, 6, 0, 0]}>
                            {hoursChartData.map((item) => (
                              <Cell key={item.name} fill={item.color} />
                            ))}
                          </Bar>
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </div>
                </div>
              )}

              {safetyData && (
                <div className="card">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
                    <h3 style={{ fontSize: 15, fontWeight: 700 }}>توزيع جاهزية السترات الذكية</h3>
                    <span className="mono" style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                      FLEET READINESS
                    </span>
                  </div>
                  <div style={{ height: 220 }}>
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={vestsChartData}>
                        <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                        <XAxis dataKey="name" stroke="#858a96" fontSize={11} />
                        <YAxis stroke="#858a96" fontSize={11} />
                        <Tooltip
                          contentStyle={{ background: '#101218', border: '1px solid rgba(255,255,255,0.12)', borderRadius: 8 }}
                        />
                        <Bar dataKey="value" radius={[6, 6, 0, 0]}>
                          {vestsChartData.map((item) => (
                            <Cell key={item.name} fill={item.color} />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Open Critical Alerts & Quick Access */}
          <div className="grid-2">
            <div className="table-wrap">
              <div
                style={{
                  padding: '14px 18px',
                  borderBottom: '1px solid var(--border-subtle)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700, fontSize: 14.5 }}>
                  <Activity size={17} color="var(--sotrah-red)" />
                  <span>آخر التنبيهات المفتوحة (Open Alerts)</span>
                </div>
                <Link to="/live-map" className="btn btn-ghost btn-sm">
                  <span>الخريطة الحية</span>
                  <ArrowUpLeft size={13} />
                </Link>
              </div>

              {alerts.length === 0 ? (
                <div className="empty-state" style={{ padding: 32 }}>
                  لا توجد تنبيهات سلامة مفتوحة حالياً — الوضع مستقر.
                </div>
              ) : (
                <table>
                  <thead>
                    <tr>
                      <th>العامل / السترة</th>
                      <th>النوع</th>
                      <th>الخطورة</th>
                      <th>الحالة</th>
                      <th>الوقت</th>
                    </tr>
                  </thead>
                  <tbody>
                    {alerts.map((al) => (
                      <tr key={al.id}>
                        <td>
                          <div style={{ fontWeight: 600, color: 'var(--text-primary)' }}>
                            {al.worker_name || 'غير مرتبط'}
                          </div>
                          <div className="mono" style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                            {al.vest_serial || '—'}
                          </div>
                        </td>
                        <td>{al.alert_type_display || al.alert_type}</td>
                        <td>
                          <StatusBadge status={al.severity} label={al.severity_display} />
                        </td>
                        <td>
                          <StatusBadge status={al.status} label={al.status_display} />
                        </td>
                        <td className="mono" style={{ fontSize: 11.5 }}>
                          {al.created_at ? new Date(al.created_at).toLocaleString('ar-EG') : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>

            {/* Team Workforce Snapshot */}
            <div className="table-wrap">
              <div
                style={{
                  padding: '14px 18px',
                  borderBottom: '1px solid var(--border-subtle)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700, fontSize: 14.5 }}>
                  <Users size={17} color="var(--sotrah-orange)" />
                  <span>كوادر المنشأة والنطاق ({teamEmployees.length})</span>
                </div>
                <Link to="/workforce" className="btn btn-ghost btn-sm">
                  <span>عرض الكل</span>
                  <ArrowUpLeft size={13} />
                </Link>
              </div>

              {teamEmployees.length === 0 ? (
                <div className="empty-state" style={{ padding: 32 }}>
                  لا توجد ملفات موظفين ضمن نطاق العرض الحالي.
                </div>
              ) : (
                <table>
                  <thead>
                    <tr>
                      <th>الكود</th>
                      <th>الاسم والوظيفة</th>
                      <th>الموقع</th>
                      <th>الملف</th>
                    </tr>
                  </thead>
                  <tbody>
                    {teamEmployees.map((emp) => (
                      <tr key={emp.id}>
                        <td className="mono" style={{ color: 'var(--sotrah-orange)', fontSize: 12 }}>
                          {emp.employee_code}
                        </td>
                        <td>
                          <div style={{ fontWeight: 600, color: 'var(--text-primary)' }}>
                            {emp.user_details?.full_name || emp.user_details?.email}
                          </div>
                          <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                            {emp.job_title || emp.department_name || '—'}
                          </div>
                        </td>
                        <td style={{ fontSize: 12 }}>{emp.primary_site_name || '—'}</td>
                        <td>
                          <Link to={`/workforce/${emp.id}`} className="btn btn-ghost btn-sm">
                            360°
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
