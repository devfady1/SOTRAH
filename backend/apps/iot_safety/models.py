import uuid
from decimal import Decimal
from django.conf import settings
from django.db import models
from django.db.models import Q
from django.utils import timezone

from apps.core.geo import GeoPointField
from apps.core.models import Organization, TimeStampedModel
from apps.core.tenant_mixins import TenantModel
from apps.owner_fleet.models import SmartVest


class VitalThresholds(TimeStampedModel):
    """الحدود المرجعية للمؤشرات الحيوية وصحة العتاد لكل منشأة."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    organization = models.OneToOneField(
        Organization,
        on_delete=models.CASCADE,
        related_name='vital_thresholds',
        verbose_name="المنشأة",
    )
    hr_min = models.PositiveSmallIntegerField(default=50, verbose_name="الحد الأدنى للنبض (BPM)")
    hr_max = models.PositiveSmallIntegerField(default=130, verbose_name="الحد الأقصى للنبض (BPM)")
    rr_min = models.PositiveSmallIntegerField(default=10, verbose_name="الحد الأدنى للتنفس")
    rr_max = models.PositiveSmallIntegerField(default=28, verbose_name="الحد الأقصى للتنفس")
    temp_max = models.DecimalField(max_digits=4, decimal_places=1, default=Decimal('38.5'), verbose_name="الحد الأقصى للحرارة")
    battery_low_pct = models.PositiveSmallIntegerField(default=20, verbose_name="حد تنبيه انخفاض البطارية (%)")
    gateway_offline_minutes = models.PositiveSmallIntegerField(
        default=5, verbose_name="مهلة انقطاع البوابة (دقائق)"
    )

    class Meta:
        verbose_name = "حدود المؤشرات الحيوية"
        verbose_name_plural = "حدود المؤشرات الحيوية (Vital Thresholds)"

    def __str__(self):
        return f"Thresholds({self.organization.name})"


class VestAssignment(TenantModel):
    """ربط السترة الذكية بالعامل داخل المنشأة (بدون تعديل owner_fleet.SmartVest)."""

    vest = models.ForeignKey(
        SmartVest,
        on_delete=models.CASCADE,
        related_name='assignments',
        verbose_name="السترة الذكية",
    )
    worker = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='vest_assignments',
        verbose_name="العامل",
    )
    assigned_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='assigned_vests_by',
        verbose_name="ربطت بواسطة",
    )
    assigned_at = models.DateTimeField(default=timezone.now, verbose_name="وقت الربط")
    unassigned_at = models.DateTimeField(null=True, blank=True, verbose_name="وقت فك الربط")
    is_active = models.BooleanField(default=True, db_index=True, verbose_name="نشط حالياً")

    class Meta:
        verbose_name = "ربط سترة بعامل"
        verbose_name_plural = "ربط السترات بالعمال (Vest Assignments)"
        ordering = ['-assigned_at']
        constraints = [
            models.UniqueConstraint(
                fields=['vest'],
                condition=Q(is_active=True),
                name='uq_active_vest_assignment',
            ),
        ]

    def __str__(self):
        return f"{self.vest.serial_number} -> {self.worker}"


class VestTelemetry(TenantModel):
    """قراءات التتبع الحيوي والمكاني الدورية من السترة الذكية."""

    class ActivityState(models.TextChoices):
        ACTIVE = 'ACTIVE', 'نشط (عمل)'
        RESTING = 'RESTING', 'في استراحة'
        IDLE = 'IDLE', 'ساكن'
        FALL = 'FALL', 'سقوط محتمل'

    vest = models.ForeignKey(
        SmartVest,
        on_delete=models.CASCADE,
        related_name='telemetry_records',
        verbose_name="السترة",
    )
    worker = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='telemetry_records',
        verbose_name="العامل",
    )
    location = GeoPointField(verbose_name="الموقع الجغرافي")
    heart_rate = models.PositiveSmallIntegerField(verbose_name="معدل النبض (BPM)")
    respiration_rate = models.PositiveSmallIntegerField(verbose_name="معدل التنفس")
    bp_est = models.CharField(max_length=20, blank=True, default='', verbose_name="ضغط الدم التقديري")
    temp = models.DecimalField(max_digits=4, decimal_places=1, verbose_name="درجة الحرارة")
    activity_state = models.CharField(
        max_length=15,
        choices=ActivityState.choices,
        default=ActivityState.ACTIVE,
        verbose_name="حالة النشاط",
    )
    is_fall = models.BooleanField(default=False, verbose_name="تم رصد سقوط")
    battery = models.PositiveSmallIntegerField(verbose_name="نسبة البطارية (%)")
    timestamp = models.DateTimeField(default=timezone.now, db_index=True, verbose_name="طابع القراءة")

    class Meta:
        verbose_name = "قراءة حيوية"
        verbose_name_plural = "القراءات الحيوية (Vest Telemetry)"
        ordering = ['-timestamp']
        indexes = [
            models.Index(fields=['organization', 'timestamp'], name='idx_telemetry_org_ts'),
        ]

    def __str__(self):
        return f"{self.vest.serial_number} @ {self.timestamp} (HR={self.heart_rate})"


class SafetyAlert(TenantModel):
    """تنبيهات الطوارئ SOS والسقوط وتجاوز الحدود الحيوية وانقطاع العتاد."""

    class AlertType(models.TextChoices):
        MANUAL_SOS = 'MANUAL_SOS', 'استغاثة يدوية (SOS)'
        FALL_DETECTED = 'FALL_DETECTED', 'رصد سقوط'
        HIGH_HR = 'HIGH_HR', 'ارتفاع معدل النبض'
        LOW_HR = 'LOW_HR', 'انخفاض معدل النبض'
        HIGH_TEMP = 'HIGH_TEMP', 'ارتفاع درجة الحرارة'
        HIGH_RR = 'HIGH_RR', 'ارتفاع معدل التنفس'
        LOW_BATTERY = 'LOW_BATTERY', 'انخفاض البطارية'
        GATEWAY_OFFLINE = 'GATEWAY_OFFLINE', 'انقطاع بوابة الحافة'

    class Severity(models.TextChoices):
        WARNING = 'WARNING', 'تحذير'
        CRITICAL = 'CRITICAL', 'حرج (طوارئ)'

    class Status(models.TextChoices):
        OPEN = 'OPEN', 'مفتوح'
        ACKNOWLEDGED = 'ACKNOWLEDGED', 'تم الاستلام'
        RESOLVED = 'RESOLVED', 'تمت المعالجة'
        FALSE_ALARM = 'FALSE_ALARM', 'إنذار كاذب'

    vest = models.ForeignKey(
        SmartVest,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='safety_alerts',
        verbose_name="السترة",
    )
    worker = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='safety_alerts',
        verbose_name="العامل",
    )
    alert_type = models.CharField(
        max_length=25,
        choices=AlertType.choices,
        db_index=True,
        verbose_name="نوع التنبيه",
    )
    severity = models.CharField(
        max_length=15,
        choices=Severity.choices,
        default=Severity.WARNING,
        db_index=True,
        verbose_name="درجة الخطورة",
    )
    location = GeoPointField(verbose_name="موقع التنبيه")
    status = models.CharField(
        max_length=20,
        choices=Status.choices,
        default=Status.OPEN,
        db_index=True,
        verbose_name="حالة التنبيه",
    )
    acknowledged_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='acknowledged_alerts',
        verbose_name="استلمه",
    )
    acknowledged_at = models.DateTimeField(null=True, blank=True, verbose_name="وقت الاستلام")
    resolved_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='resolved_alerts',
        verbose_name="عالجه",
    )
    resolved_at = models.DateTimeField(null=True, blank=True, verbose_name="وقت الحل")
    response_time_sec = models.PositiveIntegerField(null=True, blank=True, verbose_name="زمن الاستجابة (ثانية)")
    resolution_notes = models.TextField(blank=True, default='', verbose_name="ملاحظات الإغلاق")

    class Meta:
        verbose_name = "تنبيه سلامة"
        verbose_name_plural = "تنبيهات السلامة والطوارئ (Safety Alerts)"
        ordering = ['-created_at']
        indexes = [
            models.Index(fields=['organization', 'status'], name='idx_alert_org_status'),
        ]

    def __str__(self):
        return f"[{self.severity}] {self.alert_type} ({self.status})"
