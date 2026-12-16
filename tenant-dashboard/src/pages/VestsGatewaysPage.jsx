import React, { useState, useEffect, useRef } from 'react';
import {
  Radio,
  Users,
  RefreshCw,
  Wifi,
  QrCode,
} from 'lucide-react';

import {
  getTenantVests,
  getTenantGateways,
  assignVestWorker,
  bindVestQR,
} from '../api/iotSafetyApi';

import { getEmployees } from '../api/workforceApi';
import { formatApiError } from '../api/client';
import KpiCard from '../components/common/KpiCard';

const DISPLAY_PAGE_SIZE = 10;

async function loadAllPages(fetchPage) {
  const firstPage = await fetchPage({ page: 1 });
  const items = [...firstPage.items];
  const total = firstPage.count;

  let page = 2;

  while (items.length < total) {
    const result = await fetchPage({ page });

    if (result.items.length === 0) {
      throw new Error('تعذر تحميل جميع صفحات البيانات');
    }

    items.push(...result.items);
    page += 1;
  }

  return { items, count: total };
}

function canAssignVest(vest) {
  return ['IN_STOCK', 'ASSIGNED', 'ACTIVE'].includes(vest.status);
}

function eligibleWorkers(employees) {
  const workers = new Map();
  for (const emp of employees) {
    const account = emp.user_details;
    if (!emp.user || account?.id !== emp.user ||
        account.role !== 'WORKER' || account.is_active !== true) continue;
    workers.set(emp.user, {
      id: emp.user,
      name: account.full_name || account.email || emp.employee_code || emp.user,
      code: emp.employee_code || '',
    });
  }
  return [...workers.values()].sort((a, b) => a.name.localeCompare(b.name, 'ar'));
}

