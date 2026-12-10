import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import 'leaflet-draw';
import 'leaflet-draw/dist/leaflet.draw.css';
import { Search, Navigation, Crosshair, Trash2 } from 'lucide-react';
import {
  EGYPT_PRESET_PLACES,
  searchEgyptPlaces,
  createLocalizedPolygon,
  getPolygonCenterLatLng,
} from '../../utils/egyptLocations';

// Fix default marker icons under Vite bundling
delete L.Icon.Default.prototype._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png',
  iconUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png',
  shadowUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png',
});

/**
 * إنشاء طبقات الخرائط المجانية (OpenStreetMap + Esri Satellite + CartoDB Dark)
 */
export function createFreeBaseLayers() {
  const osmStreets = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    attribution: '&copy; OpenStreetMap contributors',
    maxZoom: 19,
  });

  const esriSatellite = L.tileLayer(
    'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    {
      attribution: 'Tiles &copy; Esri',
      maxZoom: 19,
    }
  );

  const darkObsidian = L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png', {
    attribution: '&copy; OpenStreetMap &copy; CARTO',
    maxZoom: 19,
  });

  return {
    osmStreets,
    esriSatellite,
    darkObsidian,
    layersMap: {
      'خريطة الشوارع (OpenStreetMap)': osmStreets,
      'قمر صناعي حقيقي (Satellite)': esriSatellite,
      'الوضع الداكن (Dark)': darkObsidian,
    },
  };
}

/**
 * يحول GeoJSON Polygon { coordinates: [[[lng, lat], ...]] } إلى مصفوفة Leaflet [[lat, lng], ...]
 */
export function geoJsonPolygonToLatLngs(geojson) {
  if (!geojson || geojson.type !== 'Polygon' || !Array.isArray(geojson.coordinates?.[0])) {
    return [];
  }
  return geojson.coordinates[0].map(([lng, lat]) => [lat, lng]);
}

/**
 * يحول طبقة Leaflet Polygon إلى GeoJSON Polygon مغلق بصيغة الباك إند [lng, lat]
 */
export function leafletLayerToGeoJson(layer) {
  const latlngs = layer.getLatLngs()[0] || [];
  const ring = latlngs.map((pt) => [Number(pt.lng.toFixed(6)), Number(pt.lat.toFixed(6))]);
  if (ring.length > 0) {
    const first = ring[0];
    const last = ring[ring.length - 1];
    if (first[0] !== last[0] || first[1] !== last[1]) {
      ring.push([...first]);
    }
  }
  return {
    type: 'Polygon',
    coordinates: [ring],
  };
}

const ZONE_RADII = [
  { meters: 60, label: '60م (مبنى / ورشة)' },
  { meters: 120, label: '120م (مصنع صغير)' },
  { meters: 250, label: '250م (موقع متوسط)' },
  { meters: 500, label: '500م (مجمع / حقل)' },
];

