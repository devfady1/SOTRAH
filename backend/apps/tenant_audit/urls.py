from django.urls import include, path
from rest_framework.routers import DefaultRouter

from apps.tenant_audit.views import TenantAuditLogListView, TenantManagerViewSet

app_name = 'tenant_audit'

router = DefaultRouter()
router.register(r'managers', TenantManagerViewSet, basename='manager')

urlpatterns = [
    path('audit-logs/', TenantAuditLogListView.as_view(), name='audit_logs'),
    path('', include(router.urls)),
]
