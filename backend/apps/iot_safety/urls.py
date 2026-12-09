from django.urls import path

from apps.iot_safety.views import (
    AssignVestWorkerView,
    BindQRVestView,
    EmergencyBroadcastView,
    SafetyAlertAcknowledgeView,
    SafetyAlertListView,
    SafetyAlertResolveView,
    SafetyOverviewView,
    SOSIngestView,
    TelemetryIngestView,
    TenantGatewayListView,
    TenantVestListView,
    VitalThresholdsView,
    WorkerTelemetryHistoryView,
)

app_name = 'iot_safety'

urlpatterns = [
    path('telemetry/', TelemetryIngestView.as_view(), name='telemetry_ingest'),
    path('sos/', SOSIngestView.as_view(), name='sos_ingest'),
    path('vests/', TenantVestListView.as_view(), name='vests_list'),
    path('vests/bind-qr/', BindQRVestView.as_view(), name='vest_bind_qr'),
    path('vests/<uuid:vest_id>/assign-worker/', AssignVestWorkerView.as_view(), name='vest_assign_worker'),
    path('gateways/', TenantGatewayListView.as_view(), name='gateways_list'),
    path('thresholds/', VitalThresholdsView.as_view(), name='vital_thresholds'),
    path('alerts/', SafetyAlertListView.as_view(), name='alerts_list'),
    path('alerts/<uuid:pk>/acknowledge/', SafetyAlertAcknowledgeView.as_view(), name='alert_acknowledge'),
    path('alerts/<uuid:pk>/resolve/', SafetyAlertResolveView.as_view(), name='alert_resolve'),
    path('workers/<uuid:worker_id>/telemetry-history/', WorkerTelemetryHistoryView.as_view(), name='worker_telemetry_history'),
    path('emergency-broadcast/', EmergencyBroadcastView.as_view(), name='emergency_broadcast'),
    path('overview/safety/', SafetyOverviewView.as_view(), name='safety_overview'),
]
