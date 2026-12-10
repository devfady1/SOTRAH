/**
 * مدن ومناطق صناعية رئيسية في مصر (يعمل فوراً ويدعم البحث باللغتين العربية والإنجليزية)
 */
export const EGYPT_PRESET_PLACES = [
  { name: 'القاهرة — وسط البلد', lat: 30.0444, lng: 31.2357, zoom: 14 },
  { name: 'القاهرة الجديدة — التجمع الخامس', lat: 30.0074, lng: 31.4913, zoom: 14 },
  { name: 'مدينة نصر — القاهرة', lat: 30.0511, lng: 31.3656, zoom: 14 },
  { name: 'حلوان — المنطقة الصناعية', lat: 29.8403, lng: 31.3342, zoom: 14 },
  { name: 'العاشر من رمضان — المنطقة الصناعية', lat: 30.2965, lng: 31.7419, zoom: 14 },
  { name: 'مدينة بدر — المنطقة الصناعية', lat: 30.1381, lng: 31.7158, zoom: 14 },
  { name: 'العبور — المنطقة الصناعية', lat: 30.2286, lng: 31.4799, zoom: 14 },
  { name: 'السادس من أكتوبر — المنطقة الصناعية', lat: 29.9285, lng: 30.9188, zoom: 14 },
  { name: 'الجيزة', lat: 30.0131, lng: 31.2089, zoom: 14 },
  { name: 'أبو رواش — المنطقة الصناعية', lat: 30.0428, lng: 31.0695, zoom: 15 },
  { name: 'الإسكندرية', lat: 31.2001, lng: 29.9187, zoom: 14 },
  { name: 'برج العرب الجديدة — المنطقة الصناعية', lat: 30.8809, lng: 29.5754, zoom: 14 },
  { name: 'مدينة السادات — المنطقة الصناعية', lat: 30.3694, lng: 30.5267, zoom: 14 },
  { name: 'السويس', lat: 29.9668, lng: 32.5498, zoom: 14 },
  { name: 'العين السخنة — المنطقة الاقتصادية', lat: 29.6002, lng: 32.3167, zoom: 14 },
  { name: 'بورسعيد', lat: 31.2653, lng: 32.3019, zoom: 14 },
  { name: 'الإسماعيلية', lat: 30.5965, lng: 32.2715, zoom: 14 },
  { name: 'دمياط الجديدة', lat: 31.4348, lng: 31.6744, zoom: 14 },
  { name: 'طنطا', lat: 30.7865, lng: 31.0004, zoom: 14 },
  { name: 'المنصورة', lat: 31.0409, lng: 31.3785, zoom: 14 },
  { name: 'الزقازيق', lat: 30.5877, lng: 31.5020, zoom: 14 },
  { name: 'بنها', lat: 30.4660, lng: 31.1848, zoom: 14 },
  { name: 'بني سويف', lat: 29.0661, lng: 31.0994, zoom: 14 },
  { name: 'الفيوم', lat: 29.3084, lng: 30.8428, zoom: 14 },
  { name: 'المنيا', lat: 28.1099, lng: 30.7503, zoom: 14 },
  { name: 'أسيوط', lat: 27.1809, lng: 31.1837, zoom: 14 },
  { name: 'أسيوط — المنطقة البترولية والصناعية', lat: 27.1850, lng: 31.1850, zoom: 15 },
  { name: 'سوهاج', lat: 26.5569, lng: 31.6948, zoom: 14 },
  { name: 'قنا', lat: 26.1551, lng: 32.7160, zoom: 14 },
  { name: 'الأقصر', lat: 25.6872, lng: 32.6396, zoom: 14 },
  { name: 'أسوان', lat: 24.0889, lng: 32.8998, zoom: 14 },
  { name: 'الغردقة', lat: 27.2579, lng: 33.8116, zoom: 14 },
];

/**
 * إنشاء مضلع GeoJSON Polygon محصور بدقة حول نقطة محددة [lat, lng] بنصف قطر محدد بالمتر
 */
export function createLocalizedPolygon(lat, lng, radiusMeters = 120) {
  const latNum = Number(lat);
  const lngNum = Number(lng);
  const latDelta = radiusMeters / 111320;
  const cosLat = Math.cos((latNum * Math.PI) / 180) || 1;
  const lngDelta = radiusMeters / (111320 * cosLat);

  const minLat = Number((latNum - latDelta).toFixed(6));
  const maxLat = Number((latNum + latDelta).toFixed(6));
  const minLng = Number((lngNum - lngDelta).toFixed(6));
  const maxLng = Number((lngNum + lngDelta).toFixed(6));

  return {
    type: 'Polygon',
    coordinates: [
      [
        [minLng, minLat],
        [maxLng, minLat],
        [maxLng, maxLat],
        [minLng, maxLat],
        [minLng, minLat],
      ],
    ],
  };
}

/**
 * حساب مركز مضلع GeoJSON Polygon وإرجاع [lat, lng]
 */
export function getPolygonCenterLatLng(geojson) {
  const ring = geojson?.coordinates?.[0];
  if (!Array.isArray(ring) || ring.length === 0) return null;
  const pts = ring.length > 1 ? ring.slice(0, -1) : ring;
  let sumLat = 0;
  let sumLng = 0;
  pts.forEach(([lng, lat]) => {
    sumLat += Number(lat);
    sumLng += Number(lng);
  });
  return [sumLat / pts.length, sumLng / pts.length];
}

/**
 * البحث في مصر عبر OpenStreetMap Nominatim مع دمج المدن المصرية المرجعية
 */
export async function searchEgyptPlaces(rawQuery) {
  const q = (rawQuery || '').trim();
  if (!q) return [];

  const localMatches = EGYPT_PRESET_PLACES.filter((p) =>
    p.name.toLowerCase().includes(q.toLowerCase())
  ).map((p, idx) => ({
    id: `preset-${idx}`,
    displayName: p.name,
    lat: p.lat,
    lng: p.lng,
    zoom: p.zoom || 15,
    source: 'preset',
  }));

  try {
    const url = `https://nominatim.openstreetmap.org/search?format=json&limit=6&countrycodes=eg&addressdetails=1&accept-language=ar&q=${encodeURIComponent(
      q
    )}`;
    const res = await fetch(url);
    const data = await res.json();
    const osmMatches = (Array.isArray(data) ? data : []).map((item) => {
      const addType = item.type || item.class || '';
      const isSpecific = ['building', 'house', 'industrial', 'commercial', 'road', 'residential', 'neighbourhood', 'suburb'].includes(
        addType
      );
      return {
        id: `osm-${item.place_id}`,
        displayName: item.display_name,
        lat: parseFloat(item.lat),
        lng: parseFloat(item.lon),
        zoom: isSpecific ? 17 : 15,
        source: 'osm',
      };
    });

    // Deduplicate & prioritize OSM exact results + presets
    const combined = [...osmMatches];
    localMatches.forEach((lp) => {
      const tooClose = combined.some(
        (om) => Math.abs(om.lat - lp.lat) < 0.02 && Math.abs(om.lng - lp.lng) < 0.02
      );
      if (!tooClose) combined.push(lp);
    });
    return combined;
  } catch {
    return localMatches;
  }
}
