from django.urls import include, path

urlpatterns = [
    path('iot/', include('apps.iot_safety.urls', namespace='iot_safety')),
    path('', include('apps.requests_tasks.urls', namespace='requests_tasks')),
    path('comms/', include('apps.comms.urls', namespace='comms')),
    path('tenant-admin/', include('apps.tenant_audit.urls', namespace='tenant_audit')),
]
