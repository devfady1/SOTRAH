import json
from typing import Iterable, Optional, Tuple

from django.conf import settings
from django.core.exceptions import ValidationError
from django.db import connection, models


class GeoPolygonField(models.JSONField):
    """
    حقل حدود جغرافية (GeoJSON Polygon / MultiPolygon) متوافق مع SQLite في التطوير
    ومع استعلامات PostGIS ST_Contains في بيئة PostgreSQL/PostGIS الإنتاجية.
    """

    def __init__(self, *args, **kwargs):
        kwargs.setdefault('default', dict)
        super().__init__(*args, **kwargs)


class GeoPointField(models.JSONField):
    """
    حقل نقطة جغرافية (GeoJSON Point: {"type": "Point", "coordinates": [lng, lat]}).
    """

    def __init__(self, *args, **kwargs):
        kwargs.setdefault('null', True)
        kwargs.setdefault('blank', True)
        super().__init__(*args, **kwargs)


def make_point_geojson(lat: float, lng: float) -> dict:
    return {
        'type': 'Point',
        'coordinates': [float(lng), float(lat)],
    }


def extract_lat_lng(point_data) -> Optional[Tuple[float, float]]:
    if not point_data or not isinstance(point_data, dict):
        return None
    coords = point_data.get('coordinates')
    if isinstance(coords, (list, tuple)) and len(coords) >= 2:
        try:
            lng = float(coords[0])
            lat = float(coords[1])
            return lat, lng
        except (TypeError, ValueError):
            return None
    return None


def validate_polygon_geojson(value) -> dict:
    """يتحقق من صحة بنية GeoJSON Polygon أو MultiPolygon."""
    if not isinstance(value, dict):
        raise ValidationError("الحدود الجغرافية يجب أن تكون كائن GeoJSON صالح.")

    geom_type = value.get('type')
    coords = value.get('coordinates')

    if geom_type == 'Feature' and isinstance(value.get('geometry'), dict):
        value = value['geometry']
        geom_type = value.get('type')
        coords = value.get('coordinates')

    if geom_type not in ('Polygon', 'MultiPolygon'):
        raise ValidationError("نوع الشكل الهندسي يجب أن يكون Polygon أو MultiPolygon.")

    if not isinstance(coords, list) or not coords:
        raise ValidationError("إحداثيات المضلع الجغرافي غير صالحة.")

    def _validate_ring(ring):
        if not isinstance(ring, list) or len(ring) < 4:
            raise ValidationError("كل حلقة في المضلع يجب أن تحتوي على 4 نقاط على الأقل.")
        for pt in ring:
            if not isinstance(pt, (list, tuple)) or len(pt) < 2:
                raise ValidationError("كل نقطة في المضلع يجب أن تحتوي على [lng, lat].")
            try:
                lng = float(pt[0])
                lat = float(pt[1])
            except (TypeError, ValueError):
                raise ValidationError("إحداثيات المضلع يجب أن تكون أرقاماً صالحة.")
            if not (-180.0 <= lng <= 180.0 and -90.0 <= lat <= 90.0):
                raise ValidationError("إحداثيات المضلع خارج النطاق الجغرافي الصحيح.")

    if geom_type == 'Polygon':
        for ring in coords:
            _validate_ring(ring)
    else:
        for poly in coords:
            if not isinstance(poly, list) or not poly:
                raise ValidationError("بيانات MultiPolygon غير صالحة.")
            for ring in poly:
                _validate_ring(ring)

    return value


def _point_on_segment(px: float, py: float, x1: float, y1: float, x2: float, y2: float, eps: float = 1e-10) -> bool:
    cross = (py - y1) * (x2 - x1) - (px - x1) * (y2 - y1)
    if abs(cross) > eps:
        return False
    dot = (px - x1) * (px - x2) + (py - y1) * (py - y2)
    return dot <= eps


def _point_in_ring(lng: float, lat: float, ring: Iterable) -> bool:
    pts = [(float(p[0]), float(p[1])) for p in ring]
    if len(pts) < 3:
        return False

    inside = False
    n = len(pts)
    for i in range(n):
        x1, y1 = pts[i]
        x2, y2 = pts[(i + 1) % n]
        if _point_on_segment(lng, lat, x1, y1, x2, y2):
            return True
        if (y1 > lat) != (y2 > lat):
            x_intersect = (x2 - x1) * (lat - y1) / (y2 - y1) + x1
            if lng <= x_intersect:
                inside = not inside
    return inside


def _point_in_single_polygon(lng: float, lat: float, rings: list) -> bool:
    if not rings:
        return False
    # الحلقة الأولى هي الإطار الخارجي، وما يليها ثقوب داخلية
    if not _point_in_ring(lng, lat, rings[0]):
        return False
    for hole in rings[1:]:
        if _point_in_ring(lng, lat, hole):
            return False
    return True


def point_in_polygon(lat: float, lng: float, polygon_geojson: dict) -> bool:
    """
    فحص احتواء النقطة داخل GeoJSON Polygon / MultiPolygon عبر Ray-Casting
    مع دعم الحواف والثقوب الداخلية.
    """
    if not polygon_geojson or not isinstance(polygon_geojson, dict):
        return False

    geom = polygon_geojson
    if geom.get('type') == 'Feature' and isinstance(geom.get('geometry'), dict):
        geom = geom['geometry']

    geom_type = geom.get('type')
    coords = geom.get('coordinates') or []

    if geom_type == 'Polygon':
        return _point_in_single_polygon(float(lng), float(lat), coords)
    if geom_type == 'MultiPolygon':
        return any(_point_in_single_polygon(float(lng), float(lat), poly) for poly in coords)
    return False


def site_contains_point(site, lat: float, lng: float) -> bool:
    """
    يفحص وجود النقطة داخل geofence_polygon للموقع:
    - في بيئة PostgreSQL + PostGIS (USE_POSTGIS=True) ينفذ ST_Contains أصلياً على قاعدة البيانات.
    - في بيئة SQLite / الاختبارات يستخدم خوارزمية point_in_polygon المطابقة.
    """
    if site is None or not getattr(site, 'geofence_polygon', None):
        return False

    if connection.vendor == 'postgresql' and getattr(settings, 'USE_POSTGIS', False):
        table_name = site._meta.db_table
        with connection.cursor() as cursor:
            cursor.execute(
                f"""
                SELECT ST_Contains(
                    ST_SetSRID(ST_GeomFromGeoJSON(geofence_polygon::text), 4326),
                    ST_SetSRID(ST_MakePoint(%s, %s), 4326)
                )
                FROM {table_name}
                WHERE id = %s
                """,
                [float(lng), float(lat), str(site.id)],
            )
            row = cursor.fetchone()
            return bool(row and row[0])

    return point_in_polygon(float(lat), float(lng), site.geofence_polygon)
