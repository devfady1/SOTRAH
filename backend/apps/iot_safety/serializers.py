from rest_framework import serializers

from apps.iot_safety.models import SafetyAlert, VestAssignment, VestTelemetry, VitalThresholds
from apps.owner_fleet.models import EdgeGateway, SmartVest


class VitalThresholdsSerializer(serializers.ModelSerializer):
    class Meta:
        model = VitalThresholds
        fields = [
            'id',
            'organization',
            'hr_min',
            'hr_max',
            'rr_min',
            'rr_max',
            'temp_max',
            'battery_low_pct',
            'gateway_offline_minutes',
            'created_at',
            'updated_at',
        ]
        read_only_fields = ['id', 'organization', 'created_at', 'updated_at']


class TelemetryIngestSerializer(serializers.Serializer):
    serial_number = serializers.CharField(max_length=64)
    gateway_uid = serializers.CharField(max_length=64, required=False, allow_blank=True, default='')
    lat = serializers.FloatField(min_value=-90.0, max_value=90.0, required=False, allow_null=True)
    lng = serializers.FloatField(min_value=-180.0, max_value=180.0, required=False, allow_null=True)
    heart_rate = serializers.IntegerField(min_value=20, max_value=260)
    respiration_rate = serializers.IntegerField(min_value=4, max_value=80)
    bp_est = serializers.CharField(max_length=20, required=False, allow_blank=True, default='')
    temp = serializers.DecimalField(max_digits=4, decimal_places=1)
    activity_state = serializers.ChoiceField(
        choices=VestTelemetry.ActivityState.choices,
        default=VestTelemetry.ActivityState.ACTIVE,
    )
    is_fall = serializers.BooleanField(default=False)
    battery = serializers.IntegerField(min_value=0, max_value=100)
    timestamp = serializers.DateTimeField(required=False)


class SOSAlertIngestSerializer(serializers.Serializer):
    serial_number = serializers.CharField(max_length=64, required=False, allow_blank=True, default='')
    gateway_uid = serializers.CharField(max_length=64, required=False, allow_blank=True, default='')
    event_type = serializers.ChoiceField(
        choices=[SafetyAlert.AlertType.MANUAL_SOS, SafetyAlert.AlertType.FALL_DETECTED],
        default=SafetyAlert.AlertType.MANUAL_SOS,
    )
    lat = serializers.FloatField(min_value=-90.0, max_value=90.0, required=False, allow_null=True)
    lng = serializers.FloatField(min_value=-180.0, max_value=180.0, required=False, allow_null=True)


class AssignVestSerializer(serializers.Serializer):
    worker_id = serializers.UUIDField()


class BindQRSerializer(serializers.Serializer):
    serial_number = serializers.CharField(max_length=64)
    worker_id = serializers.UUIDField(required=False)


class TenantSmartVestSerializer(serializers.ModelSerializer):
    assigned_worker = serializers.SerializerMethodField()

    class Meta:
        model = SmartVest
        fields = [
            'id',
            'serial_number',
            'mac_address',
            'hardware_revision',
            'firmware_version',
            'status',
            'battery_health_pct',
            'last_seen_at',
            'assigned_at',
            'assigned_worker',
        ]

    def get_assigned_worker(self, obj):
        active = obj.assignments.select_related('worker').filter(is_active=True).first()
        if not active:
            return None
        return {
            'id': str(active.worker_id),
            'name': active.worker.get_full_name() or active.worker.email,
            'assigned_at': active.assigned_at.isoformat(),
        }


class TenantEdgeGatewaySerializer(serializers.ModelSerializer):
    class Meta:
        model = EdgeGateway
        fields = [
            'id',
            'gateway_uid',
            'model_name',
            'firmware_version',
            'status',
            'last_heartbeat_at',
            'ip_address',
        ]


class VestTelemetrySerializer(serializers.ModelSerializer):
    vest_serial = serializers.CharField(source='vest.serial_number', read_only=True)

    class Meta:
        model = VestTelemetry
        fields = [
            'id',
            'vest',
            'vest_serial',
            'worker',
            'location',
            'heart_rate',
            'respiration_rate',
            'bp_est',
            'temp',
            'activity_state',
            'is_fall',
            'battery',
            'timestamp',
        ]


class SafetyAlertSerializer(serializers.ModelSerializer):
    vest_serial = serializers.CharField(source='vest.serial_number', read_only=True)
    worker_name = serializers.SerializerMethodField()
    alert_type_display = serializers.CharField(source='get_alert_type_display', read_only=True)
    severity_display = serializers.CharField(source='get_severity_display', read_only=True)
    status_display = serializers.CharField(source='get_status_display', read_only=True)

    class Meta:
        model = SafetyAlert
        fields = [
            'id',
            'organization',
            'vest',
            'vest_serial',
            'worker',
            'worker_name',
            'alert_type',
            'alert_type_display',
            'severity',
            'severity_display',
            'location',
            'status',
            'status_display',
            'acknowledged_by',
            'acknowledged_at',
            'resolved_by',
            'resolved_at',
            'response_time_sec',
            'resolution_notes',
            'created_at',
        ]

    def get_worker_name(self, obj):
        if not obj.worker:
            return None
        return obj.worker.get_full_name() or obj.worker.email


class ResolveAlertSerializer(serializers.Serializer):
    resolution_notes = serializers.CharField(required=False, allow_blank=True, default='')
    is_false_alarm = serializers.BooleanField(default=False)


class EmergencyBroadcastSerializer(serializers.Serializer):
    site_id = serializers.UUIDField(required=False, allow_null=True)
    title = serializers.CharField(max_length=200)
    message = serializers.CharField()
    buzzer_pattern = serializers.CharField(required=False, default='URGENT_PULSE')
