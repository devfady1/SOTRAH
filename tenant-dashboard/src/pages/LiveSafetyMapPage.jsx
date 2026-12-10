import React, { useState, useEffect, useRef, useCallback } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  Map as MapIcon,
  ShieldAlert,
  Radio,
  Search,
  RefreshCw,
  CheckCircle2,
  HeartPulse,
  Wind,
  Thermometer,
  Battery,
  Navigation,
} from 'lucide-react';
import { ResponsiveContainer, LineChart, Line, XAxis, YAxis, Tooltip } from 'recharts';
import { getSites } from '../api/orgApi';
import {
  getTenantVests,
  getSafetyAlerts,
  acknowledgeSafetyAlert,
  resolveSafetyAlert,
  getWorkerTelemetryHistory,
} from '../api/iotSafetyApi';
import { formatApiError } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { isSupervisorOrAbove } from '../utils/rbac';
import { createFreeBaseLayers, geoJsonPolygonToLatLngs } from '../components/maps/GeofenceDrawMap';
import { EGYPT_PRESET_PLACES, searchEgyptPlaces, getPolygonCenterLatLng } from '../utils/egyptLocations';
import StatusBadge from '../components/common/StatusBadge';
import KpiCard from '../components/common/KpiCard';
import { useToast } from '../components/common/Toast';

const STATUS_COLORS = {
  GREEN: '#10b981',
  YELLOW: '#f59e0b',
  RED: '#ef4444',
};

