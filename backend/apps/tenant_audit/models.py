from django.conf import settings
from django.db import models

from apps.core.tenant_mixins import TenantModel


class TenantAuditLog(TenantModel):
    """سجل التدقيق الداخلي للعمليات الحساسة داخل المنشأة."""

    actor = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='tenant_audit_logs',
        verbose_name="المنفذ",
    )
    action = models.CharField(max_length=80, db_index=True, verbose_name="الإجراء")
    module = models.CharField(max_length=50, db_index=True, verbose_name="الوحدة")
    target_type = models.CharField(max_length=60, verbose_name="نوع الهدف")
    target_id = models.CharField(max_length=64, blank=True, default='', verbose_name="معرف الهدف")
    target_label = models.CharField(max_length=200, blank=True, default='', verbose_name="وصف الهدف")
    metadata = models.JSONField(default=dict, blank=True, verbose_name="بيانات إضافية")
    ip_address = models.GenericIPAddressField(null=True, blank=True, verbose_name="عنوان IP")

    class Meta:
        verbose_name = "سجل تدقيق منشأة"
        verbose_name_plural = "سجلات تدقيق المنشأة (Tenant Audit Logs)"
        ordering = ['-created_at']
        indexes = [
            models.Index(fields=['organization', 'created_at'], name='idx_taudit_org_created'),
        ]

    def __str__(self):
        return f"[{self.module}:{self.action}] {self.target_label}"
