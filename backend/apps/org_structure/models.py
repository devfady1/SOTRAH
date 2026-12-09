from django.conf import settings
from django.db import models

from apps.core.geo import GeoPolygonField, validate_polygon_geojson
from apps.core.tenant_mixins import TenantModel


class Department(TenantModel):
    """القسم / الإدارة داخل المنشأة."""
    name = models.CharField(max_length=150, verbose_name="اسم القسم")
    code = models.CharField(max_length=40, verbose_name="كود القسم")
    head_manager = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='headed_departments',
        verbose_name="مدير القسم",
    )
    is_active = models.BooleanField(default=True, verbose_name="نشط")

    class Meta:
        verbose_name = "قسم"
        verbose_name_plural = "الأقسام (Departments)"
        ordering = ['name']
        constraints = [
            models.UniqueConstraint(
                fields=['organization', 'code'],
                name='uq_department_org_code',
            ),
        ]

    def __str__(self):
        return f"{self.name} ({self.code})"


class ExternalSite(TenantModel):
    """موقع العمل الجغرافي وحدود الـ Geofencing الخاصة به."""

    class SiteType(models.TextChoices):
        FACTORY = 'FACTORY', 'مصنع / منشأة صناعية'
        CONSTRUCTION = 'CONSTRUCTION', 'موقع إنشاءات ومقاولات'
        OIL_FIELD = 'OIL_FIELD', 'حقل بترول / غاز'
        WAREHOUSE = 'WAREHOUSE', 'مخزن / مركز لوجستي'
        REMOTE = 'REMOTE', 'موقع ميداني نائي'

    name = models.CharField(max_length=180, verbose_name="اسم الموقع")
    site_type = models.CharField(
        max_length=20,
        choices=SiteType.choices,
        default=SiteType.FACTORY,
        verbose_name="نوع الموقع",
    )
    geofence_polygon = GeoPolygonField(
        validators=[validate_polygon_geojson],
        verbose_name="حدود الموقع الجغرافية (GeoJSON Polygon)",
    )
    grace_period_minutes = models.PositiveIntegerField(
        default=15,
        verbose_name="فترة السماح للتأخير (دقيقة)",
    )
    require_vest_for_clock_in = models.BooleanField(
        default=False,
        verbose_name="اشتراط ارتباط السترة الذكية لتسجيل الحضور",
    )
    address = models.TextField(blank=True, default='', verbose_name="العنوان")
    is_active = models.BooleanField(default=True, verbose_name="نشط")

    class Meta:
        verbose_name = "موقع عمل"
        verbose_name_plural = "مواقع العمل (External Sites)"
        ordering = ['name']

    def __str__(self):
        return f"{self.name} ({self.get_site_type_display()})"


class WorkLine(TenantModel):
    """خط عمل / منطقة فرعية داخل موقع العمل."""
    site = models.ForeignKey(
        ExternalSite,
        on_delete=models.CASCADE,
        related_name='work_lines',
        verbose_name="الموقع",
    )
    name = models.CharField(max_length=150, verbose_name="اسم خط العمل")
    zone_polygon = GeoPolygonField(
        null=True,
        blank=True,
        verbose_name="حدود الخط الفرعية (اختياري)",
    )
    supervisor = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='supervised_work_lines',
        verbose_name="المشرف المسؤول",
    )
    senior = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='senior_work_lines',
        verbose_name="المراقب الأول (Senior)",
    )
    is_active = models.BooleanField(default=True, verbose_name="نشط")

    class Meta:
        verbose_name = "خط عمل"
        verbose_name_plural = "خطوط العمل (Work Lines)"
        ordering = ['site__name', 'name']

    def __str__(self):
        return f"{self.site.name} - {self.name}"
