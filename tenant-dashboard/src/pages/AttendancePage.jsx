import React, { useState, useEffect, useCallback } from 'react';
import { Clock, ShieldCheck, AlertCircle, CheckCircle2, RefreshCw } from 'lucide-react';
import { getAttendanceLogs } from '../api/attendanceApi';
import { getSites, getDepartments } from '../api/orgApi';
import { getEmployees } from '../api/workforceApi';
import { formatApiError } from '../api/client';
import KpiCard from '../components/common/KpiCard';
import StatusBadge from '../components/common/StatusBadge';
import Pagination from '../components/common/Pagination';
import { useToast } from '../components/common/Toast';

const ATTENDANCE_STATUSES = [
  { code: 'ON_TIME', label: 'في الموعد' },
  { code: 'LATE', label: 'متأخر' },
  { code: 'ABSENT', label: 'غائب' },
  { code: 'EARLY_OUT', label: 'انصراف مبكر' },
  { code: 'NO_CLOCK_OUT', label: 'بدون انصراف' },
];

export default function AttendancePage() {
  const { showToast } = useToast();
  const [data, setData] = useState({ items: [], count: 0 });
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);

  const [sites, setSites] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [employees, setEmployees] = useState([]);

  const [filters, setFilters] = useState({
    date_from: '',
    date_to: '',
    site: '',
    department: '',
    worker: '',
    status: '',
  });

  useEffect(() => {
    Promise.all([
      getSites({ page_size: 100 }).catch(() => ({ items: [] })),
      getDepartments({ page_size: 100 }).catch(() => ({ items: [] })),
      getEmployees({ page_size: 200 }).catch(() => ({ items: [] })),
    ]).then(([sRes, dRes, eRes]) => {
      setSites(sRes.items || []);
      setDepartments(dRes.items || []);
      setEmployees(eRes.items || []);
    });
  }, []);

  const loadLogs = useCallback(async () => {
    setLoading(true);
    try {
      const params = {
        page,
        page_size: 20,
        ...Object.fromEntries(Object.entries(filters).filter(([, v]) => v !== '')),
      };
      const res = await getAttendanceLogs(params);
      setData(res);
    } catch (err) {
      showToast(formatApiError(err, 'تعذر تحميل سجلات الحضور'), 'error');
    } finally {
      setLoading(false);
    }
  }, [page, filters, showToast]);

  useEffect(() => {
    loadLogs();
  }, [loadLogs]);

  const setFilter = (k, v) => {
    setFilters((f) => ({ ...f, [k]: v }));
    setPage(1);
  };

  // Compute summary stats from current slice
  const totalActiveHours = data.items.reduce((acc, r) => acc + parseFloat(r.active_hours || 0), 0);
  const totalRestHours = data.items.reduce((acc, r) => acc + parseFloat(r.rest_hours || 0), 0);
  const vestVerifiedCount = data.items.filter((r) => r.vest_verified).length;

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">الحضور وساعات العمل الفعلية</h1>
          <p className="page-subtitle">
            مراقبة البصمة الجغرافية (Geofence)، التحقق من ارتداء السترة الذكية، ومقارنة ساعات النشاط مقابل الراحة
          </p>
        </div>

        <button className="btn btn-ghost btn-sm" onClick={loadLogs} disabled={loading}>
          <RefreshCw size={14} className={loading ? 'spin' : ''} /> تحديث السجل
        </button>
      </div>

      {/* KPIs */}
      <div className="kpi-grid">
        <KpiCard label="إجمالي السجلات المطابقة" value={data.count} icon={Clock} accentColor="var(--sotrah-cyan)" />
        <KpiCard
          label="ساعات العمل الفعلية (بالصفحة)"
          value={`${totalActiveHours.toFixed(1)} س`}
          sub={`ساعات الراحة: ${totalRestHours.toFixed(1)} س`}
          icon={CheckCircle2}
          accentColor="var(--sotrah-emerald)"
        />
        <KpiCard
          label="تحقق السترة الذكية (بالصفحة)"
          value={`${vestVerifiedCount} / ${data.items.length}`}
          icon={ShieldCheck}
          accentColor="var(--sotrah-orange)"
        />
        <KpiCard
          label="حالات التأخير والغياب (بالصفحة)"
          value={data.items.filter((r) => r.status === 'LATE' || r.status === 'ABSENT').length}
          icon={AlertCircle}
          accentColor="var(--sotrah-amber)"
        />
      </div>

      {/* Filters */}
      <div className="filters-bar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>من:</span>
          <input
            type="date"
            className="form-input mono"
            style={{ width: 150 }}
            value={filters.date_from}
            onChange={(e) => setFilter('date_from', e.target.value)}
          />
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>إلى:</span>
          <input
            type="date"
            className="form-input mono"
            style={{ width: 150 }}
            value={filters.date_to}
            onChange={(e) => setFilter('date_to', e.target.value)}
          />
        </div>

        <select
          className="form-select"
          style={{ maxWidth: 180 }}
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
          value={filters.worker}
          onChange={(e) => setFilter('worker', e.target.value)}
        >
          <option value="">كل الموظفين</option>
          {employees.map((emp) => {
            const uid = emp.user || emp.user_details?.id;
            return (
              <option key={uid} value={uid}>
                {emp.employee_code} — {emp.user_details?.full_name || emp.user_details?.email}
              </option>
            );
          })}
        </select>

        <select
          className="form-select"
          style={{ maxWidth: 165 }}
          value={filters.status}
          onChange={(e) => setFilter('status', e.target.value)}
        >
          <option value="">كل الحالات</option>
          {ATTENDANCE_STATUSES.map((st) => (
            <option key={st.code} value={st.code}>
              {st.label}
            </option>
          ))}
        </select>
      </div>

      {/* Table */}
      <div className="table-wrap">
        {loading ? (
          <div className="empty-state">جاري تحميل سجلات الحضور...</div>
        ) : data.items.length === 0 ? (
          <div className="empty-state">لا توجد سجلات حضور مطابقة للفلاتر الحالية.</div>
        ) : (
          <table>
            <thead>
              <tr>
                <th>التاريخ</th>
                <th>العامل</th>
                <th>الموقع / الوردية</th>
                <th>الحضور والانصراف</th>
                <th>العمل الفعلي مقابل الراحة</th>
                <th>التأخير / الأوفرتايم</th>
                <th>السترة</th>
                <th>الحالة</th>
              </tr>
            </thead>
            <tbody>
              {data.items.map((log) => (
                <tr key={log.id}>
                  <td className="mono" style={{ color: 'var(--sotrah-orange)', fontWeight: 600 }}>
                    {log.date}
                  </td>
                  <td style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{log.worker_name}</td>
                  <td>
                    <div>{log.site_name || '—'}</div>
                    <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{log.shift_name || ''}</div>
                  </td>
                  <td className="mono" style={{ fontSize: 12 }}>
                    <div>
                      دخول:{' '}
                      <span style={{ color: 'var(--sotrah-emerald)' }}>
                        {log.clock_in ? new Date(log.clock_in).toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' }) : '—'}
                      </span>
                    </div>
                    <div>
                      خروج:{' '}
                      <span style={{ color: 'var(--sotrah-cyan)' }}>
                        {log.clock_out ? new Date(log.clock_out).toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' }) : 'لم ينصرف'}
                      </span>
                    </div>
                  </td>
                  <td className="mono" style={{ fontSize: 12 }}>
                    <span style={{ color: 'var(--sotrah-emerald)', fontWeight: 700 }}>{log.active_hours} س عمل</span>
                    <span style={{ color: 'var(--text-muted)' }}> / {log.rest_hours} س راحة</span>
                  </td>
                  <td className="mono" style={{ fontSize: 12 }}>
                    {log.late_minutes > 0 ? (
                      <span style={{ color: 'var(--sotrah-amber)' }}>تأخير {log.late_minutes} د</span>
                    ) : (
                      <span style={{ color: 'var(--text-muted)' }}>0 د تأخير</span>
                    )}
                    {log.overtime_minutes > 0 && (
                      <div style={{ color: 'var(--sotrah-cyan)' }}>+{log.overtime_minutes} د إضافي</div>
                    )}
                  </td>
                  <td>
                    {log.vest_verified ? (
                      <span className="badge badge-green">
                        <ShieldCheck size={12} /> موثقة
                      </span>
                    ) : (
                      <span className="badge badge-gray">غير مربوطة</span>
                    )}
                  </td>
                  <td>
                    <StatusBadge status={log.status} label={log.status_display} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <Pagination count={data.count} page={page} pageSize={20} onChange={setPage} />
    </div>
  );
}
