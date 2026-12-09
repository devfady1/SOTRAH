from decimal import Decimal
from django.conf import settings
from django.db import models

from apps.core.geo import GeoPointField
from apps.core.tenant_mixins import TenantModel
from apps.shifts.models import WorkerSchedule


class AttendanceLog(TenantModel):
    """سجل الحضور والانصراف الجغرافي للعامل."""

    class Status(models.TextChoices):
        ON_TIME = 'ON_TIME', 'في الموعد'
        LATE = 'LATE', 'متأخر'
        ABSENT = 'ABSENT', 'غائب'
        EARLY_OUT = 'EARLY_OUT', 'انصراف مبكر'
        NO_CLOCK_OUT = 'NO_CLOCK_OUT', 'لم يسجل انصراف'

    worker = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='attendance_logs',
        verbose_name="العامل",
    )
    schedule = models.ForeignKey(
        WorkerSchedule,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='attendance_logs',
        verbose_name="جدول الوردية",
    )
    date = models.DateField(verbose_name="التاريخ")
    clock_in = models.DateTimeField(null=True, blank=True, verbose_name="وقت الحضور")
    clock_out = models.DateTimeField(null=True, blank=True, verbose_name="وقت الانصراف")
    clock_in_location = GeoPointField(verbose_name="إحداثيات الحضور")
    clock_out_location = GeoPointField(verbose_name="إحداثيات الانصراف")
    active_hours = models.DecimalField(max_digits=6, decimal_places=2, default=Decimal('0.00'), verbose_name="ساعات العمل الفعلية")
    rest_hours = models.DecimalField(max_digits=6, decimal_places=2, default=Decimal('0.00'), verbose_name="ساعات الراحة")
    late_minutes = models.PositiveIntegerField(default=0, verbose_name="دقائق التأخير")
    overtime_minutes = models.PositiveIntegerField(default=0, verbose_name="دقائق الإضافي")
    status = models.CharField(
        max_length=20,
        choices=Status.choices,
        default=Status.ON_TIME,
        db_index=True,
        verbose_name="الحالة",
    )
    vest_verified = models.BooleanField(default=False, verbose_name="تم التحقق من السترة الذكية")

    class Meta:
        verbose_name = "سجل حضور"
        verbose_name_plural = "سجلات الحضور والانصراف (Attendance Logs)"
        ordering = ['-date', '-clock_in']
        indexes = [
            models.Index(fields=['organization', 'date'], name='idx_attendance_org_date'),
        ]

    def __str__(self):
        return f"{self.worker} - {self.date} ({self.status})"
