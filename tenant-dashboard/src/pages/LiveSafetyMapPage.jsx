import React, { useState, useEffect, useRef, useCallback } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  Map as MapIcon,
  ShieldAlert,
  Radio,
  Search,
  RefreshCw,
  Navigation,
} from 'lucide-react';
import { getSites } from '../api/orgApi';
import {
  getTenantVests,
  acknowledgeSafetyAlert,
  resolveSafetyAlert,
} from '../api/iotSafetyApi';
import { formatApiError } from '../api/client';
import { useRealtimeAlerts } from '../context/RealtimeAlertsContext';
import { useAuth } from '../context/AuthContext';
import { isSupervisorOrAbove } from '../utils/rbac';
import { createFreeBaseLayers, geoJsonPolygonToLatLngs } from '../components/maps/GeofenceDrawMap';
import { EGYPT_PRESET_PLACES, searchEgyptPlaces, getPolygonCenterLatLng } from '../utils/egyptLocations';
import StatusBadge from '../components/common/StatusBadge';
import KpiCard from '../components/common/KpiCard';
import { useToast } from '../components/common/Toast';
import WorkerLiveDrawer, { SafetyAlertCard, pointToLatLng, isFresh, workerAlertState } from '../components/maps/WorkerLiveDrawer';

const escapeHtml = (value) => String(value ?? '—').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
async function allPages(fetchPage) {
  const rows = new Map();
  for (let page = 1; page <= 200; page++) {
    const {items, count} = await fetchPage({page});
    if (!Array.isArray(items) || !Number.isFinite(count)) throw new Error('Invalid page');
    const before = rows.size;
    for (const item of items) if (item?.id) rows.set(item.id,item);
    if (rows.size >= count) return [...rows.values()];
    if (rows.size === before) throw new Error('Incomplete pagination');
  }
  throw new Error('Pagination limit');
}

const STATUS_COLORS = {
  GREEN: '#10b981',
  YELLOW: '#f59e0b',
  RED: '#ef4444',
};

