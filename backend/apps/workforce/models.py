from decimal import Decimal
from django.conf import settings
from django.db import models

from apps.accounts.models import User
from apps.core.tenant_mixins import TenantModel
from apps.org_structure.models import Department, ExternalSite, WorkLine


class EmployeeProfile(TenantModel):
    """الملف الوظيفي الشامل للعامل / الموظف داخل المنشأة."""

    class Status(models.TextChoices):
        ACTIVE = 'ACTIVE', 'نشط على رأس العمل'
        ON_LEAVE = 'ON_LEAVE', 'في إجازة'
        SUSPENDED = 'SUSPENDED', 'موقوف مؤقتاً'
        TERMINATED = 'TERMINATED', 'منتهي الخدمة'

    user = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='employee_profile',
        verbose_name="حساب المستخدم",
    )
    employee_code = models.CharField(max_length=50, verbose_name="الكود الوظيفي")
    department = models.ForeignKey(
        Department,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='employees',
        verbose_name="القسم",
    )
    direct_manager = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='managed_employees',
        verbose_name="المدير المباشر",
    )
    primary_site = models.ForeignKey(
        ExternalSite,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='primary_employees',
        verbose_name="الموقع الأساسي",
    )
    primary_work_line = models.ForeignKey(
        WorkLine,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='primary_employees',
        verbose_name="خط العمل الأساسي",
    )
    job_title = models.CharField(max_length=120, blank=True, default='', verbose_name="المسمى الوظيفي")
    base_salary = models.DecimalField(
        max_digits=12,
        decimal_places=2,
        default=Decimal('0.00'),
        verbose_name="الراتب الأساسي",
    )
    hire_date = models.DateField(null=True, blank=True, verbose_name="تاريخ التعيين")
    status = models.CharField(
        max_length=20,
        choices=Status.choices,
        default=Status.ACTIVE,
        db_index=True,
        verbose_name="الحالة الوظيفية",
    )
    emergency_contact_name = models.CharField(max_length=120, blank=True, default='', verbose_name="اسم جهة الطوارئ")
    emergency_contact_phone = models.CharField(max_length=30, blank=True, default='', verbose_name="هاتف الطوارئ")

    class Meta:
        verbose_name = "ملف موظف"
        verbose_name_plural = "ملفات الموظفين (Workforce)"
        ordering = ['employee_code']
        constraints = [
            models.UniqueConstraint(
                fields=['organization', 'employee_code'],
                name='uq_employee_org_code',
            ),
        ]

    def __str__(self):
        return f"{self.employee_code} - {self.user.get_full_name() or self.user.email}"


class MedicalRecord(TenantModel):
    """الملف الطبي المهني للعامل والمؤشرات الحيوية المرجعية (Baseline)."""

    employee = models.OneToOneField(
        EmployeeProfile,
        on_delete=models.CASCADE,
        related_name='medical_record',
        verbose_name="الموظف",
    )
    blood_type = models.CharField(
        max_length=10,
        choices=User.BloodType.choices,
        default=User.BloodType.UNKNOWN,
        verbose_name="فصيلة الدم",
    )
    chronic_conditions = models.JSONField(default=list, blank=True, verbose_name="الأمراض المزمنة")
    allergies = models.TextField(blank=True, default='', verbose_name="الحساسية")
    medications = models.TextField(blank=True, default='', verbose_name="الأدوية الدائمة")
    baseline_vitals = models.JSONField(
        default=dict,
        blank=True,
        verbose_name="المؤشرات الحيوية المرجعية (hr_min, hr_max, rr_normal, temp_normal)",
    )
    notes = models.TextField(blank=True, default='', verbose_name="ملاحظات طبية")
    last_checkup_date = models.DateField(null=True, blank=True, verbose_name="تاريخ آخر فحص طبي")

    class Meta:
        verbose_name = "ملف طبي"
        verbose_name_plural = "السجلات الطبية (Medical Records)"

    def __str__(self):
        return f"MedicalRecord({self.employee.employee_code})"
