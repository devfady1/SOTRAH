from decimal import Decimal
from django.conf import settings
from django.db import models

from apps.core.tenant_mixins import TenantModel
from apps.org_structure.models import ExternalSite, WorkLine


class ShiftTemplate(TenantModel):
    """قالب الوردية (صباحية / مسائية / ليلية)."""

    class ShiftType(models.TextChoices):
        MORNING = 'MORNING', 'وردية صباحية'
        EVENING = 'EVENING', 'وردية مسائية'
        NIGHT = 'NIGHT', 'وردية ليلية'

    name = models.CharField(max_length=120, verbose_name="اسم الوردية")
    shift_type = models.CharField(
        max_length=20,
        choices=ShiftType.choices,
        default=ShiftType.MORNING,
        verbose_name="نوع الوردية",
    )
    start_time = models.TimeField(verbose_name="وقت البدء")
    end_time = models.TimeField(verbose_name="وقت الانتهاء")
    max_hours = models.DecimalField(max_digits=5, decimal_places=2, default=Decimal('8.00'), verbose_name="الحد الأقصى للساعات")
    overtime_rate = models.DecimalField(max_digits=4, decimal_places=2, default=Decimal('1.50'), verbose_name="معامل الإضافي")
    is_active = models.BooleanField(default=True, verbose_name="نشط")

    class Meta:
        verbose_name = "قالب وردية"
        verbose_name_plural = "قوالب الورديات (Shift Templates)"
        ordering = ['start_time', 'name']

    def __str__(self):
        return f"{self.name} ({self.start_time}-{self.end_time})"


class WorkerSchedule(TenantModel):
    """جدول وردية العامل اليومي أو يوم راحته."""

    worker = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='work_schedules',
        verbose_name="العامل",
    )
    site = models.ForeignKey(
        ExternalSite,
        on_delete=models.CASCADE,
        related_name='worker_schedules',
        verbose_name="الموقع",
    )
    work_line = models.ForeignKey(
        WorkLine,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='worker_schedules',
        verbose_name="خط العمل",
    )
    shift_template = models.ForeignKey(
        ShiftTemplate,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='worker_schedules',
        verbose_name="قالب الوردية",
    )
    date = models.DateField(verbose_name="التاريخ")
    is_rest_day = models.BooleanField(default=False, verbose_name="يوم راحة أسبوعية")

    class Meta:
        verbose_name = "جدول وردية عامل"
        verbose_name_plural = "جداول الورديات (Worker Schedules)"
        ordering = ['-date', 'worker__first_name']
        constraints = [
            models.UniqueConstraint(
                fields=['organization', 'worker', 'date'],
                name='uq_worker_schedule_org_worker_date',
            ),
        ]
        indexes = [
            models.Index(fields=['organization', 'date'], name='idx_schedule_org_date'),
        ]

    def __str__(self):
        return f"{self.worker} - {self.date}"


class TemporaryTransfer(TenantModel):
    """نقل مؤقت للعامل من خط عمل/موقع إلى خط آخر لفترة زمنية محددة."""

    worker = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='temporary_transfers',
        verbose_name="العامل",
    )
    from_line = models.ForeignKey(
        WorkLine,
        on_delete=models.CASCADE,
        related_name='transfers_out',
        verbose_name="من خط عمل",
    )
    to_line = models.ForeignKey(
        WorkLine,
        on_delete=models.CASCADE,
        related_name='transfers_in',
        verbose_name="إلى خط عمل",
    )
    start_dt = models.DateTimeField(verbose_name="بداية النقل")
    end_dt = models.DateTimeField(verbose_name="نهاية النقل")
    reason = models.TextField(blank=True, default='', verbose_name="سبب النقل")
    assigned_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='assigned_transfers',
        verbose_name="صدر بواسطة",
    )
    is_active = models.BooleanField(default=True, verbose_name="نشط")

    class Meta:
        verbose_name = "نقل مؤقت"
        verbose_name_plural = "التنقلات المؤقتة (Temporary Transfers)"
        ordering = ['-start_dt']

    def __str__(self):
        return f"{self.worker} ({self.from_line} -> {self.to_line})"