export default function LiveSafetyMapPage() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const canHandleAlerts = isSupervisorOrAbove(user?.role);

  const mapContainerRef = useRef(null);
  const mapRef = useRef(null);
  const siteLayerRef = useRef(null);
  const workerLayerRef = useRef(null);
  const alertLayerRef = useRef(null);
  const searchPinRef = useRef(null);

  const [sites, setSites] = useState([]);
  const [vests, setVests] = useState([]);
  const {alerts, livePositions, mapStatus, alertStatus, alertReady, alertError, refreshAlerts, applyAlert} = useRealtimeAlerts();
  const wsConnected = mapStatus === 'connected';
  const alertUncertain = !alertReady || Boolean(alertError) || alertStatus !== 'connected';

  const [selectedWorker, setSelectedWorker] = useState(null);
  const [now, setNow] = useState(Date.now);
  const [resolveTarget, setResolveTarget] = useState(null);
  const [resolutionNotes, setResolutionNotes] = useState('');
  const [falseAlarm, setFalseAlarm] = useState(false);
  const [busyAlertId, setBusyAlertId] = useState(null);
  const actionLock = useRef(false);
  const [lastResolved, setLastResolved] = useState(null);
  const markerRefs = useRef(new Map());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 5000); return () => clearInterval(t); }, []);
  const selectWorkerById = useCallback((workerId, snapshot = null) => {
    if (typeof workerId !== 'string' || !workerId) return;
    setSelectedWorker({ worker_id: workerId, worker_name: snapshot?.worker_name });
  }, []);
  const focusWorkerLocation = useCallback(latlng => {
    if (latlng && mapRef.current) mapRef.current.flyTo(latlng, 16, {duration:0.8});
  }, []);

  // Nominatim real city/place search
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [loading, setLoading] = useState(true);
  const [snapshotError, setSnapshotError] = useState('');
  const snapshotRequest = useRef(0);

  const loadSnapshot = useCallback(async () => {
    const request = ++snapshotRequest.current;
    setLoading(true);
    try {
      const [siteRows, vestRows] = await Promise.all([allPages(getSites), allPages(getTenantVests)]);
      if (request !== snapshotRequest.current) return;
      setSites(siteRows); setVests(vestRows); setSnapshotError('');
      refreshAlerts();
    } catch (err) {
      if (request !== snapshotRequest.current) return;
      const message = formatApiError(err, 'تعذر تحميل بيانات الخريطة الحية');
      setSnapshotError(message); showToast(message, 'error');
    } finally {
      if (request === snapshotRequest.current) setLoading(false);
    }
  }, [showToast, refreshAlerts]);

  useEffect(() => {
    loadSnapshot();
    return () => { ++snapshotRequest.current; };
  }, [loadSnapshot]);

  // Initialize Real Free Map (OpenStreetMap + Esri Satellite + Dark)
  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;

    const map = L.map(mapContainerRef.current, {
      center: [27.185, 31.185],
      zoom: 12,
      zoomControl: true,
    });

    const { osmStreets, layersMap } = createFreeBaseLayers();
    osmStreets.addTo(map);
    L.control.layers(layersMap, null, { position: 'topleft' }).addTo(map);

    siteLayerRef.current = new L.FeatureGroup().addTo(map);
    workerLayerRef.current = new L.FeatureGroup().addTo(map);
    alertLayerRef.current = new L.FeatureGroup().addTo(map);

    mapRef.current = map;

    const timer = setTimeout(() => map.invalidateSize(), 200);
    return () => {
      clearTimeout(timer);
      markerRefs.current.clear();
      map.remove();
      mapRef.current = null;
      searchPinRef.current = null;
    };
  }, []);

  // Draw Sites Geofences on Map (focus tightly on first site rather than fitting distant cities across Egypt)
  useEffect(() => {
    const map = mapRef.current;
    const layer = siteLayerRef.current;
    if (!map || !layer) return;

    layer.clearLayers();
    let firstSitePoly = null;

    sites.forEach((site) => {
      const latlngs = geoJsonPolygonToLatLngs(site.geofence_polygon);
      if (latlngs.length >= 3) {
        const poly = L.polygon(latlngs, {
          color: '#ff5d1a',
          fillColor: '#ff5d1a',
          fillOpacity: 0.2,
          weight: 2.5,
        }).bindPopup(
          `<div style="direction:rtl;text-align:right;font-family:IBM Plex Sans Arabic">
            <strong>${escapeHtml(site.name)}</strong><br/>
            النوع: ${escapeHtml(site.site_type_display || site.site_type)}<br/>
            فترة السماح: ${escapeHtml(site.grace_period_minutes)} دقيقة
          </div>`
        );
        layer.addLayer(poly);
        if (!firstSitePoly) firstSitePoly = poly;
      }
    });

    if (firstSitePoly && Object.keys(livePositions).length === 0) {
      try {
        map.fitBounds(firstSitePoly.getBounds(), { padding: [45, 45], maxZoom: 16 });
      } catch {
        // Ignore fitBounds failure
      }
    }
  }, [sites]);

  // Keep worker markers in place so incoming readings do not close the popup.
  useEffect(() => {
    const layer = workerLayerRef.current;
    if (!mapRef.current || !layer) return;
    const retained = new Set();
    Object.values(livePositions).forEach(pos => {
      const latlng = pointToLatLng(pos.location);
      if (!latlng || !pos.worker_id) return;
      retained.add(pos.worker_id);
      const fresh = wsConnected && isFresh(pos.timestamp, now);
      const {critical, warning, markerState} = workerAlertState(alerts,pos.worker_id,pos.semantic_status,fresh);
      const displayState = alertUncertain && markerState === 'GREEN' ? 'UNKNOWN' : markerState;
      const color = STATUS_COLORS[displayState] || (displayState === 'STALE' ? '#858a96' : '#38bdf8');
      const alertLabel = critical ? 'تنبيه حرج نشط' : warning ? 'تنبيه نشط' : alertUncertain ? 'حالة التنبيهات غير مؤكدة' : 'لا توجد تنبيهات نشطة مسجلة';
      const lastState = pos.semantic_status === 'RED' ? 'طوارئ' : pos.semantic_status === 'YELLOW' ? 'تحذير' : pos.semantic_status === 'GREEN' ? 'طبيعية' : pos.semantic_status;
      const popup = `<div style="direction:rtl;text-align:right"><strong>${escapeHtml(pos.worker_name || pos.serial_number)}</strong><br/>${fresh?'موقع حديث':'آخر موقع معروف'}<br/>${alertLabel}<br/>آخر قياسات: النبض ${escapeHtml(pos.heart_rate)} BPM | الحرارة ${escapeHtml(pos.temp)}°C<br/>البطارية: ${escapeHtml(pos.battery)}% | آخر حالة مُبلغة: ${escapeHtml(lastState)}</div>`;
      let marker = markerRefs.current.get(pos.worker_id);
      if (!marker) {
        marker = L.circleMarker(latlng, {radius:9,color:'#ffffff',weight:2,fillColor:color,fillOpacity:.92}).bindPopup(popup).on('click',()=>selectWorkerById(pos.worker_id,pos));
        layer.addLayer(marker);
        markerRefs.current.set(pos.worker_id, marker);
      } else {
        marker.setLatLng(latlng).setStyle({fillColor:color}).setPopupContent(popup);
      }
      marker.getElement()?.classList.toggle('fe3-critical-pin', critical);
    });
    for (const [id,marker] of markerRefs.current) if (!retained.has(id)) {layer.removeLayer(marker);markerRefs.current.delete(id);}
  }, [livePositions, alerts, now, wsConnected, alertUncertain, selectWorkerById]);

  useEffect(() => {
    const layer = alertLayerRef.current;
    if (!mapRef.current || !layer) return;
    layer.clearLayers();
    alerts.forEach(al => {
      const latlng = pointToLatLng(al.location);
      if (!latlng) return;
      const color = al.severity === 'CRITICAL' ? '#ef4444' : '#f59e0b';
      const pin = L.circleMarker(latlng, {radius:12,color,weight:3,fillColor:color,fillOpacity:.45,className:al.severity==='CRITICAL'?'fe3-critical-pin':''})
        .bindPopup(`<div style="direction:rtl;text-align:right"><strong>${escapeHtml(al.alert_type_display || al.alert_type)}</strong><br/>العامل: ${escapeHtml(al.worker_name)}<br/>الحالة: ${escapeHtml(al.status_display || al.status)}</div>`)
        .on('click',()=>selectWorkerById(al.worker_id || al.worker,al));
      layer.addLayer(pin);
    });
  }, [alerts, selectWorkerById]);

  const focusSiteOnMap = (site) => {
    const map = mapRef.current;
    if (!map) return;
    const latlngs = geoJsonPolygonToLatLngs(site.geofence_polygon);
    if (latlngs.length >= 3) {
      map.fitBounds(L.polygon(latlngs).getBounds(), { padding: [45, 45], maxZoom: 17 });
      const center = getPolygonCenterLatLng(site.geofence_polygon);
      if (center) {
        if (searchPinRef.current) searchPinRef.current.remove();
        searchPinRef.current = L.marker(center).addTo(map).bindPopup(`<strong>${escapeHtml(site.name)}</strong>`).openPopup();
      }
    }
  };

  const flyToPlace = (place) => {
    const map = mapRef.current;
    if (!map) return;
    const targetZoom = place.zoom >= 15 ? place.zoom : 15;
    map.flyTo([place.lat, place.lng], targetZoom, { duration: 0.7 });
    if (searchPinRef.current) searchPinRef.current.remove();
    searchPinRef.current = L.marker([place.lat, place.lng])
      .addTo(map)
      .bindPopup(`<strong>${escapeHtml(place.displayName || place.name)}</strong>`)
      .openPopup();
    setSearchResults([]);
  };

  const handleSearchPlace = async () => {
    if (!searchQuery.trim()) return;
    const list = await searchEgyptPlaces(searchQuery);
    setSearchResults(list);
    if (list.length === 1) {
      flyToPlace(list[0]);
    }
  };

  const handleAck = async (alertId) => {
    if (!canHandleAlerts || actionLock.current || !alerts.some(a=>a.id===alertId && a.status==='OPEN')) return;
    actionLock.current = true; setBusyAlertId(alertId);
    try {
      const result = await acknowledgeSafetyAlert(alertId);
      if (result?.alert) applyAlert(result.alert);
      showToast('تم استلام البلاغ بنجاح');
    } catch (err) { showToast(formatApiError(err), 'error'); }
    finally { refreshAlerts(); actionLock.current=false; setBusyAlertId(null); }
  };
  const openResolve = (alert) => {
    if (!canHandleAlerts || actionLock.current) return;
    setResolveTarget(alert); setResolutionNotes(''); setFalseAlarm(false);
  };
  const handleResolve = async () => {
    const id = resolveTarget?.id;
    if (!canHandleAlerts || !id || actionLock.current || !resolutionNotes.trim() || !alerts.some(a=>a.id===id && ['OPEN','ACKNOWLEDGED'].includes(a.status))) return;
    actionLock.current=true;setBusyAlertId(id);
    try {
      const result=await resolveSafetyAlert(id,{resolution_notes:resolutionNotes.trim(),is_false_alarm:falseAlarm});
      if (result?.alert) {applyAlert(result.alert);setLastResolved(result.alert);}
      showToast('تم إغلاق البلاغ بنجاح');setResolveTarget(null);
    } catch(err) {showToast(formatApiError(err),'error');}
    finally {refreshAlerts();actionLock.current=false;setBusyAlertId(null);}
  };

  return (
    <div>
      <style>{`@keyframes fe3-pin-pulse {0%,100%{stroke-opacity:1;stroke-width:2}50%{stroke-opacity:.35;stroke-width:6}} .fe3-critical-pin{animation:fe3-pin-pulse 1.2s ease-in-out infinite} @media(prefers-reduced-motion:reduce){.fe3-critical-pin{animation:none}} @media(max-width:1200px){.fe3-map-grid{grid-template-columns:1fr!important}}`}</style>
      {/* Header */}
      <div className="page-header">
        <div>
          <h1 className="page-title">الخريطة الحية والسلامة المهنية (Real Maps)</h1>
          <p className="page-subtitle">
            خريطة OpenStreetMap وEsri Satellite الحقيقية لمواقع العمل وحدود الـ Geofence وتتبع السترات الحية
          </p>
        </div>

        <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
          <span className={`badge ${wsConnected ? 'badge-green' : 'badge-amber'}`}>
            {wsConnected ? 'WebSocket متصل لحظياً' : 'بانتظار بث السترات (REST + WS)'}
          </span>
          <button className="btn btn-ghost btn-sm" onClick={loadSnapshot} disabled={loading}>
            <RefreshCw size={14} className={loading ? 'spin' : ''} /> تحديث
          </button>
        </div>
      </div>

      {snapshotError && <div className="alert-box alert-warning">تعذر تحديث المواقع أو السترات، وقد تكون البيانات قديمة. {snapshotError}</div>}
      {/* Quick KPIs */}
      <div className="kpi-grid">
        <KpiCard label="المواقع المسجلة على الخريطة" value={sites.length} icon={MapIcon} accentColor="var(--sotrah-orange)" />
        <KpiCard label="السترات الذكية المربوطة" value={vests.filter((v) => v.assigned_worker).length} sub={`إجمالي السترات: ${vests.length}`} icon={Radio} accentColor="var(--sotrah-cyan)" />
        <KpiCard label="عمال استُقبلت مواقعهم في الجلسة" value={Object.keys(livePositions).length} icon={Navigation} accentColor="var(--sotrah-emerald)" />
        <KpiCard label="تنبيهات سلامة نشطة" value={alertUncertain ? (alertReady ? alerts.length : alerts.length ? `≥ ${alerts.length}` : '—') : alerts.length} sub={alertUncertain ? 'آخر بيانات متاحة — حالة التنبيهات غير مؤكدة' : undefined} icon={ShieldAlert} accentColor={alerts.length > 0 ? 'var(--sotrah-red)' : alertUncertain ? 'var(--sotrah-amber)' : 'var(--sotrah-emerald)'} />
      </div>

      {/* Search + Egypt Cities + Quick Jump to Site */}
      <div className="filters-bar" style={{ justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', gap: 8, flex: 1, minWidth: 280, flexWrap: 'wrap' }}>
          <select
            className="form-select"
            style={{ width: 215, fontSize: 12.5 }}
            defaultValue=""
            onChange={(e) => {
              const idx = e.target.value;
              if (idx === '') return;
              const p = EGYPT_PRESET_PLACES[Number(idx)];
              if (p) flyToPlace({ displayName: p.name, lat: p.lat, lng: p.lng, zoom: p.zoom || 15 });
            }}
          >
            <option value="">مدن ومناطق مصر...</option>
            {EGYPT_PRESET_PLACES.map((p, idx) => (
              <option key={p.name} value={idx}>
                {p.name}
              </option>
            ))}
          </select>

          <input
            className="search-input"
            style={{ flex: 1, minWidth: 200 }}
            placeholder="ابحث عن أي مدينة أو عنوان في مصر (مثال: العاشر من رمضان، مدينة نصر)..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && handleSearchPlace()}
          />
          <button type="button" className="btn btn-primary btn-sm" onClick={handleSearchPlace}>
            <Search size={14} /> انتقال للموقع
          </button>
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {sites.map((s) => (
            <button key={s.id} type="button" className="btn btn-ghost btn-sm" onClick={() => focusSiteOnMap(s)}>
              <MapIcon size={13} color="var(--sotrah-orange)" /> {s.name}
            </button>
          ))}
        </div>
      </div>

      {searchResults.length > 0 && (
        <div className="card mb-4" style={{ padding: 10 }}>
          {searchResults.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => flyToPlace(item)}
              style={{
                width: '100%',
                textAlign: 'right',
                padding: '6px 10px',
                background: 'none',
                border: 'none',
                color: 'var(--text-primary)',
                fontSize: 12.5,
                display: 'flex',
                gap: 8,
                alignItems: 'center',
              }}
            >
              <Navigation size={12} color="var(--sotrah-orange)" />
              <span>{item.displayName}</span>
            </button>
          ))}
        </div>
      )}

      {/* Map + Side Panel */}
      <div className="fe3-map-grid" style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1.7fr) minmax(0,1fr)', alignItems: 'start', gap: 18 }}>
        <div className="card" style={{ padding: 12, minWidth: 0, alignSelf: 'start' }}>
          <div ref={mapContainerRef} style={{ width: '100%', height: 520 }} />
          <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 8 }}>
            خرائط مجانية حقيقية: OpenStreetMap Streets · Esri World Imagery Satellite · CartoDB Dark (التبديل من الزر أعلى يسار الخريطة)
          </div>
          <div style={{display:'flex',flexWrap:'wrap',gap:8,marginTop:8,fontSize:11.5}} aria-label="دليل ألوان الخريطة">
            <span className="badge badge-red">أحمر: تنبيه حرج نشط</span>
            <span className="badge badge-amber">أصفر: تنبيه أو آخر حالة مقلقة حديثة</span>
            <span className="badge badge-green">أخضر: آخر حالة طبيعية حديثة</span>
            <span className="badge badge-gray">رمادي: موقع قديم أو غير متصل</span>
            <span className="badge badge-cyan">سماوي: الحالة غير مؤكدة</span>
          </div>
        </div>

        {/* Right Side: Live Alerts + Vests + Worker Telemetry Drawer */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16, minWidth: 0 }}>
          {selectedWorker && <WorkerLiveDrawer key={selectedWorker.worker_id} workerId={selectedWorker.worker_id}
            workerName={selectedWorker.worker_name || vests.find(v=>v.assigned_worker?.id===selectedWorker.worker_id)?.assigned_worker?.name}
            live={livePositions[selectedWorker.worker_id]} alerts={alerts} alertReady={!alertUncertain} alertError={alertError} mapConnected={wsConnected} now={now}
            onClose={()=>setSelectedWorker(null)} onFocus={focusWorkerLocation} canHandle={canHandleAlerts} busy={Boolean(busyAlertId)} onAck={handleAck} onResolve={openResolve}/>}

          {/* Open Alerts Panel */}
          <div className="card">
            <h3 style={{ fontSize: 15, fontWeight: 700, marginBottom: 12, display: 'flex', alignItems: 'center', gap: 8 }}>
              <ShieldAlert size={16} color="var(--sotrah-red)" />
              <span>التنبيهات النشطة ({alertUncertain ? 'غير مؤكدة' : alerts.length})</span>
            </h3>
            {lastResolved && <div className="alert-box alert-success" style={{marginBottom:10}}>آخر بلاغ مغلق: {lastResolved.alert_type_display || lastResolved.alert_type} — {lastResolved.response_time_sec != null ? `زمن الاستجابة ${lastResolved.response_time_sec} ثانية` : 'زمن الاستجابة غير متاح'} <button type="button" className="btn btn-ghost btn-sm" onClick={()=>setLastResolved(null)}>إخفاء</button></div>}
            {alertError && <div className="alert-box alert-warning">{alertError}</div>}
            {alertUncertain && alerts.length === 0 ? <div>لا يمكن تأكيد حالة التنبيهات الحالية؛ تحقق من المزامنة.</div> : alerts.length === 0 ? (
              <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>لا توجد تنبيهات سلامة نشطة الآن.</div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {alerts.map(al=><SafetyAlertCard key={al.id} alert={al} canHandle={canHandleAlerts} busy={Boolean(busyAlertId)} onAck={handleAck} onResolve={openResolve} onSelectWorker={selectWorkerById}/>)}
              </div>
            )}
          </div>

          {/* Assigned Vests Quick List */}
          <div className="card">
            <h3 style={{ fontSize: 15, fontWeight: 700, marginBottom: 12 }}>
              السترات المسجلة ({vests.length})
            </h3>
            {vests.length === 0 ? (
              <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>لا توجد سترات مسجلة للمنشأة.</div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 220, overflowY: 'auto' }}>
                {vests.map((v) => (
                  <button
                    key={v.id}
                    type="button"
                    className="btn btn-ghost btn-sm"
                    style={{ justifyContent: 'space-between' }}
                    disabled={!v.assigned_worker?.id}
                    onClick={() => { selectWorkerById(v.assigned_worker.id,{worker_name:v.assigned_worker.name}); focusWorkerLocation(pointToLatLng(livePositions[v.assigned_worker.id]?.location)); }}
                  >
                    <span>
                      <strong className="mono" style={{ color: 'var(--sotrah-orange)' }}>{v.serial_number}</strong>
                      {' — '}
                      {v.assigned_worker?.name || 'غير مخصصة لعامل'}
                    </span>
                    <StatusBadge status={v.status} />
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
      {resolveTarget && canHandleAlerts && <div className="modal-overlay" style={{zIndex:2000}}>
        <div className="modal-box" role="dialog" aria-modal="true" aria-labelledby="fe3-resolve-title">
          <div className="modal-header"><h3 id="fe3-resolve-title" className="modal-title">إغلاق تنبيه السلامة</h3></div>
          <p style={{marginBottom:12}}>{resolveTarget.worker_name || resolveTarget.vest_serial || 'تنبيه'} — {resolveTarget.alert_type_display || resolveTarget.alert_type}</p>
          <label className="form-label" htmlFor="fe3-notes">ملاحظات المعالجة (مطلوبة)</label>
          <textarea id="fe3-notes" className="form-textarea" rows={3} value={resolutionNotes} disabled={Boolean(busyAlertId)} onChange={e=>setResolutionNotes(e.target.value)} />
          <label style={{display:'flex',gap:8,marginTop:10,alignItems:'center'}}><input type="checkbox" checked={falseAlarm} disabled={Boolean(busyAlertId)} onChange={e=>setFalseAlarm(e.target.checked)}/> بلاغ غير حقيقي (False alarm)</label>
          {!alerts.some(a=>a.id===resolveTarget.id) && <div className="alert-box alert-warning">البلاغ غير موجود في القائمة النشطة الحالية. تحقق من الحالة.</div>}
          <div className="modal-actions"><button type="button" className="btn btn-ghost" disabled={Boolean(busyAlertId)} onClick={()=>setResolveTarget(null)}>إلغاء</button><button type="button" className="btn btn-success" disabled={Boolean(busyAlertId)||!resolutionNotes.trim()||!alerts.some(a=>a.id===resolveTarget.id)} onClick={handleResolve}>تأكيد الإغلاق</button></div>
        </div>
      </div>}
    </div>
  );
}
