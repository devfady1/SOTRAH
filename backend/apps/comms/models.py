from django.conf import settings
from django.db import models

from apps.core.tenant_mixins import TenantModel
from apps.org_structure.models import Department, WorkLine


class WorkerNote(TenantModel):
    """بلاغات الأعطال الفنية والشكاوى والمقترحات (مع دعم إخفاء الهوية التام)."""

    class Category(models.TextChoices):
        MALFUNCTION = 'MALFUNCTION', 'عطل فني / صيانة'
        FEEDBACK = 'FEEDBACK', 'مقترح / ملاحظة'
        COMPLAINT = 'COMPLAINT', 'شكوى سرية'

    class Status(models.TextChoices):
        OPEN = 'OPEN', 'مفتوح'
        IN_REVIEW = 'IN_REVIEW', 'قيد المراجعة'
        RESOLVED = 'RESOLVED', 'تم الحل'

    category = models.CharField(
        max_length=20,
        choices=Category.choices,
        default=Category.MALFUNCTION,
        db_index=True,
        verbose_name="التصنيف",
    )
    work_line = models.ForeignKey(
        WorkLine,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='worker_notes',
        verbose_name="خط العمل",
    )
    content = models.TextField(verbose_name="محتوى البلاغ")
    image = models.ImageField(upload_to='notes/', null=True, blank=True, verbose_name="صورة مرفقة")
    is_anonymous = models.BooleanField(default=False, verbose_name="بلاغ مجهول الهوية")
    author = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='worker_notes',
        verbose_name="المرسل",
    )
    status = models.CharField(
        max_length=20,
        choices=Status.choices,
        default=Status.OPEN,
        db_index=True,
        verbose_name="الحالة",
    )

    class Meta:
        verbose_name = "بلاغ / ملاحظة عامل"
        verbose_name_plural = "بلاغات وملاحظات العمال (Worker Notes)"
        ordering = ['-created_at']

    def save(self, *args, **kwargs):
        if self.pk:
            was_anonymous = (
                WorkerNote.objects.filter(pk=self.pk)
                .values_list('is_anonymous', flat=True)
                .first()
            )
            if was_anonymous:
                self.is_anonymous = True
        super().save(*args, **kwargs)

    def __str__(self):
        return f"[{self.category}] {self.content[:40]}"


class Announcement(TenantModel):
    """التعميمات الإدارية وبلاغات الطوارئ داخل المنشأة."""

    title = models.CharField(max_length=200, verbose_name="عنوان التعميم")
    content = models.TextField(verbose_name="نص التعميم")
    target_department = models.ForeignKey(
        Department,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='announcements',
        verbose_name="القسم المستهدف (اختياري)",
    )
    is_emergency = models.BooleanField(default=False, db_index=True, verbose_name="إعلان طوارئ")
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='tenant_announcements',
        verbose_name="أنشئ بواسطة",
    )

    class Meta:
        verbose_name = "تعميم داخلي"
        verbose_name_plural = "التعميمات والإعلانات (Announcements)"
        ordering = ['-created_at']

    def __str__(self):
        return self.title


class Notification(TenantModel):
    """إشعارات المستخدمين داخل المنشأة."""

    class Priority(models.TextChoices):
        LOW = 'LOW', 'منخفضة'
        NORMAL = 'NORMAL', 'عادية'
        HIGH = 'HIGH', 'عالية'
        CRITICAL = 'CRITICAL', 'حرجة (طوارئ)'

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='notifications',
        verbose_name="المستخدم",
    )
    title = models.CharField(max_length=200, verbose_name="العنوان")
    message = models.TextField(verbose_name="الرسالة")
    priority = models.CharField(
        max_length=15,
        choices=Priority.choices,
        default=Priority.NORMAL,
        verbose_name="الأولوية",
    )
    category = models.CharField(max_length=50, default='GENERAL', verbose_name="التصنيف")
    payload = models.JSONField(default=dict, blank=True, verbose_name="بيانات إضافية")
    is_read = models.BooleanField(default=False, db_index=True, verbose_name="مقروء")
    read_at = models.DateTimeField(null=True, blank=True, verbose_name="وقت القراءة")

    class Meta:
        verbose_name = "إشعار"
        verbose_name_plural = "الإشعارات (Notifications)"
        ordering = ['-created_at']

    def __str__(self):
        return f"{self.title} -> {self.user}"


class DeviceFCMToken(TenantModel):
    """تسجيل رموز الأجهزة لاستقبال إشعارات FCM الفورية."""

    class Platform(models.TextChoices):
        ANDROID = 'ANDROID', 'Android'
        IOS = 'IOS', 'iOS'
        WEB = 'WEB', 'Web'

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='fcm_tokens',
        verbose_name="المستخدم",
    )
    token = models.CharField(max_length=255, verbose_name="FCM Token")
    platform = models.CharField(
        max_length=15,
        choices=Platform.choices,
        default=Platform.ANDROID,
        verbose_name="المنصة",
    )
    is_active = models.BooleanField(default=True, verbose_name="نشط")

    class Meta:
        verbose_name = "جهاز FCM"
        verbose_name_plural = "أجهزة FCM المسجلة"
        constraints = [
            models.UniqueConstraint(
                fields=['organization', 'user', 'token'],
                name='uq_fcm_org_user_token',
            ),
        ]

    def __str__(self):
        return f"{self.user} ({self.platform})"
