import React, { useState, useEffect } from 'react';
import { FileSpreadsheet, FileText, Eye } from 'lucide-react';
import { fetchReportJson } from '../api/reportsApi';
import { downloadReportFile } from '../utils/downloadBlob';
import { getSites } from '../api/orgApi';
import { formatApiError } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { isManagementOrHR, isSupervisorOrAbove } from '../utils/rbac';
import { useToast } from '../components/common/Toast';

const REPORTS_CONFIG = [
  {
    key: 'attendance',
    title: 'تقرير الحضور وساعات العمل',
    desc: 'سجلات الحضور والانصراف وساعات العمل الفعلي مقابل الراحة والتحقق من السترة.',
    endpoint: '/reports/attendance/',
    filenamePrefix: 'attendance_report',
    filterMode: 'date_site',
    checkAccess: (role) => isSupervisorOrAbove(role),
  },
  {
    key: 'payroll',
    title: 'تقرير الرواتب والاستحقاقات الشهري',
    desc: 'كشف المرتبات الأساسي والإضافات والخصومات وصافي الراتب وحالة الإغلاق.',
    endpoint: '/reports/payroll/',
    filenamePrefix: 'payroll_report',
    filterMode: 'month_year',
    checkAccess: (role) => isManagementOrHR(role),
  },
  {
    key: 'safety',
    title: 'تقرير حوادث السلامة والـ SOS',
    desc: 'تحليل تنبيهات الطوارئ والسقوط ومتوسط زمن الاستجابة بالثواني.',
    endpoint: '/reports/safety/',
    filenamePrefix: 'safety_alerts_report',
    filterMode: 'date_only',
    checkAccess: (role) => isSupervisorOrAbove(role),
  },
  {
    key: 'requests-tasks',
    title: 'تقرير الطلبات والمهام الميدانية',
    desc: 'ملخص طلبات الإجازات والمأموريات والسلف وتقدم المهام الموكلة.',
    endpoint: '/reports/requests-tasks/',
    filenamePrefix: 'requests_tasks_report',
    filterMode: 'none',
    checkAccess: (role) => isManagementOrHR(role),
  },
  {
    key: 'vest-readiness',
    title: 'تقرير جاهزية السترات والبوابات',
    desc: 'جرد السترات الذكية ونسب البطاريات وحالة بوابات Raspberry Pi 4.',
    endpoint: '/reports/vest-readiness/',
    filenamePrefix: 'vest_readiness_report',
    filterMode: 'none',
    checkAccess: () => true,
  },
];