export default function VestsGatewaysPage() {
  const [vests, setVests] = useState([]);
  const [gateways, setGateways] = useState([]);
  const [activeTab, setActiveTab] = useState('vests');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [page, setPage] = useState(1);
  const [assignmentMode, setAssignmentMode] = useState(null);
  const [directVest, setDirectVest] = useState(null);
  const [qrSerial, setQrSerial] = useState('');
  const qrMode = assignmentMode === 'qr';
  const assignmentVest = qrMode
    ? vests.find((vest) => vest.serial_number === qrSerial.trim()) || null
    : directVest;
  const [workers, setWorkers] = useState([]);
  const [workersLoading, setWorkersLoading] = useState(false);
  const [workersError, setWorkersError] = useState('');
  const [workersRetry, setWorkersRetry] = useState(0);
  const [workerId, setWorkerId] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [assignmentError, setAssignmentError] = useState('');
  const [notice, setNotice] = useState('');
  const submittingRef = useRef(false);

  useEffect(() => {
    let cancelled = false;

    const loadData = async () => {
      setLoading(true);
      setError('');

      try {
        const [vestsRes, gatewaysRes] = await Promise.all([
          loadAllPages(getTenantVests),
          loadAllPages(getTenantGateways),
        ]);

        if (cancelled) return;

        setVests(vestsRes.items || []);
        setGateways(gatewaysRes.items || []);
      } catch (err) {
        if (!cancelled) {
          setVests([]);
          setGateways([]);
          setError(
            formatApiError(err, 'تعذر تحميل بيانات الأجهزة')
          );
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };

    loadData();

    return () => {
      cancelled = true;
    };
  }, [refreshKey]);

  useEffect(() => {
    if (!assignmentMode) return;
    let cancelled = false;
    setWorkersLoading(true);
    setWorkersError('');
    loadAllPages(getEmployees)
      .then((res) => {
        if (!cancelled) setWorkers(eligibleWorkers(res.items));
      })
      .catch((err) => {
        if (!cancelled) {
          setWorkers([]);
          setWorkersError(formatApiError(err, 'تعذر تحميل قائمة العمال'));
        }
      })
      .finally(() => {
        if (!cancelled) setWorkersLoading(false);
      });
    return () => { cancelled = true; };
  }, [assignmentMode, workersRetry]);

  const selectedWorker = workers.find((worker) => worker.id === workerId);
  const previousVest = vests.find((vest) =>
    vest.id !== assignmentVest?.id && vest.assigned_worker?.id === workerId
  );
  const alreadyAssigned = Boolean(workerId && assignmentVest?.assigned_worker?.id === workerId);

  function openAssignment(vest) {
    if (!canAssignVest(vest) || submittingRef.current) return;
    setWorkers([]);
    setWorkersLoading(true);
    setWorkersError('');
    setWorkerId('');
    setConfirmed(false);
    setAssignmentError('');
    setNotice('');
    setDirectVest(vest);
    setQrSerial('');
    setAssignmentMode('direct');
  }

  function openQrBinding() {
    if (loading || error || submittingRef.current) return;
    setDirectVest(null);
    setQrSerial('');
    setWorkers([]);
    setWorkersLoading(true);
    setWorkersError('');
    setWorkerId('');
    setConfirmed(false);
    setAssignmentError('');
    setNotice('');
    setAssignmentMode('qr');
  }

  function closeAssignment() {
    if (submittingRef.current) return;
    setAssignmentMode(null);
    setDirectVest(null);
    setQrSerial('');
    setWorkers([]);
    setWorkerId('');
    setConfirmed(false);
    setAssignmentError('');
  }

  async function submitAssignment(event) {
    event.preventDefault();
    if (submittingRef.current || !assignmentMode || !assignmentVest || !canAssignVest(assignmentVest) ||
        workersLoading || workersError || !selectedWorker || alreadyAssigned || !confirmed) return;
    submittingRef.current = true;
    setSaving(true);
    setAssignmentError('');
    try {
      if (qrMode) {
        await bindVestQR(assignmentVest.serial_number, selectedWorker.id);
      } else {
        await assignVestWorker(assignmentVest.id, selectedWorker.id);
      }
      setNotice(qrMode ? 'تم ربط السترة عبر QR بنجاح.' : 'تم تخصيص السترة للعامل بنجاح.');
      setAssignmentMode(null);
      setDirectVest(null);
      setQrSerial('');
      setWorkers([]);
      setWorkerId('');
      setConfirmed(false);
      setLoading(true);
      setPage(1);
      setRefreshKey((prev) => prev + 1);
    } catch (err) {
      setAssignmentError(formatApiError(err, 'تعذر تخصيص السترة. تحقق من البيانات قبل إعادة المحاولة.'));
      setConfirmed(false);
    } finally {
      submittingRef.current = false;
      setSaving(false);
    }
  }

  const assignedVests = vests.filter(
    (vest) => Boolean(vest.assigned_worker)
  ).length;

  const unassignedVests = vests.length - assignedVests;
  const query = searchQuery.trim().toLowerCase();

  const filteredVests = vests.filter((vest) =>
    (statusFilter === 'all' || vest.status === statusFilter) &&
    [
      vest.serial_number,
      vest.assigned_worker?.name,
      vest.mac_address,
    ].some((value) =>
      String(value ?? '').toLowerCase().includes(query)
    )
  );

  const filteredGateways = gateways.filter((gateway) =>
    (statusFilter === 'all' || gateway.status === statusFilter) &&
    [
      gateway.gateway_uid,
      gateway.model_name,
      gateway.ip_address,
    ].some((value) =>
      String(value ?? '').toLowerCase().includes(query)
    )
  );

  const resultCount = activeTab === 'vests'
    ? filteredVests.length
    : filteredGateways.length;
  const totalPages = Math.max(1, Math.ceil(resultCount / DISPLAY_PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const startIndex = (currentPage - 1) * DISPLAY_PAGE_SIZE;
  const endIndex = Math.min(startIndex + DISPLAY_PAGE_SIZE, resultCount);
  const visibleVests = filteredVests.slice(startIndex, endIndex);
  const visibleGateways = filteredGateways.slice(startIndex, endIndex);

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">
            إدارة السترات الذكية والبوابات
          </h1>

          <p className="page-subtitle">
            متابعة وإدارة أجهزة المنشأة والعاملين
          </p>
        </div>

        <button
          type="button"
          className="btn btn-ghost"
          disabled={loading}
          onClick={() => {
            setPage(1);
            setRefreshKey((prev) => prev + 1);
          }}
        >
          <RefreshCw
            size={15}
            className={loading ? 'spin' : ''}
          />
          تحديث البيانات
        </button>
      </div>

      {notice && (
        <div className="alert-box alert-success" role="status" style={{ marginBottom: 16 }}>
          {notice}
        </div>
      )}

      {loading ? (
        <div className="empty-state">
          جاري تحميل بيانات الأجهزة...
        </div>
      ) : error ? (
        <div className="alert-box alert-error">
          {error}
        </div>
      ) : (
        <>
          <div className="kpi-grid">
            <KpiCard
              label="السترات المحملة"
              value={vests.length}
              icon={Radio}
              accentColor="var(--sotrah-orange)"
            />

            <KpiCard
              label="السترات المخصصة"
              value={assignedVests}
              icon={Users}
              accentColor="var(--sotrah-emerald)"
            />

            <KpiCard
              label="السترات غير المخصصة"
              value={unassignedVests}
              icon={Radio}
              accentColor="var(--sotrah-amber)"
            />

            <KpiCard
              label="البوابات المحملة"
              value={gateways.length}
              icon={Wifi}
              accentColor="var(--sotrah-cyan)"
            />
          </div>

          <div className="tabs">
            <button
              type="button"
              className={`tab ${activeTab === 'vests' ? 'active' : ''}`}
              onClick={() => {
                setActiveTab('vests');
                setStatusFilter('all');
                setSearchQuery('');
                setPage(1);
              }}
            >
              <Radio size={15} />
              السترات الذكية
            </button>

            <button
              type="button"
              className={`tab ${activeTab === 'gateways' ? 'active' : ''}`}
              onClick={() => {
                setActiveTab('gateways');
                setStatusFilter('all');
                setSearchQuery('');
                setPage(1);
              }}
            >
              <Wifi size={15} />
              بوابات الاتصال
            </button>
          </div>

          <div className="filters-bar">
            <input
              type="search"
              className="search-input"
              style={{ flex: 1 }}
              placeholder={
                activeTab === 'vests'
                  ? 'ابحث بالرقم التسلسلي أو اسم العامل...'
                  : 'ابحث بمعرف البوابة أو طراز الجهاز...'
              }
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setPage(1);
              }}
            />

            <select
              className="form-select"
              style={{ width: 180 }}
              aria-label="فلترة حسب الحالة"
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
            >
              <option value="all">جميع الحالات</option>
              <option value="IN_STOCK">في المخزون</option>

              {activeTab === 'vests' ? (
                <>
                  <option value="ASSIGNED">مخصصة لمنشأة</option>
                  <option value="ACTIVE">نشطة</option>
                  <option value="DECOMMISSIONED">خارجة من الخدمة</option>
                </>
              ) : (
                <>
                  <option value="ONLINE">متصلة</option>
                  <option value="OFFLINE">غير متصلة</option>
                </>
              )}

              <option value="MAINTENANCE">في الصيانة</option>
            </select>

            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => {
                setSearchQuery('');
                setPage(1);
              }}
              disabled={!searchQuery}
            >
              مسح البحث
            </button>

            {activeTab === 'vests' && (
              <button type="button" className="btn btn-primary btn-sm" onClick={openQrBinding}>
                <QrCode size={15} /> ربط QR
              </button>
            )}

            <span style={{ color: 'var(--text-secondary)', fontSize: 12 }}>
              عدد النتائج: {
                activeTab === 'vests'
                  ? filteredVests.length
                  : filteredGateways.length
              }
            </span>
          </div>

          <div className="table-wrap">
            {activeTab === 'vests' ? (
              filteredVests.length === 0 ? (
                <div className="empty-state">
                  لا توجد سترات مطابقة للبحث أو الفلاتر
                </div>
              ) : (
                <table>
                  <thead>
                    <tr>
                      <th>الرقم التسلسلي</th>
                      <th>العامل المخصص</th>
                      <th>حالة السترة</th>
                      <th>صحة البطارية</th>
                      <th>إصدار Firmware</th>
                      <th>آخر اتصال</th>
                      <th>الإجراءات</th>
                    </tr>
                  </thead>

                  <tbody>
                    {visibleVests.map((vest) => (
                      <tr key={vest.id}>
                        <td
                          className="mono"
                          style={{ color: 'var(--sotrah-orange)' }}
                        >
                          {vest.serial_number}
                        </td>

                        <td>
                          {vest.assigned_worker?.name || 'غير مخصصة'}
                        </td>

                        <td>
                          <span className={`badge ${
                            vest.status === 'ACTIVE'
                              ? 'badge-green'
                              : vest.status === 'MAINTENANCE'
                                ? 'badge-amber'
                                : vest.status === 'DECOMMISSIONED'
                                  ? 'badge-red'
                                  : 'badge-gray'
                          }`}>
                            {{
                              IN_STOCK: 'في المخزون',
                              ASSIGNED: 'مخصصة لمنشأة',
                              ACTIVE: 'نشطة',
                              MAINTENANCE: 'في الصيانة',
                              DECOMMISSIONED: 'خارجة من الخدمة',
                            }[vest.status] || vest.status}
                          </span>
                        </td>

                        <td className="mono">
                          {vest.battery_health_pct == null
                            ? '—'
                            : `${vest.battery_health_pct}%`}
                        </td>

                        <td className="mono">
                          {vest.firmware_version || '—'}
                        </td>

                        <td>
                          {vest.last_seen_at
                            ? new Date(vest.last_seen_at)
                                .toLocaleString('ar-EG')
                            : 'لم تتصل بعد'}
                        </td>
                        <td>
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            disabled={!canAssignVest(vest)}
                            title={!canAssignVest(vest) ? 'حالة السترة لا تسمح بالتخصيص من هذه اللوحة' : undefined}
                            onClick={() => openAssignment(vest)}
                          >
                            <Users size={14} />
                            {vest.assigned_worker ? 'تغيير العامل' : 'تخصيص عامل'}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )
            ) : filteredGateways.length === 0 ? (
              <div className="empty-state">
                لا توجد بوابات اتصال مطابقة للبحث أو الفلاتر
              </div>
            ) : (
              <table>
                <thead>
                  <tr>
                    <th>معرف البوابة</th>
                    <th>طراز الجهاز</th>
                    <th>الحالة</th>
                    <th>عنوان IP</th>
                    <th>إصدار Firmware</th>
                    <th>آخر نبضة اتصال</th>
                  </tr>
                </thead>

                <tbody>
                  {visibleGateways.map((gateway) => (
                    <tr key={gateway.id}>
                      <td
                        className="mono"
                        style={{ color: 'var(--sotrah-cyan)' }}
                      >
                        {gateway.gateway_uid}
                      </td>

                      <td>{gateway.model_name}</td>

                      <td>
                        <span className={`badge ${
                          gateway.status === 'ONLINE'
                            ? 'badge-green'
                            : gateway.status === 'OFFLINE'
                              ? 'badge-red'
                              : gateway.status === 'MAINTENANCE'
                                ? 'badge-amber'
                                : 'badge-gray'
                        }`}>
                          {{
                            IN_STOCK: 'في المخزون',
                            ONLINE: 'متصلة',
                            OFFLINE: 'غير متصلة',
                            MAINTENANCE: 'في الصيانة',
                          }[gateway.status] || gateway.status}
                        </span>
                      </td>

                      <td className="mono">
                        {gateway.ip_address || '—'}
                      </td>

                      <td className="mono">
                        {gateway.firmware_version || '—'}
                      </td>

                      <td>
                        {gateway.last_heartbeat_at
                          ? new Date(gateway.last_heartbeat_at)
                              .toLocaleString('ar-EG')
                          : 'لم تتصل بعد'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>

          {resultCount > 0 && (
            <div className="pagination" aria-label="تقسيم صفحات الأجهزة" style={{ flexWrap: 'wrap' }}>
              <span style={{ color: 'var(--text-secondary)', fontSize: 12 }}>
                عرض {startIndex + 1}–{endIndex} من {resultCount}
              </span>
              <button
                type="button"
                className="page-btn"
                disabled={currentPage === 1}
                onClick={() => setPage(currentPage - 1)}
              >
                السابق
              </button>
              <span className="mono" aria-live="polite" style={{ fontSize: 12 }}>
                {currentPage} / {totalPages}
              </span>
              <button
                type="button"
                className="page-btn"
                disabled={currentPage === totalPages}
                onClick={() => setPage(currentPage + 1)}
              >
                التالي
              </button>
            </div>
          )}
        </>
      )}

      {assignmentMode && (
        <div className="modal-overlay">
          <section className="modal-box" role="dialog" aria-modal="true" aria-labelledby="fleet-assignment-title"
            onKeyDown={(event) => { if (event.key === 'Escape') closeAssignment(); }}>
            <div className="modal-header">
              <h2 className="modal-title" id="fleet-assignment-title">
                {qrMode ? 'ربط سترة باستخدام QR' : 'تخصيص السترة لعامل'}
              </h2>
              <button type="button" className="btn btn-ghost btn-sm" onClick={closeAssignment} disabled={saving}>
                إغلاق
              </button>
            </div>
            <form onSubmit={submitAssignment}>
              {qrMode && (
                <div className="form-group">
                  <label className="form-label" htmlFor="fleet-qr-serial">الرقم التسلسلي من QR</label>
                  <input id="fleet-qr-serial" className="form-input mono" dir="ltr"
                    value={qrSerial} maxLength={64} required disabled={saving} autoFocus
                    placeholder="VEST-BE2-001" autoComplete="off"
                    onKeyDown={(event) => { if (event.key === 'Enter') event.preventDefault(); }}
                    onChange={(event) => {
                      setQrSerial(event.target.value);
                      setConfirmed(false);
                      setAssignmentError('');
                    }} />
                  <p style={{ color: 'var(--text-secondary)', fontSize: 12, marginTop: 8 }}>
                    أدخل الرقم التسلسلي الموجود في QR أو استخدم قارئ QR يعمل كلوحة مفاتيح.
                  </p>
                  {qrSerial.trim() && !assignmentVest && (
                    <div className="alert-box alert-warning" style={{ marginTop: 8 }}>
                      الرقم التسلسلي غير موجود في قائمة سترات المنشأة. تحقق من الرقم أو حدّث البيانات.
                    </div>
                  )}
                  {assignmentVest && !canAssignVest(assignmentVest) && (
                    <div className="alert-box alert-warning" style={{ marginTop: 8 }}>
                      حالة السترة لا تسمح بالتخصيص من هذه اللوحة.
                    </div>
                  )}
                </div>
              )}
              {assignmentVest && (
                <div className="card" style={{ marginBottom: 16 }}>
                  <p>السترة: <strong className="mono">{assignmentVest.serial_number}</strong></p>
                  <p style={{ marginTop: 8, color: 'var(--text-secondary)' }}>
                    العامل الحالي: {assignmentVest.assigned_worker?.name || 'غير مخصصة'}
                  </p>
                </div>
              )}
              {workersLoading ? (
                <p className="empty-state" role="status">جاري تحميل العمال...</p>
              ) : workersError ? (
                <div className="alert-box alert-error" role="alert">
                  {workersError}
                  <button type="button" className="btn btn-ghost btn-sm" style={{ marginTop: 8 }}
                    onClick={() => setWorkersRetry((prev) => prev + 1)}>إعادة المحاولة</button>
                </div>
              ) : workers.length === 0 ? (
                <p className="empty-state">لا توجد حسابات عمال نشطة ضمن القائمة المتاحة.</p>
              ) : (
                <div className="form-group">
                  <label className="form-label" htmlFor="fleet-worker">اختر العامل</label>
                  <select id="fleet-worker" className="form-select" value={workerId} required disabled={saving}
                    onChange={(event) => {
                      setWorkerId(event.target.value);
                      setConfirmed(false);
                      setAssignmentError('');
                    }}>
                    <option value="">اختر عاملًا...</option>
                    {workers.map((worker) => (
                      <option key={worker.id} value={worker.id}>
                        {worker.name}{worker.code ? ` — ${worker.code}` : ''}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              {alreadyAssigned && (
                <div className="alert-box alert-warning">هذا العامل مرتبط بهذه السترة بالفعل.</div>
              )}
              {assignmentVest && canAssignVest(assignmentVest) && selectedWorker && !alreadyAssigned && (
                <div className="alert-box alert-warning" style={{ marginTop: 12 }}>
                  التخصيص الجديد ينهي أي ارتباط نشط سابق للسترة أو للعامل المختار.
                  {assignmentVest.assigned_worker && (
                    <p>سيتم فك ارتباط العامل الحالي: {assignmentVest.assigned_worker.name}.</p>
                  )}
                  {previousVest && (
                    <p>سيتم فك ارتباط العامل المختار بالسترة: {previousVest.serial_number}.</p>
                  )}
                  <label style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 12 }}>
                    <input type="checkbox" checked={confirmed} disabled={saving}
                      onChange={(event) => setConfirmed(event.target.checked)} />
                    أفهم أثر التخصيص وأؤكد المتابعة.
                  </label>
                </div>
              )}
              {assignmentError && (
                <div className="alert-box alert-error" role="alert" style={{ marginTop: 12 }}>{assignmentError}</div>
              )}
              <div className="modal-actions">
                <button type="button" className="btn btn-ghost" onClick={closeAssignment} disabled={saving}>إلغاء</button>
                <button type="submit" className="btn btn-primary"
                  disabled={saving || workersLoading || Boolean(workersError) || !assignmentVest || !canAssignVest(assignmentVest) || !selectedWorker || alreadyAssigned || !confirmed}>
                  {saving ? 'جاري التنفيذ...' : qrMode ? 'تأكيد الربط' : 'تأكيد التخصيص'}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </div>
  );
}
