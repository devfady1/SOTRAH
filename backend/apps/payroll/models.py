from decimal import Decimal
from django.conf import settings
from django.core.validators import MaxValueValidator, MinValueValidator
from django.db import models

from apps.core.tenant_mixins import TenantModel


class FinancialAdjustment(TenantModel):
    """الحركات المالية (خصومات تأخير/غياب/سلف/جزاءات أو حوافز/إضافي)."""

    class AdjustmentType(models.TextChoices):
        LATE = 'LATE', 'خصم تأخير'
        ABSENCE = 'ABSENCE', 'خصم غياب'
        LOAN = 'LOAN', 'قسط سلفة'
        PENALTY = 'PENALTY', 'جزاء إداري'
        BONUS = 'BONUS', 'حافز / مكافأة'
        OVERTIME = 'OVERTIME', 'أجر إضافي'

    worker = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='financial_adjustments',
        verbose_name="العامل",
    )
    adjustment_type = models.CharField(
        max_length=20,
        choices=AdjustmentType.choices,
        db_index=True,
        verbose_name="نوع الحركة المالية",
    )
    amount = models.DecimalField(max_digits=12, decimal_places=2, verbose_name="القيمة")
    date = models.DateField(verbose_name="تاريخ الاستحقاق")
    reason = models.TextField(blank=True, default='', verbose_name="السبب")
    source_reference = models.CharField(max_length=120, blank=True, default='', verbose_name="المرجع التلقائي")
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='created_adjustments',
        verbose_name="أنشئ بواسطة",
    )
    is_approved = models.BooleanField(default=True, verbose_name="معتمد")

    class Meta:
        verbose_name = "تسوية مالية"
        verbose_name_plural = "التسويات المالية (Financial Adjustments)"
        ordering = ['-date', '-created_at']
        indexes = [
            models.Index(fields=['organization', 'date'], name='idx_adjustment_org_date'),
        ]

    def __str__(self):
        return f"{self.worker} - {self.adjustment_type} ({self.amount})"


class MonthlyPayroll(TenantModel):
    """مسير الراتب الشهري للعامل مع حالة الإغلاق الشهري."""

    worker = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='monthly_payrolls',
        verbose_name="العامل",
    )
    month = models.PositiveSmallIntegerField(
        validators=[MinValueValidator(1), MaxValueValidator(12)],
        verbose_name="الشهر",
    )
    year = models.PositiveIntegerField(verbose_name="السنة")
    base_salary = models.DecimalField(max_digits=12, decimal_places=2, default=Decimal('0.00'), verbose_name="الراتب الأساسي")
    total_overtime = models.DecimalField(max_digits=12, decimal_places=2, default=Decimal('0.00'), verbose_name="إجمالي الإضافي")
    total_incentives = models.DecimalField(max_digits=12, decimal_places=2, default=Decimal('0.00'), verbose_name="إجمالي الحوافز")
    total_additions = models.DecimalField(max_digits=12, decimal_places=2, default=Decimal('0.00'), verbose_name="إجمالي الإضافات")
    total_lateness = models.DecimalField(max_digits=12, decimal_places=2, default=Decimal('0.00'), verbose_name="إجمالي خصم التأخير")
    total_absence = models.DecimalField(max_digits=12, decimal_places=2, default=Decimal('0.00'), verbose_name="إجمالي خصم الغياب")
    total_loans = models.DecimalField(max_digits=12, decimal_places=2, default=Decimal('0.00'), verbose_name="إجمالي السلف")
    total_penalties = models.DecimalField(max_digits=12, decimal_places=2, default=Decimal('0.00'), verbose_name="إجمالي الجزاءات")
    total_deductions = models.DecimalField(max_digits=12, decimal_places=2, default=Decimal('0.00'), verbose_name="إجمالي الاستقطاعات")
    net_salary = models.DecimalField(max_digits=12, decimal_places=2, default=Decimal('0.00'), verbose_name="صافي الراتب")
    is_closed = models.BooleanField(default=False, verbose_name="تم الإغلاق الشهري")
    closed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='closed_payrolls',
        verbose_name="أغلق بواسطة",
    )
    closed_at = models.DateTimeField(null=True, blank=True, verbose_name="تاريخ الإغلاق")

    class Meta:
        verbose_name = "راتب شهري"
        verbose_name_plural = "كشوف الرواتب الشهرية (Monthly Payrolls)"
        ordering = ['-year', '-month', 'worker__first_name']
        constraints = [
            models.UniqueConstraint(
                fields=['organization', 'worker', 'month', 'year'],
                name='uq_payroll_org_worker_month_year',
            ),
        ]

    def __str__(self):
        return f"{self.worker} - {self.month}/{self.year} ({self.net_salary})"
