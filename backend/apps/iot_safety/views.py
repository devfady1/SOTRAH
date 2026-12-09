from django.apps import apps
from django.shortcuts import get_object_or_404
from rest_framework import generics, permissions, status, views
from rest_framework.exceptions import PermissionDenied
from rest_framework.response import Response

from apps.accounts.models import User
from apps.accounts.permissions import (
    IsSafetyOrMedical,
    IsSupervisorOrAbove,
    IsTenantUser,
    normalize_role,
)
from apps.core.tenant_mixins import TenantScopedViewMixin
from apps.iot_safety.models import SafetyAlert, VestAssignment, VestTelemetry
from apps.iot_safety.mqtt_service import publish_emergency_broadcast
from apps.iot_safety.permissions import IsAuthenticatedUserOrIoTDevice
from apps.iot_safety.serializers import (
    AssignVestSerializer,
    BindQRSerializer,
    EmergencyBroadcastSerializer,
    ResolveAlertSerializer,
    SafetyAlertSerializer,
    SOSAlertIngestSerializer,
    TelemetryIngestSerializer,
    TenantEdgeGatewaySerializer,
    TenantSmartVestSerializer,
    VestTelemetrySerializer,
    VitalThresholdsSerializer,
)
from apps.iot_safety.services import (
    acknowledge_alert,
    assign_vest_to_worker,
    build_safety_overview,
    get_or_create_thresholds,
    ingest_telemetry,
    resolve_alert,
    trigger_sos,
)
from apps.owner_fleet.models import EdgeGateway, SmartVest


class TelemetryIngestView(views.APIView):
    """
    POST /api/v1/iot/telemetry/
    يستقبل حزمة Telemetry من السترة أو البوابة.
    """
    permission_classes = [IsAuthenticatedUserOrIoTDevice]

    def post(self, request):
        serializer = TelemetryIngestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        req_org = None
        if request.user and request.user.is_authenticated and getattr(request.user, 'organization_id', None):
            req_org = request.user.organization

        result = ingest_telemetry(serializer.validated_data, organization=req_org)
        return Response(
            {
                'success': True,
                'telemetry_id': str(result['telemetry'].id),
                'semantic_status': result['semantic_status'],
                'alerts_triggered': len(result['alerts']),
            },
            status=status.HTTP_201_CREATED,
        )


class SOSIngestView(views.APIView):
    """
    POST /api/v1/iot/sos/
    استغاثة طوارئ فورية من السترة أو تطبيق Flutter.
    """
    permission_classes = [IsAuthenticatedUserOrIoTDevice]

    def post(self, request):
        serializer = SOSAlertIngestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        alert = trigger_sos(serializer.validated_data, requesting_user=request.user)
        return Response(
            {
                'success': True,
                'message': 'تم إطلاق تنبيه الطوارئ (SOS) بنجاح.',
                'alert': SafetyAlertSerializer(alert).data,
            },
            status=status.HTTP_201_CREATED,
        )


class TenantVestListView(TenantScopedViewMixin, generics.ListAPIView):
    """GET /api/v1/iot/vests/"""
    permission_classes = [IsTenantUser]
    queryset = SmartVest.objects.prefetch_related('assignments__worker')
    serializer_class = TenantSmartVestSerializer

    def get_queryset(self):
        org = self.get_tenant_organization()
        qs = SmartVest.objects.prefetch_related('assignments__worker').filter(organization=org)
        if self.request.query_params.get('status'):
            qs = qs.filter(status=self.request.query_params['status'])
        return qs


class AssignVestWorkerView(TenantScopedViewMixin, views.APIView):
    """POST /api/v1/iot/vests/{vest_id}/assign-worker/"""
    permission_classes = [IsSupervisorOrAbove]

    def post(self, request, vest_id):
        org = self.get_tenant_organization()
        vest = get_object_or_404(SmartVest, id=vest_id, organization=org)
        serializer = AssignVestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        worker = get_object_or_404(User, id=serializer.validated_data['worker_id'], organization=org)
        assignment = assign_vest_to_worker(
            organization=org,
            vest=vest,
            worker=worker,
            assigned_by=request.user,
        )
        return Response({
            'success': True,
            'message': 'تم ربط السترة بالعامل بنجاح.',
            'assignment_id': str(assignment.id),
            'vest_serial': vest.serial_number,
            'worker_id': str(worker.id),
        })