export default function LiveSafetyMapPage() {
  const { user, orgId } = useAuth();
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
  const [alerts, setAlerts] = useState([]);
  const [livePositions, setLivePositions] = useState({}); // { [workerId]: telemetryObj }
  const [wsConnected, setWsConnected] = useState(false);

  const [selectedWorker, setSelectedWorker] = useState(null);
  const [telemetryHistory, setTelemetryHistory] = useState([]);
  const [resolutionNotes, setResolutionNotes] = useState('');
  const [busyAlertId, setBusyAlertId] = useState(null);

  // Nominatim real city/place search
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [loading, setLoading] = useState(true);

  const loadSnapshot = useCallback(async () => {
    setLoading(true);
    try {
      const [sRes, vRes, aRes] = await Promise.all([
        getSites({ page_size: 100 }).catch(() => ({ items: [] })),
        getTenantVests({ page_size: 200 }).catch(() => ({ items: [] })),
        getSafetyAlerts({ status: 'OPEN', page_size: 50 }).catch(() => ({ items: [] })),
      ]);
      setSites(sRes.items || []);
      setVests(vRes.items || []);
      setAlerts(aRes.items || []);
    } catch (err) {
      showToast(formatApiError(err, 'تعذر تحميل بيانات الخريطة الحية'), 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadSnapshot();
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
      map.remove();
      mapRef.current = null;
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
            <strong>${site.name}</strong><br/>
            النوع: ${site.site_type_display || site.site_type}<br/>
            فترة السماح: ${site.grace_period_minutes} دقيقة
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

  // WebSocket Connection for Live Map & Alerts
  useEffect(() => {
    const token = localStorage.getItem('access_token');
    if (!orgId || !token) return;

    const wsBase = import.meta.env.VITE_WS_BASE_URL || 'ws://127.0.0.1:8000';
    let mapWs = null;
    let alertWs = null;
    let closedByUser = false;

    const connect = () => {
      try {
        mapWs = new WebSocket(`${wsBase}/ws/org/${orgId}/live-map/?token=${token}`);
        mapWs.onopen = () => setWsConnected(true);
        mapWs.onclose = () => {
          setWsConnected(false);
          if (!closedByUser) {
            setTimeout(connect, 5000);
          }
        };
        mapWs.onmessage = (evt) => {
          try {
            const msg = JSON.parse(evt.data);
            if (msg.event === 'live_map_update' && msg.data?.worker_id) {
              setLivePositions((prev) => ({
                ...prev,
                [msg.data.worker_id]: msg.data,
              }));
            }
          } catch {
            // ignore malformed ws frame
          }
        };

        alertWs = new WebSocket(`${wsBase}/ws/org/${orgId}/alerts/?token=${token}`);
        alertWs.onmessage = (evt) => {
          try {
            const msg = JSON.parse(evt.data);
            if (msg.event === 'safety_alert' && msg.data) {
              setAlerts((prev) => [msg.data, ...prev.filter((a) => a.id !== msg.data.id)]);
              showToast(`تنبيه سلامة جديد: ${msg.data.worker_name || msg.data.vest_serial} (${msg.data.alert_type})`, 'error');
            }
          } catch {
            // ignore
          }
        };
      } catch {
        setWsConnected(false);
      }
    };

    connect();
    return () => {
      closedByUser = true;
      if (mapWs) mapWs.close();
      if (alertWs) alertWs.close();
    };
  }, [orgId, showToast]);

  // Draw Live Worker Pins + Alert Pins
  useEffect(() => {
    const map = mapRef.current;
    const wLayer = workerLayerRef.current;
    const aLayer = alertLayerRef.current;
    if (!map || !wLayer || !aLayer) return;

    wLayer.clearLayers();
    aLayer.clearLayers();

    Object.values(livePositions).forEach((pos) => {
      const coords = pos.location?.coordinates;
      if (!Array.isArray(coords) || coords.length < 2) return;
      const latlng = [coords[1], coords[0]]; // GeoJSON [lng, lat] -> Leaflet [lat, lng]
      const color = STATUS_COLORS[pos.semantic_status] || '#38bdf8';

      const marker = L.circleMarker(latlng, {
        radius: 9,
        color: '#ffffff',
        weight: 2,
        fillColor: color,
        fillOpacity: 0.92,
      })
        .bindPopup(
          `<div style="direction:rtl;text-align:right">
            <strong>${pos.worker_name || pos.serial_number}</strong><br/>
            النبض: ${pos.heart_rate} BPM | الحرارة: ${pos.temp}°C<br/>
            البطارية: ${pos.battery}% | الحالة: ${pos.semantic_status}
          </div>`
        )
        .on('click', () => selectWorkerById(pos.worker_id, pos));

      wLayer.addLayer(marker);
    });

    alerts.forEach((al) => {
      const coords = al.location?.coordinates;
      if (!Array.isArray(coords) || coords.length < 2) return;
      const latlng = [coords[1], coords[0]];
      const pin = L.circleMarker(latlng, {
        radius: 12,
        color: '#ef4444',
        weight: 3,
        fillColor: '#ef4444',
        fillOpacity: 0.45,
      }).bindPopup(
        `<div style="direction:rtl;text-align:right">
          <strong>⚠️ ${al.alert_type_display || al.alert_type}</strong><br/>
          العامل: ${al.worker_name || '—'}<br/>
          الحالة: ${al.status_display || al.status}
        </div>`
      );
      aLayer.addLayer(pin);
    });
  }, [livePositions, alerts]);

  const selectWorkerById = async (workerId, telemetrySnapshot = null) => {
    if (!workerId) return;
    setSelectedWorker({
      worker_id: workerId,
      ...(telemetrySnapshot || livePositions[workerId] || {}),
    });
    try {
      const res = await getWorkerTelemetryHistory(workerId, { page_size: 20 });
      setTelemetryHistory((res.items || []).slice().reverse());
      const latest = res.items?.[0];
      if (latest && !telemetrySnapshot) {
        setSelectedWorker((prev) => ({
          ...prev,
          heart_rate: latest.heart_rate,
          respiration_rate: latest.respiration_rate,
          temp: latest.temp,
          battery: latest.battery,
          activity_state: latest.activity_state,
          location: latest.location,
        }));
        const coords = latest.location?.coordinates;
        if (Array.isArray(coords) && coords.length >= 2 && mapRef.current) {
          mapRef.current.flyTo([coords[1], coords[0]], 16, { duration: 0.8 });
        }
      }
    } catch {
      setTelemetryHistory([]);
    }
  };

  const focusSiteOnMap = (site) => {
    const map = mapRef.current;
    if (!map) return;
    const latlngs = geoJsonPolygonToLatLngs(site.geofence_polygon);
    if (latlngs.length >= 3) {
      map.fitBounds(L.polygon(latlngs).getBounds(), { padding: [45, 45], maxZoom: 17 });
      const center = getPolygonCenterLatLng(site.geofence_polygon);
      if (center) {
        if (searchPinRef.current) searchPinRef.current.remove();
        searchPinRef.current = L.marker(center).addTo(map).bindPopup(`<strong>${site.name}</strong>`).openPopup();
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
      .bindPopup(`<strong>${place.displayName || place.name}</strong>`)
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
    setBusyAlertId(alertId);
    try {
      await acknowledgeSafetyAlert(alertId);
      showToast('تم استلام البلاغ بنجاح');
      loadSnapshot();
    } catch (err) {
      showToast(formatApiError(err), 'error');
    } finally {
      setBusyAlertId(null);
    }
  };

  const handleResolve = async (alertId) => {
    setBusyAlertId(alertId);
    try {
      await resolveSafetyAlert(alertId, {
        resolution_notes: resolutionNotes || 'تمت المعالجة الميدانية',
        is_false_alarm: false,
      });
      showToast('تم إغلاق البلاغ وتسجيل زمن الاستجابة');
      setResolutionNotes('');
      loadSnapshot();
    } catch (err) {
      showToast(formatApiError(err), 'error');
    } finally {
      setBusyAlertId(null);
    }
  };

  return (
    <div>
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

      {/* Quick KPIs */}
      <div className="kpi-grid">
        <KpiCard label="المواقع المسجلة على الخريطة" value={sites.length} icon={MapIcon} accentColor="var(--sotrah-orange)" />
        <KpiCard label="السترات الذكية المربوطة" value={vests.filter((v) => v.assigned_worker).length} sub={`إجمالي السترات: ${vests.length}`} icon={Radio} accentColor="var(--sotrah-cyan)" />
        <KpiCard label="عملاء يبثون موقعهم الآن" value={Object.keys(livePositions).length} icon={Navigation} accentColor="var(--sotrah-emerald)" />
        <KpiCard label="تنبيهات طوارئ مفتوحة" value={alerts.length} icon={ShieldAlert} accentColor={alerts.length > 0 ? 'var(--sotrah-red)' : 'var(--sotrah-emerald)'} />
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
      <div style={{ display: 'grid', gridTemplateColumns: '1.7fr 1fr', gap: 18 }}>
        <div className="card" style={{ padding: 12 }}>
          <div ref={mapContainerRef} style={{ width: '100%', height: 520 }} />
          <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 8 }}>
            خرائط مجانية حقيقية: OpenStreetMap Streets · Esri World Imagery Satellite · CartoDB Dark (التبديل من الزر أعلى يسار الخريطة)
          </div>
        </div>

        {/* Right Side: Live Alerts + Vests + Worker Telemetry Drawer */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {/* Selected Worker Vitals Drawer */}
          {selectedWorker && (
            <div className="card" style={{ borderColor: 'rgba(56, 189, 248, 0.35)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                <h3 style={{ fontSize: 15, fontWeight: 700 }}>
                  {selectedWorker.worker_name || 'بيانات العامل الحيوية'}
                </h3>
                <button className="btn btn-ghost btn-sm" onClick={() => setSelectedWorker(null)}>
                  إغلاق
                </button>
              </div>
              <div className="grid-2" style={{ gap: 10, marginBottom: 12 }}>
                <div className="badge badge-red"><HeartPulse size={13} /> النبض: {selectedWorker.heart_rate ?? '—'} BPM</div>
                <div className="badge badge-cyan"><Wind size={13} /> التنفس: {selectedWorker.respiration_rate ?? '—'}/د</div>
                <div className="badge badge-amber"><Thermometer size={13} /> الحرارة: {selectedWorker.temp ?? '—'}°C</div>
                <div className="badge badge-green"><Battery size={13} /> البطارية: {selectedWorker.battery ?? '—'}%</div>
              </div>
              {telemetryHistory.length > 0 && (
                <div style={{ height: 140 }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={telemetryHistory}>
                      <XAxis dataKey="timestamp" hide />
                      <YAxis stroke="#858a96" fontSize={10} domain={['auto', 'auto']} />
                      <Tooltip contentStyle={{ background: '#101218', border: '1px solid rgba(255,255,255,0.12)' }} />
                      <Line type="monotone" dataKey="heart_rate" stroke="#ff5d1a" strokeWidth={2} dot={false} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>
          )}

          {/* Open Alerts Panel */}
          <div className="card">
            <h3 style={{ fontSize: 15, fontWeight: 700, marginBottom: 12, display: 'flex', alignItems: 'center', gap: 8 }}>
              <ShieldAlert size={16} color="var(--sotrah-red)" />
              <span>التنبيهات المفتوحة ({alerts.length})</span>
            </h3>
            {alerts.length === 0 ? (
              <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>لا توجد تنبيهات طوارئ مفتوحة الآن.</div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {alerts.map((al) => (
                  <div
                    key={al.id}
                    style={{
                      padding: 12,
                      background: 'var(--bg-elevated)',
                      border: '1px solid rgba(239, 68, 68, 0.35)',
                      borderRadius: 8,
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
                      <strong style={{ fontSize: 13 }}>{al.worker_name || al.vest_serial}</strong>
                      <StatusBadge status={al.severity} />
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginBottom: 8 }}>
                      {al.alert_type_display || al.alert_type}
                    </div>
                    {canHandleAlerts && (
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        {al.status === 'OPEN' && (
                          <button
                            className="btn btn-ghost btn-sm"
                            disabled={busyAlertId === al.id}
                            onClick={() => handleAck(al.id)}
                          >
                            استلام
                          </button>
                        )}
                        <button
                          className="btn btn-success btn-sm"
                          disabled={busyAlertId === al.id}
                          onClick={() => handleResolve(al.id)}
                        >
                          <CheckCircle2 size={12} /> إغلاق البلاغ
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Assigned Vests Quick List */}
          <div className="card">
            <h3 style={{ fontSize: 15, fontWeight: 700, marginBottom: 12 }}>
              السترات المخصصة للعمال ({vests.length})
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
                    onClick={() => v.assigned_worker?.id && selectWorkerById(v.assigned_worker.id)}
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
    </div>
  );
}