export default function GeofenceDrawMap({
  value,
  onChange,
  externalTarget = null, // { lat, lng, zoom, placeZone }
  readOnly = false,
  height = 360,
  center = [30.0444, 31.2357], // القاهرة افتراضياً بدلاً من إجبار مدينة محددة
  zoom = 13,
}) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const drawnItemsRef = useRef(null);
  const pinRef = useRef(null);
  const onChangeRef = useRef(onChange);
  const clickToPinRef = useRef(true);
  const radiusRef = useRef(120);
  const lastSerializedRef = useRef('');

  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchResults, setSearchResults] = useState([]);
  const [zoneRadius, setZoneRadius] = useState(120);
  const [clickToPin, setClickToPin] = useState(true);
  const [pinnedCoords, setPinnedCoords] = useState(() => getPolygonCenterLatLng(value));

  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  useEffect(() => {
    clickToPinRef.current = clickToPin;
  }, [clickToPin]);

  useEffect(() => {
    radiusRef.current = zoneRadius;
  }, [zoneRadius]);

  const placePinAndTightZone = (lat, lng, radiusMeters = radiusRef.current, flyZoom = 16) => {
    const map = mapRef.current;
    setPinnedCoords([lat, lng]);
    const poly = createLocalizedPolygon(lat, lng, radiusMeters);
    if (onChangeRef.current) onChangeRef.current(poly);
    if (map) {
      if (pinRef.current) pinRef.current.remove();
      pinRef.current = L.marker([lat, lng]).addTo(map);
      map.flyTo([lat, lng], flyZoom, { duration: 0.65 });
    }
  };

  // Initialize Real Leaflet Map (OSM Streets default + Satellite + Dark) & Draw Controls
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const initialCenter = getPolygonCenterLatLng(value) || center;
    const map = L.map(containerRef.current, {
      center: initialCenter,
      zoom,
      zoomControl: true,
    });

    const { osmStreets, layersMap } = createFreeBaseLayers();
    osmStreets.addTo(map);
    L.control.layers(layersMap, null, { position: 'topleft' }).addTo(map);

    const drawnItems = new L.FeatureGroup();
    map.addLayer(drawnItems);
    drawnItemsRef.current = drawnItems;

    if (!readOnly) {
      const drawControl = new L.Control.Draw({
        position: 'topright',
        draw: {
          polygon: {
            allowIntersection: false,
            shapeOptions: {
              color: '#ff5d1a',
              fillColor: '#ff5d1a',
              fillOpacity: 0.25,
              weight: 2.5,
            },
          },
          rectangle: {
            shapeOptions: {
              color: '#ff5d1a',
              fillColor: '#ff5d1a',
              fillOpacity: 0.25,
              weight: 2.5,
            },
          },
          polyline: false,
          circle: false,
          circlemarker: false,
          marker: false,
        },
        edit: {
          featureGroup: drawnItems,
          remove: true,
        },
      });
      map.addControl(drawControl);

      map.on(L.Draw.Event.CREATED, (e) => {
        drawnItems.clearLayers();
        drawnItems.addLayer(e.layer);
        const geojson = leafletLayerToGeoJson(e.layer);
        lastSerializedRef.current = JSON.stringify(geojson);
        setPinnedCoords(getPolygonCenterLatLng(geojson));
        if (onChangeRef.current) onChangeRef.current(geojson);
      });

      map.on(L.Draw.Event.EDITED, () => {
        const layers = drawnItems.getLayers();
        if (layers.length > 0 && onChangeRef.current) {
          const geojson = leafletLayerToGeoJson(layers[0]);
          lastSerializedRef.current = JSON.stringify(geojson);
          setPinnedCoords(getPolygonCenterLatLng(geojson));
          onChangeRef.current(geojson);
        }
      });

      map.on(L.Draw.Event.DELETED, () => {
        if (drawnItems.getLayers().length === 0 && onChangeRef.current) {
          lastSerializedRef.current = '';
          setPinnedCoords(null);
          if (pinRef.current) {
            pinRef.current.remove();
            pinRef.current = null;
          }
          onChangeRef.current(null);
        }
      });

      // Click anywhere on map -> places pin + tight localized zone when clickToPin is enabled
      map.on('click', (e) => {
        if (!clickToPinRef.current) return;
        const { lat, lng } = e.latlng;
        const currentZoom = Math.max(map.getZoom(), 16);
        placePinAndTightZone(lat, lng, radiusRef.current, currentZoom);
      });
    }

    mapRef.current = map;

    const timer = setTimeout(() => {
      map.invalidateSize();
    }, 220);

    let observer = null;
    if (typeof ResizeObserver !== 'undefined' && containerRef.current) {
      observer = new ResizeObserver(() => {
        map.invalidateSize();
      });
      observer.observe(containerRef.current);
    }

    return () => {
      clearTimeout(timer);
      if (observer) observer.disconnect();
      map.remove();
      mapRef.current = null;
      drawnItemsRef.current = null;
      pinRef.current = null;
    };
  }, [readOnly]);

  // Sync external GeoJSON polygon -> Leaflet layer
  useEffect(() => {
    const map = mapRef.current;
    const drawnItems = drawnItemsRef.current;
    if (!map || !drawnItems) return;

    const serialized = value ? JSON.stringify(value) : '';
    drawnItems.clearLayers();

    if (pinRef.current) {
      pinRef.current.remove();
      pinRef.current = null;
    }

    const latlngs = geoJsonPolygonToLatLngs(value);
    if (latlngs.length >= 3) {
      const polygon = L.polygon(latlngs, {
        color: '#ff5d1a',
        fillColor: '#ff5d1a',
        fillOpacity: 0.25,
        weight: 2.5,
      });
      drawnItems.addLayer(polygon);
      const centerPt = getPolygonCenterLatLng(value);
      if (centerPt) {
        pinRef.current = L.marker(centerPt).addTo(map);
        setPinnedCoords(centerPt);
      }
      if (serialized !== lastSerializedRef.current) {
        try {
          map.fitBounds(polygon.getBounds(), { padding: [45, 45], maxZoom: 17 });
        } catch {
          // Ignore degenerate bounds
        }
      }
      lastSerializedRef.current = serialized;
    } else {
      lastSerializedRef.current = '';
      setPinnedCoords(null);
    }
  }, [value]);

  // React to externalTarget jumps from parent modal (e.g. Address search button)
  useEffect(() => {
    if (!externalTarget || !mapRef.current) return;
    const { lat, lng, zoom: targetZoom = 16, placeZone = true } = externalTarget;
    if (placeZone) {
      placePinAndTightZone(lat, lng, radiusRef.current, targetZoom);
    } else {
      mapRef.current.flyTo([lat, lng], targetZoom, { duration: 0.7 });
    }
  }, [externalTarget]);

  const handleEgyptSearch = async () => {
    if (!query.trim()) return;
    setSearching(true);
    const list = await searchEgyptPlaces(query);
    setSearchResults(list);
    setSearching(false);
    // If single exact match, auto-jump directly!
    if (list.length === 1) {
      selectPlace(list[0]);
    }
  };

  const selectPlace = (place) => {
    setSearchResults([]);
    setQuery(place.displayName);
    const flyZ = place.zoom >= 16 ? place.zoom : 16;
    placePinAndTightZone(place.lat, place.lng, zoneRadius, flyZ);
  };

  const handleRadiusChange = (newRadius) => {
    setZoneRadius(newRadius);
    if (pinnedCoords && !readOnly) {
      placePinAndTightZone(
        pinnedCoords[0],
        pinnedCoords[1],
        newRadius,
        Math.max(mapRef.current?.getZoom() || 16, 16)
      );
    }
  };

  return (
    <div style={{ position: 'relative' }}>
      {!readOnly && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 10 }}>
          {/* Row 1: Egypt City Preset + Free Egypt Search */}
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <select
              className="form-select"
              style={{ width: 205, fontSize: 12, padding: '6px 10px' }}
              defaultValue=""
              onChange={(e) => {
                const idx = e.target.value;
                if (idx === '') return;
                const p = EGYPT_PRESET_PLACES[Number(idx)];
                if (p) selectPlace({ displayName: p.name, lat: p.lat, lng: p.lng, zoom: 16 });
              }}
            >
              <option value="">اختر مدينة / منطقة صناعية في مصر...</option>
              {EGYPT_PRESET_PLACES.map((p, idx) => (
                <option key={p.name} value={idx}>
                  {p.name}
                </option>
              ))}
            </select>

            <input
              type="text"
              className="form-input"
              style={{ flex: 1, minWidth: 200, fontSize: 12.5, padding: '6px 10px' }}
              placeholder="أو اكتب اسم مدينة/شارع/مصنع في مصر (مثال: مدينة نصر، برج العرب)..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleEgyptSearch();
                }
              }}
            />

            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={handleEgyptSearch}
              disabled={searching}
            >
              <Search size={14} />
              <span>{searching ? 'بحث...' : 'اذهب للموقع'}</span>
            </button>
          </div>

          {/* Search dropdown results */}
          {searchResults.length > 0 && (
            <div
              style={{
                background: 'var(--bg-elevated)',
                border: '1px solid var(--border-highlight)',
                borderRadius: 8,
                maxHeight: 150,
                overflowY: 'auto',
              }}
            >
              {searchResults.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => selectPlace(item)}
                  style={{
                    width: '100%',
                    textAlign: 'right',
                    padding: '7px 10px',
                    background: 'none',
                    border: 'none',
                    borderBottom: '1px solid var(--border-subtle)',
                    color: 'var(--text-primary)',
                    fontSize: 12,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                  }}
                >
                  <Navigation size={12} color="var(--sotrah-orange)" />
                  <span>{item.displayName}</span>
                </button>
              ))}
            </div>
          )}

          {/* Row 2: Localized Zone Radius & Click-to-Pin controls */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>حجم نطاق الزون حول الموقع:</span>
              <select
                className="form-select"
                style={{ width: 170, fontSize: 12, padding: '5px 8px' }}
                value={zoneRadius}
                onChange={(e) => handleRadiusChange(Number(e.target.value))}
              >
                {ZONE_RADII.map((r) => (
                  <option key={r.meters} value={r.meters}>
                    {r.label}
                  </option>
                ))}
              </select>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <button
                type="button"
                className={`btn btn-sm ${clickToPin ? 'btn-success' : 'btn-ghost'}`}
                onClick={() => setClickToPin((v) => !v)}
                title="عند التفعيل: أي ضغطة على الخريطة تضع دبوس وزون محصور حول المكان فوراً"
              >
                <Crosshair size={13} />
                <span>{clickToPin ? 'التحديد بالنقر مفعّل ✅' : 'تفعيل التحديد بالنقر'}</span>
              </button>

              {value && (
                <button
                  type="button"
                  className="btn btn-danger btn-sm"
                  onClick={() => {
                    if (onChangeRef.current) onChangeRef.current(null);
                  }}
                >
                  <Trash2 size={13} /> مسح الزون
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      <div ref={containerRef} style={{ width: '100%', height }} />
      {!readOnly && (
        <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 6 }}>
          {pinnedCoords ? (
            <span className="mono" style={{ color: 'var(--sotrah-emerald)' }}>
              ✓ مركز الزون المحصور: [{pinnedCoords[0].toFixed(5)}, {pinnedCoords[1].toFixed(5)}] (نطاق ±{zoneRadius} متر) — يمكنك السحب أو تعديل الأضلاع أو النقر على نقطة أخرى.
            </span>
          ) : (
            <span>اختر مدينة أو ابحث بالاسم أو اضغط مباشرة على الموقع في الخريطة لتحديد زون محصور على المكان فقط.</span>
          )}
        </div>
      )}
    </div>
  );
}