class BindQRVestView(TenantScopedViewMixin, views.APIView):
    """POST /api/v1/iot/vests/bind-qr/ — مسح QR من تطبيق العامل أو المشرف."""
    permission_classes = [IsTenantUser]

    def post(self, request):
        org = self.get_tenant_organization()
        serializer = BindQRSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        vest = get_object_or_404(
            SmartVest,
            serial_number=serializer.validated_data['serial_number'].strip(),
            organization=org,
        )
        worker_id = serializer.validated_data.get('worker_id')
        if worker_id and str(worker_id) != str(request.user.id):
            role = normalize_role(request.user.role)
            if role not in {
                User.Role.FACTORY_OWNER,
                User.Role.MANAGER,
                User.Role.SAFETY_MEDICAL,
                User.Role.SUPERVISOR,
            }:
                raise PermissionDenied("لا يمكنك ربط سترة لعامل آخر.")
            worker = get_object_or_404(User, id=worker_id, organization=org)
        else:
            worker = request.user

        assignment = assign_vest_to_worker(
            organization=org,
            vest=vest,
            worker=worker,
            assigned_by=request.user,
        )
        return Response({
            'success': True,
            'message': 'تم ربط السترة عبر QR بنجاح.',
            'assignment_id': str(assignment.id),
            'vest_serial': vest.serial_number,
            'worker_id': str(worker.id),
        })


class TenantGatewayListView(TenantScopedViewMixin, generics.ListAPIView):
    """GET /api/v1/iot/gateways/"""
    permission_classes = [IsTenantUser]
    queryset = EdgeGateway.objects.all()
    serializer_class = TenantEdgeGatewaySerializer

    def get_queryset(self):
        org = self.get_tenant_organization()
        return EdgeGateway.objects.filter(organization=org)


class VitalThresholdsView(TenantScopedViewMixin, views.APIView):
    """GET/PUT/PATCH /api/v1/iot/thresholds/"""

    def get_permissions(self):
        if self.request.method in permissions.SAFE_METHODS:
            return [IsTenantUser()]
        return [IsSafetyOrMedical()]

    def get(self, request):
        org = self.get_tenant_organization()
        thresholds = get_or_create_thresholds(org)
        return Response({'success': True, 'thresholds': VitalThresholdsSerializer(thresholds).data})

    def _update(self, request, partial=False):
        org = self.get_tenant_organization()
        thresholds = get_or_create_thresholds(org)
        serializer = VitalThresholdsSerializer(thresholds, data=request.data, partial=partial)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        if apps.is_installed('apps.tenant_audit'):
            from apps.tenant_audit.services import log_tenant_action

            log_tenant_action(
                organization=org,
                actor=request.user,
                action='VITAL_THRESHOLDS_UPDATED',
                module='iot_safety',
                target_type='VitalThresholds',
                target_id=thresholds.id,
                target_label=org.name,
                metadata=serializer.data,
                request=request,
            )
        return Response({'success': True, 'thresholds': serializer.data})

    def put(self, request):
        return self._update(request, partial=False)

    def patch(self, request):
        return self._update(request, partial=True)


class SafetyAlertListView(TenantScopedViewMixin, generics.ListAPIView):
    """GET /api/v1/iot/alerts/"""
    permission_classes = [IsTenantUser]
    queryset = SafetyAlert.objects.select_related('vest', 'worker', 'acknowledged_by', 'resolved_by')
    serializer_class = SafetyAlertSerializer

    def get_queryset(self):
        qs = super().get_queryset()
        user = self.request.user
        if normalize_role(user.role) == User.Role.WORKER:
            qs = qs.filter(worker=user)
        params = self.request.query_params
        if params.get('status'):
            qs = qs.filter(status=params['status'])
        if params.get('severity'):
            qs = qs.filter(severity=params['severity'])
        if params.get('alert_type'):
            qs = qs.filter(alert_type=params['alert_type'])
        return qs


