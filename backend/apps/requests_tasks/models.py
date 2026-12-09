from django.conf import settings
from django.core.validators import MaxValueValidator, MinValueValidator
from django.db import models

from apps.core.tenant_mixins import TenantModel


class EmployeeRequest(TenantModel):
    """طلبات الموظفين والعمال مع مسار الموافقات المتدرجة."""

    class RequestType(models.TextChoices):
        LEAVE = 'LEAVE', 'إجازة'
        MISSION = 'MISSION', 'مأمورية عمل'
        LOAN = 'LOAN', 'سلفة مالية'
        SHIFT_SWAP = 'SHIFT_SWAP', 'تبديل وردية'
        EARLY_EXIT = 'EARLY_EXIT', 'انصراف مبكر'

    class Status(models.TextChoices):
        PENDING = 'PENDING', 'قيد الانتظار'
        SUPERVISOR_APPROVED = 'SUPERVISOR_APPROVED', 'موافقة المشرف المبدئية'
        APPROVED = 'APPROVED', 'معتمد نهائياً'
        REJECTED = 'REJECTED', 'مرفوض'
        CANCELLED = 'CANCELLED', 'ملغي'

    worker = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='employee_requests',
        verbose_name="مقدم الطلب",
    )
    request_type = models.CharField(
        max_length=20,
        choices=RequestType.choices,
        db_index=True,
        verbose_name="نوع الطلب",
    )
    start_date = models.DateField(verbose_name="تاريخ البدء")
    end_date = models.DateField(null=True, blank=True, verbose_name="تاريخ الانتهاء")
    days_count = models.PositiveIntegerField(default=1, verbose_name="عدد الأيام")
    amount = models.DecimalField(max_digits=12, decimal_places=2, null=True, blank=True, verbose_name="قيمة السلفة")
    swap_with = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='shift_swap_requests',
        verbose_name="تبديل الوردية مع",
    )
    reason = models.TextField(blank=True, default='', verbose_name="السبب / التفاصيل")
    status = models.CharField(
        max_length=25,
        choices=Status.choices,
        default=Status.PENDING,
        db_index=True,
        verbose_name="الحالة",
    )
    supervisor_approved_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='supervisor_approved_requests',
        verbose_name="الموافقة المبدئية بواسطة",
    )
    supervisor_approved_at = models.DateTimeField(null=True, blank=True, verbose_name="وقت موافقة المشرف")
    final_approved_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='final_approved_requests',
        verbose_name="الاعتماد النهائي بواسطة",
    )
    approved_at = models.DateTimeField(null=True, blank=True, verbose_name="وقت الاعتماد النهائي")
    rejection_reason = models.TextField(blank=True, default='', verbose_name="سبب الرفض")

    class Meta:
        verbose_name = "طلب موظف"
        verbose_name_plural = "طلبات الموظفين (Employee Requests)"
        ordering = ['-created_at']

    def __str__(self):
        return f"{self.worker} - {self.request_type} ({self.status})"


class Task(TenantModel):
    """مهام العمل الميدانية والإدارية."""

    class Priority(models.TextChoices):
        LOW = 'LOW', 'منخفضة'
        MEDIUM = 'MEDIUM', 'متوسطة'
        HIGH = 'HIGH', 'عالية'
        URGENT = 'URGENT', 'عاجلة'

    class Status(models.TextChoices):
        TODO = 'TODO', 'قيد الانتظار'
        IN_PROGRESS = 'IN_PROGRESS', 'قيد التنفيذ'
        DONE = 'DONE', 'مكتملة'
        CANCELLED = 'CANCELLED', 'ملغاة'

    title = models.CharField(max_length=200, verbose_name="عنوان المهمة")
    description = models.TextField(blank=True, default='', verbose_name="الوصف")
    assigned_to = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='assigned_tasks',
        verbose_name="المسند إليه",
    )
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='created_tasks',
        verbose_name="أنشئت بواسطة",
    )
    deadline = models.DateTimeField(verbose_name="الموعد النهائي")
    priority = models.CharField(
        max_length=15,
        choices=Priority.choices,
        default=Priority.MEDIUM,
        verbose_name="الأولوية",
    )
    progress_pct = models.PositiveSmallIntegerField(
        default=0,
        validators=[MinValueValidator(0), MaxValueValidator(100)],
        verbose_name="نسبة الإنجاز (%)",
    )
    status = models.CharField(
        max_length=20,
        choices=Status.choices,
        default=Status.TODO,
        db_index=True,
        verbose_name="الحالة",
    )

    class Meta:
        verbose_name = "مهمة"
        verbose_name_plural = "المهام (Tasks)"
        ordering = ['deadline', '-created_at']

    def __str__(self):
        return f"{self.title} ({self.progress_pct}%)"
