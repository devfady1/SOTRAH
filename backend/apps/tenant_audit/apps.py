from django.apps import AppConfig


class TenantAuditConfig(AppConfig):
    default_auto_field = 'django.db.models.BigAutoField'
    name = 'apps.tenant_audit'
    verbose_name = 'سجل التدقيق الداخلي وإعدادات المديرين'