export default function ReportsExportsPage() {
  const { user } = useAuth();
  const { showToast } = useToast();

  const now = new Date();
  const [sites, setSites] = useState([]);
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [siteId, setSiteId] = useState('');
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [year, setYear] = useState(now.getFullYear());

  const [busyKey, setBusyKey] = useState(null);
  const [previewReport, setPreviewReport] = useState(null); // { title, rows: [] }

  useEffect(() => {
    getSites({ page_size: 100 })
      .then((res) => setSites(res.items || []))
      .catch(() => {});
  }, []);

  const visibleReports = REPORTS_CONFIG.filter((r) => r.checkAccess(user?.role));

  const buildParams = (cfg) => {
    if (cfg.filterMode === 'date_site') {
      return {
        date_from: dateFrom || undefined,
        date_to: dateTo || undefined,
        site: siteId || undefined,
      };
    }
    if (cfg.filterMode === 'date_only') {
      return {
        date_from: dateFrom || undefined,
        date_to: dateTo || undefined,
      };
    }
    if (cfg.filterMode === 'month_year') {
      return { month, year };
    }
    return {};
  };

  const handlePreview = async (cfg) => {
    setBusyKey(`${cfg.key}-json`);
    try {
      const res = await fetchReportJson(cfg.endpoint, buildParams(cfg));
      setPreviewReport({
        title: cfg.title,
        rows: res?.results || [],
      });
    } catch (err) {
      showToast(formatApiError(err, 'تعذر تحميل معاينة التقرير'), 'error');
    } finally {
      setBusyKey(null);
    }
  };

  const handleExport = async (cfg, ext) => {
    setBusyKey(`${cfg.key}-${ext}`);
    try {
      const params = { ...buildParams(cfg), format: ext };
      await downloadReportFile(cfg.endpoint, params, `${cfg.filenamePrefix}.${ext}`);
      showToast(`تم تنزيل ملف ${cfg.filenamePrefix}.${ext} بنجاح`);
    } catch (err) {
      showToast(formatApiError(err, 'تعذر تصدير الملف'), 'error');
    } finally {
      setBusyKey(null);
    }
  };

  const previewColumns =
    previewReport?.rows?.length > 0 ? Object.keys(previewReport.rows[0]) : [];

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">التقارير والتصدير</h1>
          <p className="page-subtitle">
            معاينة حية وتصدير رسمي لملفات Excel (`.xlsx`) و PDF العربية (`.pdf`) عبر الخادم
          </p>
        </div>
      </div>

      {/* Shared Report Filter Parameters */}
      <div className="filters-bar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>من:</span>
          <input
            type="date"
            className="form-input mono"
            style={{ width: 150 }}
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
          />
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>إلى:</span>
          <input
            type="date"
            className="form-input mono"
            style={{ width: 150 }}
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
          />
        </div>
        <select
          className="form-select"
          style={{ maxWidth: 200 }}
          value={siteId}
          onChange={(e) => setSiteId(e.target.value)}
        >
          <option value="">كل المواقع</option>
          {sites.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>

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
          style={{ width: 90 }}
          value={year}
          onChange={(e) => setYear(Number(e.target.value))}
        />
      </div>

      {/* Reports Grid */}
      <div className="grid-2" style={{ marginBottom: 24 }}>
        {visibleReports.map((cfg) => (
          <div key={cfg.key} className="card" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 16 }}>
            <div>
              <h3 style={{ fontSize: 16, fontWeight: 700, marginBottom: 6 }}>{cfg.title}</h3>
              <p style={{ fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.6 }}>{cfg.desc}</p>
            </div>

            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button
                className="btn btn-ghost btn-sm"
                disabled={busyKey !== null}
                onClick={() => handlePreview(cfg)}
              >
                <Eye size={14} /> {busyKey === `${cfg.key}-json` ? 'جاري التحميل...' : 'معاينة الجدول'}
              </button>

              <button
                className="btn btn-success btn-sm"
                disabled={busyKey !== null}
                onClick={() => handleExport(cfg, 'xlsx')}
              >
                <FileSpreadsheet size={14} /> {busyKey === `${cfg.key}-xlsx` ? 'جاري التصدير...' : 'تصدير Excel (.xlsx)'}
              </button>

              <button
                className="btn btn-primary btn-sm"
                disabled={busyKey !== null}
                onClick={() => handleExport(cfg, 'pdf')}
              >
                <FileText size={14} /> {busyKey === `${cfg.key}-pdf` ? 'جاري التصدير...' : 'تصدير PDF (.pdf)'}
              </button>
            </div>
          </div>
        ))}
      </div>

      {/* Live Preview Table */}
      {previewReport && (
        <div className="table-wrap">
          <div
            style={{
              padding: '14px 18px',
              borderBottom: '1px solid var(--border-subtle)',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
            }}
          >
            <div style={{ fontWeight: 700, fontSize: 15 }}>
              معاينة: {previewReport.title} ({previewReport.rows.length} سجل)
            </div>
            <button className="btn btn-ghost btn-sm" onClick={() => setPreviewReport(null)}>
              إغلاق المعاينة
            </button>
          </div>

          {previewReport.rows.length === 0 ? (
            <div className="empty-state">لا توجد بيانات مطابقة في هذا التقرير للفترة المحددة.</div>
          ) : (
            <table>
              <thead>
                <tr>
                  {previewColumns.map((col) => (
                    <th key={col} className="mono">{col}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {previewReport.rows.map((row, idx) => (
                  <tr key={row.id || idx}>
                    {previewColumns.map((col) => (
                      <td key={col} className="mono" style={{ fontSize: 12 }}>
                        {typeof row[col] === 'boolean'
                          ? row[col]
                            ? 'نعم'
                            : 'لا'
                          : row[col] ?? '—'}
                      </td>
                    ))}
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