class SafetyAlertAcknowledgeView(TenantScopedViewMixin, views.APIView):
    """POST /api/v1/iot/alerts/{id}/acknowledge/"""
    permission_classes = [IsSupervisorOrAbove]

    def post(self, request, pk):
        org = self.get_tenant_organization()
        alert = get_object_or_404(SafetyAlert, id=pk, organization=org)
        alert = acknowledge_alert(alert, request.user, request=request)
        return Response({'success': True, 'alert': SafetyAlertSerializer(alert).data})


class SafetyAlertResolveView(TenantScopedViewMixin, views.APIView):
    """POST /api/v1/iot/alerts/{id}/resolve/"""
    permission_classes = [IsSupervisorOrAbove]

    def post(self, request, pk):
        org = self.get_tenant_organization()
        alert = get_object_or_404(SafetyAlert, id=pk, organization=org)
        serializer = ResolveAlertSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        alert = resolve_alert(
            alert,
            request.user,
            resolution_notes=serializer.validated_data.get('resolution_notes', ''),
            is_false_alarm=serializer.validated_data.get('is_false_alarm', False),
            request=request,
        )
        return Response({'success': True, 'alert': SafetyAlertSerializer(alert).data})


class WorkerTelemetryHistoryView(TenantScopedViewMixin, generics.ListAPIView):
    """GET /api/v1/iot/workers/{worker_id}/telemetry-history/"""
    permission_classes = [IsTenantUser]
    queryset = VestTelemetry.objects.select_related('vest')
    serializer_class = VestTelemetrySerializer

    def get_queryset(self):
        org = self.get_tenant_organization()
        worker_id = self.kwargs['worker_id']
        if normalize_role(self.request.user.role) == User.Role.WORKER and str(self.request.user.id) != str(worker_id):
            raise PermissionDenied("لا يمكنك عرض القراءات الحيوية لعامل آخر.")
        return VestTelemetry.objects.select_related('vest').filter(organization=org, worker_id=worker_id)


class EmergencyBroadcastView(TenantScopedViewMixin, views.APIView):
    """
    POST /api/v1/iot/emergency-broadcast/
    متاح لـ FACTORY_OWNER و SAFETY_MEDICAL — ينشئ إعلان طوارئ ويبث أمر MQTT للسترات.
    """
    permission_classes = [IsSafetyOrMedical]

    def post(self, request):
        org = self.get_tenant_organization()
        serializer = EmergencyBroadcastSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        site_id = serializer.validated_data.get('site_id') or 'all'
        title = serializer.validated_data['title']
        message = serializer.validated_data['message']
        buzzer_pattern = serializer.validated_data['buzzer_pattern']

        announcement_id = None
        if apps.is_installed('apps.comms'):
            from apps.comms.models import Announcement

            ann = Announcement.objects.create(
                organization=org,
                title=title,
                content=message,
                is_emergency=True,
                created_by=request.user,
            )
            announcement_id = str(ann.id)

        mqtt_result = publish_emergency_broadcast(
            org.id,
            site_id,
            {
                'command': 'EMERGENCY_ALERT',
                'title': title,
                'message': message,
                'buzzer_pattern': buzzer_pattern,
            },
        )

        if apps.is_installed('apps.tenant_audit'):
            from apps.tenant_audit.services import log_tenant_action

            log_tenant_action(
                organization=org,
                actor=request.user,
                action='EMERGENCY_BROADCAST_SENT',
                module='iot_safety',
                target_type='Site',
                target_id=str(site_id),
                target_label=title,
                metadata={'mqtt': mqtt_result, 'announcement_id': announcement_id},
                request=request,
            )

        return Response(
            {
                'success': True,
                'announcement_id': announcement_id,
                'mqtt': mqtt_result,
            },
            status=status.HTTP_201_CREATED,
        )


class SafetyOverviewView(TenantScopedViewMixin, views.APIView):
    """GET /api/v1/iot/overview/safety/"""
    permission_classes = [IsSupervisorOrAbove]

    def get(self, request):
        org = self.get_tenant_organization()
        return Response({'success': True, 'overview': build_safety_overview(org)})
