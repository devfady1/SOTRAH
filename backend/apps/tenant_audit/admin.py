from django.contrib import admin

from apps.tenant_audit.models import TenantAuditLog


@admin.register(TenantAuditLog)
class TenantAuditLogAdmin(admin.ModelAdmin):
    list_display = ('action', 'module', 'target_type', 'target_label', 'actor', 'organization', 'created_at')
    list_filter = ('organization', 'module', 'action')
    search_fields = ('target_label', 'actor__email')
