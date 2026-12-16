import React, { useEffect, useState, useCallback, useRef } from 'react';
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
import { useRealtimeAlerts } from '../context/RealtimeAlertsContext';
import {
  getHrOverview,
  getSafetyOverview,
  getEmployees,
} from '../api/workforceApi';
import { canAccess, isManagementOrHR, isSupervisorOrAbove, ROLE_LABELS } from '../utils/rbac';
import KpiCard from '../components/common/KpiCard';
import StatusBadge from '../components/common/StatusBadge';

export default function OverviewPage() {
  const { user, normalizedRole, organization } = useAuth();
  const [loading, setLoading] = useState(true);
  const [hrData, setHrData] = useState(null);
  const [safetyData, setSafetyData] = useState(null);
  const [safetyError, setSafetyError] = useState('');
  const [safetyLoading, setSafetyLoading] = useState(false);
  const [teamEmployees, setTeamEmployees] = useState([]);
  const dataRequest = useRef(0);
  const safetyRequest = useRef(0);
  const { alerts, alertReady, alertError, alertStatus, refreshAlerts } = useRealtimeAlerts();

  const role = normalizedRole || user?.role;
  const showHr = isManagementOrHR(role);
  // Keep FE1 aggregate eligibility, but respect the feature matrix when rendering cards.
  const showSafety = isSupervisorOrAbove(role);
  const showFleet = canAccess(role, 'fleet');
  const showRequestsSummary = showSafety && canAccess(role, 'requestsTasks');
  const showAlerts = canAccess(role, 'comms');
  const showMapLink = canAccess(role, 'liveMap');

  // The same active-alert source drives the global banner, map and this overview.
  const activeAlerts = alerts.filter(a => ['OPEN', 'ACKNOWLEDGED'].includes(a.status));
  const latestAlerts = [...activeAlerts].sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at)).slice(0, 8);
  const criticalCount = activeAlerts.filter(a => a.severity === 'CRITICAL').length;
  const openCount = activeAlerts.filter(a => a.status === 'OPEN').length;
  const acknowledgedCount = activeAlerts.length - openCount;
  const alertUncertain = !alertReady || Boolean(alertError) || alertStatus !== 'connected';
  const alertCount = alertUncertain ? (alertReady ? activeAlerts.length : activeAlerts.length ? `≥ ${activeAlerts.length}` : '—') : activeAlerts.length;
  const alertSummary = alertUncertain ? 'آخر بيانات متاحة — حالة التنبيهات غير مؤكدة' : `مفتوحة: ${openCount} · مستلمة: ${acknowledgedCount} · حرجة: ${criticalCount}`;
  // Ignore polling responses that only change object identity, not the alert lifecycle.
  const alertSignature = JSON.stringify(activeAlerts.map(a => [a.id, a.status]).sort((a, b) => String(a[0]).localeCompare(String(b[0]))));

  const loadData = useCallback(async () => {
    const request = ++dataRequest.current;
    setLoading(true);
    try {
      const [hrRes, empRes] = await Promise.all([
        showHr ? getHrOverview().catch(() => null) : Promise.resolve(null),
        getEmployees({ page_size: 6 }).catch(() => ({ items: [] })),
      ]);
      if (request !== dataRequest.current) return;
      setHrData(hrRes?.kpis || null);
      setTeamEmployees(empRes?.items || []);
    } finally {
      if (request === dataRequest.current) setLoading(false);
    }
  }, [showHr]);

  const loadSafety = useCallback(async () => {
    if (!showSafety) return;
    const request = ++safetyRequest.current;
    setSafetyLoading(true);
    try {
      const response = await getSafetyOverview();
      if (!response?.overview) throw new Error('Missing safety overview');
      if (request !== safetyRequest.current) return;
      setSafetyData(response.overview);
      setSafetyError('');
    } catch {
      if (request === safetyRequest.current) setSafetyError('تعذر تحديث ملخص السلامة؛ قد تكون المؤشرات المجمعة قديمة.');
    } finally {
      if (request === safetyRequest.current) setSafetyLoading(false);
    }
  }, [showSafety]);

  useEffect(() => {
    loadData();
    return () => { ++dataRequest.current; };
  }, [loadData]);

  // Refresh aggregate/response-time metrics on alert changes, not every telemetry frame.
  useEffect(() => {
    loadSafety();
    return () => { ++safetyRequest.current; };
  }, [loadSafety, alertSignature]);

  const refreshOverview = () => {
    loadData();
    loadSafety();
    if (showAlerts) refreshAlerts();
  };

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

  const vestsChartData = showFleet && safetyData?.vests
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

        <button type="button" className="btn btn-ghost btn-sm" onClick={refreshOverview} disabled={loading || safetyLoading}>
          <RefreshCw size={14} className={loading || safetyLoading ? 'spin' : ''} />
          <span>تحديث المؤشرات</span>
        </button>
      </div>

      <style>{` .fe3-overview-kpis { grid-template-columns: repeat(var(--fe3-kpi-columns, 4), minmax(0, 1fr)); } @media (max-width: 1150px) { .fe3-overview-kpis { grid-template-columns: repeat(2, minmax(0, 1fr)); } } @media (max-width: 550px) { .fe3-overview-kpis { grid-template-columns: minmax(0, 1fr); } } `}</style>
      {/* KPI Grid */}
      {loading && !hrData && !safetyData && <div className="card empty-state">جاري تحميل مؤشرات المنشأة...</div>}
      {showSafety && safetyError && <div className="alert-box alert-warning">{safetyError}</div>}
      {showAlerts && alertError && <div className="alert-box alert-warning">{alertError}</div>}
      {showAlerts && alertStatus !== 'connected' && <div className="alert-box alert-warning">الاتصال اللحظي للتنبيهات غير متصل؛ تعتمد القائمة على آخر مزامنة متاحة.</div>}
        <>
          <div className="kpi-grid fe3-overview-kpis" style={{ '--fe3-kpi-columns': hrData && showFleet && safetyData ? 4 : hrData ? 3 : showFleet && safetyData ? (showRequestsSummary ? 4 : 3) : 1 }}>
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

            {showFleet && safetyData && (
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
              </>
            )}
            {showAlerts && (
                <KpiCard
                  label="تنبيهات السلامة النشطة"
                  value={alertCount}
                  sub={alertSummary + (showSafety && safetyData?.alerts?.avg_response_time_sec != null ? ` · متوسط الاستجابة (آخر ملخص): ${safetyData.alerts.avg_response_time_sec} ث` : '')}
                  accentColor={criticalCount > 0 ? 'var(--sotrah-red)' : !alertReady || alertError || alertStatus !== 'connected' || activeAlerts.length > 0 ? 'var(--sotrah-amber)' : 'var(--sotrah-emerald)'}
                  icon={ShieldAlert}
                />
            )}
            {showRequestsSummary && safetyData && (
                <KpiCard
                  label="الطلبات والمهام الجارية"
                  value={(safetyData.pending_requests_count ?? 0) + (safetyData.pending_tasks_count ?? 0)}
                  sub={`طلبات معلقة: ${safetyData.pending_requests_count ?? 0} · مهام نشطة: ${safetyData.pending_tasks_count ?? 0}`}
                  accentColor="var(--sotrah-amber)"
                  icon={ClipboardList}
                />
            )}
          </div>

          {/* Charts Row */}
          {(hrData || (showFleet && safetyData)) && (
            <div className="grid-2" style={{ marginBottom: 24, ...(!(hrData && showFleet && safetyData) ? { gridTemplateColumns: 'minmax(0, 1fr)' } : {}) }}>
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

              {showFleet && safetyData && (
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
            {showAlerts && <div className="table-wrap">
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
                  <span>آخر تنبيهات السلامة النشطة</span>
                </div>
                {showMapLink && <Link to="/live-map" className="btn btn-ghost btn-sm">
                  <span>الخريطة الحية</span>
                  <ArrowUpLeft size={13} />
                </Link>}
              </div>

              {latestAlerts.length === 0 ? (
                <div className="empty-state" style={{ padding: 32 }}>
                  {!alertReady || alertError || alertStatus !== 'connected'
                    ? 'لا يمكن تأكيد حالة التنبيهات الحالية؛ تحقق من المزامنة.'
                    : 'لا توجد تنبيهات سلامة نشطة في القائمة الحالية.'}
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
                    {latestAlerts.map((al) => (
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
              {activeAlerts.length > 8 && <div style={{ padding: 12, color: 'var(--text-muted)', fontSize: 12 }}>عرض أحدث 8 من {alertCount} تنبيه نشط.</div>}
            </div>}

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
    </div>
  );
}
