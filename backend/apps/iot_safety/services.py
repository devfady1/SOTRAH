from datetime import timedelta
from decimal import Decimal

from asgiref.sync import async_to_sync
from channels.layers import get_channel_layer
from django.apps import apps
from django.db import transaction
from django.utils import timezone
from rest_framework.exceptions import ValidationError

from apps.core.geo import make_point_geojson
from apps.core.signals import safety_alert_created
from apps.iot_safety.fcm_service import send_push_to_organization_safety
from apps.iot_safety.models import SafetyAlert, VestAssignment, VestTelemetry, VitalThresholds
from apps.owner_fleet.models import EdgeGateway, SmartVest


def get_or_create_thresholds(organization) -> VitalThresholds:
    thresholds, _ = VitalThresholds.objects.get_or_create(organization=organization)
    return thresholds


def _broadcast_ws(group_name: str, event_type: str, payload: dict):
    try:
        channel_layer = get_channel_layer()
        if channel_layer is not None:
            async_to_sync(channel_layer.group_send)(
                group_name,
                {'type': event_type, 'payload': payload},
            )
    except Exception:
        pass


def _audit_iot(organization, actor, action, target_type, target_id, target_label, metadata=None, request=None):
    if apps.is_installed('apps.tenant_audit'):
        from apps.tenant_audit.services import log_tenant_action

        log_tenant_action(
            organization=organization,
            actor=actor,
            action=action,
            module='iot_safety',
            target_type=target_type,
            target_id=target_id,
            target_label=target_label,
            metadata=metadata,
            request=request,
        )


def _create_safety_alert(*, organization, vest, worker, alert_type, severity, location, emit_fcm=False):
    alert = SafetyAlert.objects.create(
        organization=organization,
        vest=vest,
        worker=worker,
        alert_type=alert_type,
        severity=severity,
        location=location,
    )
    payload = {
        'id': str(alert.id),
        'alert_type': alert.alert_type,
        'severity': alert.severity,
        'status': alert.status,
        'vest_serial': vest.serial_number if vest else None,
        'worker_id': str(worker.id) if worker else None,
        'worker_name': (worker.get_full_name() or worker.email) if worker else None,
        'location': location,
        'created_at': alert.created_at.isoformat(),
    }
    _broadcast_ws(f"alerts_{organization.id}", 'safety_alert_event', payload)
    safety_alert_created.send(sender=_create_safety_alert, organization=organization, alert=alert)
    if emit_fcm or severity == SafetyAlert.Severity.CRITICAL:
        send_push_to_organization_safety(
            organization,
            title=f"طوارئ سُترة: {alert.get_alert_type_display()}",
            body=f"تنبيه {severity} - السترة {vest.serial_number if vest else ''}",
            data={'alert_id': str(alert.id), 'alert_type': alert.alert_type},
        )
    return alert


def assign_vest_to_worker(*, organization, vest: SmartVest, worker, assigned_by=None) -> VestAssignment:
    if vest.organization_id != organization.id:
        raise ValidationError({'vest': 'السترة غير مخصصة لهذه المنشأة.'})
    if worker.organization_id != organization.id:
        raise ValidationError({'worker': 'العامل لا ينتمي لهذه المنشأة.'})

    now = timezone.now()
    with transaction.atomic():
        VestAssignment.objects.filter(vest=vest, is_active=True).update(
            is_active=False,
            unassigned_at=now,
        )
        VestAssignment.objects.filter(organization=organization, worker=worker, is_active=True).update(
            is_active=False,
            unassigned_at=now,
        )
        assignment = VestAssignment.objects.create(
            organization=organization,
            vest=vest,
            worker=worker,
            assigned_by=assigned_by,
            assigned_at=now,
            is_active=True,
        )
        if vest.status in (SmartVest.Status.ASSIGNED, SmartVest.Status.IN_STOCK):
            vest.status = SmartVest.Status.ACTIVE
            vest.save(update_fields=['status', 'updated_at'])
    return assignment


def ingest_telemetry(data: dict, organization=None) -> dict:
    """
    معالجة حزمة Telemetry القادمة من HTTP أو MQTT:
    - تحديث SmartVest.last_seen_at و battery_health_pct و EdgeGateway.last_heartbeat_at
    - حفظ سجل VestTelemetry
    - فحص VitalThresholds وتوليد SafetyAlert عند التجاوز
    - بث الحالة اللحظية (GREEN/YELLOW/RED) على الخريطة الحية WebSocket
    """
    serial = data['serial_number'].strip()
    vest = SmartVest.objects.select_related('organization').filter(serial_number=serial).first()
    if not vest or not vest.organization:
        raise ValidationError({'serial_number': 'السترة غير مسجلة أو غير مخصصة لمنشأة.'})
    if organization and vest.organization_id != organization.id:
        raise ValidationError({'serial_number': 'السترة لا تتبع هذه المنشأة.'})

    org = vest.organization
    now = timezone.now()
    ts = data.get('timestamp') or now

    gateway_uid = (data.get('gateway_uid') or '').strip()
    if gateway_uid:
        EdgeGateway.objects.filter(gateway_uid=gateway_uid, organization=org).update(
            last_heartbeat_at=now,
            status=EdgeGateway.Status.ONLINE,
        )

    active_assignment = (
        VestAssignment.objects.select_related('worker')
        .filter(organization=org, vest=vest, is_active=True)
        .first()
    )
    worker = active_assignment.worker if active_assignment else None

    lat = data.get('lat')
    lng = data.get('lng')
    location = make_point_geojson(lat, lng) if (lat is not None and lng is not None) else None

    hr = int(data['heart_rate'])
    rr = int(data['respiration_rate'])
    temp = Decimal(str(data['temp']))
    battery = int(data['battery'])
    is_fall = bool(data.get('is_fall', False))
    activity_state = data.get('activity_state', VestTelemetry.ActivityState.ACTIVE)
    bp_est = data.get('bp_est', '')

    with transaction.atomic():
        telemetry = VestTelemetry.objects.create(
            organization=org,
            vest=vest,
            worker=worker,
            location=location,
            heart_rate=hr,
            respiration_rate=rr,
            bp_est=bp_est,
            temp=temp,
            activity_state=activity_state,
            is_fall=is_fall,
            battery=battery,
            timestamp=ts,
        )
        vest.last_seen_at = now
        vest.battery_health_pct = battery
        if vest.status == SmartVest.Status.ASSIGNED:
            vest.status = SmartVest.Status.ACTIVE
        vest.save(update_fields=['last_seen_at', 'battery_health_pct', 'status', 'updated_at'])

    thresholds = get_or_create_thresholds(org)
    created_alerts = []

    if is_fall or activity_state == VestTelemetry.ActivityState.FALL:
        created_alerts.append(
            _create_safety_alert(
                organization=org,
                vest=vest,
                worker=worker,
                alert_type=SafetyAlert.AlertType.FALL_DETECTED,
                severity=SafetyAlert.Severity.CRITICAL,
                location=location,
                emit_fcm=True,
            )
        )
    if hr > thresholds.hr_max:
        created_alerts.append(
            _create_safety_alert(
                organization=org,
                vest=vest,
                worker=worker,
                alert_type=SafetyAlert.AlertType.HIGH_HR,
                severity=SafetyAlert.Severity.CRITICAL if hr >= thresholds.hr_max + 20 else SafetyAlert.Severity.WARNING,
                location=location,
            )
        )
    elif hr < thresholds.hr_min:
        created_alerts.append(
            _create_safety_alert(
                organization=org,
                vest=vest,
                worker=worker,
                alert_type=SafetyAlert.AlertType.LOW_HR,
                severity=SafetyAlert.Severity.WARNING,
                location=location,
            )
        )

    if rr > thresholds.rr_max:
        created_alerts.append(
            _create_safety_alert(
                organization=org,
                vest=vest,
                worker=worker,
                alert_type=SafetyAlert.AlertType.HIGH_RR,
                severity=SafetyAlert.Severity.WARNING,
                location=location,
            )
        )

    if temp > thresholds.temp_max:
        created_alerts.append(
            _create_safety_alert(
                organization=org,
                vest=vest,
                worker=worker,
                alert_type=SafetyAlert.AlertType.HIGH_TEMP,
                severity=SafetyAlert.Severity.WARNING,
                location=location,
            )
        )

    if battery < thresholds.battery_low_pct:
        if not SafetyAlert.objects.filter(
            organization=org,
            vest=vest,
            alert_type=SafetyAlert.AlertType.LOW_BATTERY,
            status__in=[SafetyAlert.Status.OPEN, SafetyAlert.Status.ACKNOWLEDGED],
        ).exists():
            created_alerts.append(
                _create_safety_alert(
                    organization=org,
                    vest=vest,
                    worker=worker,
                    alert_type=SafetyAlert.AlertType.LOW_BATTERY,
                    severity=SafetyAlert.Severity.WARNING,
                    location=location,
                )
            )

    semantic_status = 'GREEN'
    if any(a.severity == SafetyAlert.Severity.CRITICAL for a in created_alerts):
        semantic_status = 'RED'
    elif created_alerts:
        semantic_status = 'YELLOW'

    live_map_payload = {
        'vest_id': str(vest.id),
        'serial_number': vest.serial_number,
        'worker_id': str(worker.id) if worker else None,
        'worker_name': (worker.get_full_name() or worker.email) if worker else None,
        'location': location,
        'heart_rate': hr,
        'respiration_rate': rr,
        'temp': str(temp),
        'battery': battery,
        'activity_state': activity_state,
        'semantic_status': semantic_status,
        'timestamp': telemetry.timestamp.isoformat(),
    }
    _broadcast_ws(f"live_map_{org.id}", 'live_map_update', live_map_payload)

    return {
        'telemetry': telemetry,
        'alerts': created_alerts,
        'semantic_status': semantic_status,
    }


def trigger_sos(data: dict, requesting_user=None) -> SafetyAlert:
    """استقبال استغاثة فورية SOS من السترة أو من تطبيق Flutter."""
    serial = (data.get('serial_number') or '').strip()
    vest = None
    org = getattr(requesting_user, 'organization', None) if requesting_user else None
    worker = requesting_user if (requesting_user and getattr(requesting_user, 'organization_id', None)) else None

    if serial:
        vest = SmartVest.objects.select_related('organization').filter(serial_number=serial).first()
        if not vest or not vest.organization:
            raise ValidationError({'serial_number': 'السترة غير مسجلة أو غير مخصصة لمنشأة.'})
        if org and vest.organization_id != org.id:
            raise ValidationError({'serial_number': 'السترة لا تنتمي لهذه المنشأة.'})
        org = vest.organization
        if not worker:
            assignment = VestAssignment.objects.select_related('worker').filter(
                organization=org, vest=vest, is_active=True
            ).first()
            worker = assignment.worker if assignment else None
    elif worker:
        assignment = VestAssignment.objects.select_related('vest').filter(
            organization=org, worker=worker, is_active=True
        ).first()
        vest = assignment.vest if assignment else None
    else:
        raise ValidationError('يرجى تحديد serial_number للسترة أو توثيق المستخدم.')

    lat = data.get('lat')
    lng = data.get('lng')
    location = make_point_geojson(lat, lng) if (lat is not None and lng is not None) else None

    event_type = data.get('event_type', SafetyAlert.AlertType.MANUAL_SOS)
    if event_type not in (SafetyAlert.AlertType.MANUAL_SOS, SafetyAlert.AlertType.FALL_DETECTED):
        event_type = SafetyAlert.AlertType.MANUAL_SOS

    alert = _create_safety_alert(
        organization=org,
        vest=vest,
        worker=worker,
        alert_type=event_type,
        severity=SafetyAlert.Severity.CRITICAL,
        location=location,
        emit_fcm=True,
    )

    _broadcast_ws(
        f"live_map_{org.id}",
        'live_map_update',
        {
            'vest_id': str(vest.id) if vest else None,
            'serial_number': vest.serial_number if vest else None,
            'worker_id': str(worker.id) if worker else None,
            'worker_name': (worker.get_full_name() or worker.email) if worker else None,
            'location': location,
            'semantic_status': 'RED',
            'alert_id': str(alert.id),
            'alert_type': alert.alert_type,
            'timestamp': timezone.now().isoformat(),
        },
    )
    return alert


def acknowledge_alert(alert: SafetyAlert, user, request=None) -> SafetyAlert:
    if alert.status != SafetyAlert.Status.OPEN:
        raise ValidationError("التنبيه تم استلامه أو إغلاقه بالفعل.")
    alert.status = SafetyAlert.Status.ACKNOWLEDGED
    alert.acknowledged_by = user
    alert.acknowledged_at = timezone.now()
    alert.save(update_fields=['status', 'acknowledged_by', 'acknowledged_at', 'updated_at'])
    _audit_iot(
        alert.organization,
        user,
        'SAFETY_ALERT_ACKNOWLEDGED',
        'SafetyAlert',
        alert.id,
        alert.alert_type,
        request=request,
    )
    return alert


def resolve_alert(alert: SafetyAlert, user, *, resolution_notes: str = '', is_false_alarm: bool = False, request=None) -> SafetyAlert:
    if alert.status in (SafetyAlert.Status.RESOLVED, SafetyAlert.Status.FALSE_ALARM):
        raise ValidationError("التنبيه مغلق بالفعل.")
    now = timezone.now()
    alert.status = SafetyAlert.Status.FALSE_ALARM if is_false_alarm else SafetyAlert.Status.RESOLVED
    alert.resolved_by = user
    alert.resolved_at = now
    alert.resolution_notes = resolution_notes
    alert.response_time_sec = max(0, int((now - alert.created_at).total_seconds()))
    alert.save(
        update_fields=[
            'status',
            'resolved_by',
            'resolved_at',
            'resolution_notes',
            'response_time_sec',
            'updated_at',
        ]
    )
    _audit_iot(
        alert.organization,
        user,
        'SAFETY_ALERT_RESOLVED',
        'SafetyAlert',
        alert.id,
        alert.alert_type,
        metadata={'response_time_sec': alert.response_time_sec, 'status': alert.status},
        request=request,
    )
    return alert


def build_safety_overview(organization) -> dict:
    from django.db.models import Avg

    vests = SmartVest.objects.filter(organization=organization)
    gateways = EdgeGateway.objects.filter(organization=organization)
    alerts = SafetyAlert.objects.filter(organization=organization)

    avg_resp = alerts.filter(response_time_sec__isnull=False).aggregate(avg=Avg('response_time_sec'))['avg']

    pending_requests = 0
    pending_tasks = 0
    if apps.is_installed('apps.requests_tasks'):
        from apps.requests_tasks.models import EmployeeRequest, Task

        pending_requests = EmployeeRequest.objects.filter(
            organization=organization,
            status__in=[EmployeeRequest.Status.PENDING, EmployeeRequest.Status.SUPERVISOR_APPROVED],
        ).count()
        pending_tasks = Task.objects.filter(
            organization=organization,
            status__in=[Task.Status.TODO, Task.Status.IN_PROGRESS],
        ).count()

    return {
        'vests': {
            'total': vests.count(),
            'active': vests.filter(status=SmartVest.Status.ACTIVE).count(),
            'assigned_available': vests.filter(status=SmartVest.Status.ASSIGNED).count(),
            'maintenance': vests.filter(status=SmartVest.Status.MAINTENANCE).count(),
            'low_battery': vests.filter(battery_health_pct__lt=get_or_create_thresholds(organization).battery_low_pct).count(),
        },
        'gateways': {
            'total': gateways.count(),
            'online': gateways.filter(status=EdgeGateway.Status.ONLINE).count(),
            'offline': gateways.filter(status=EdgeGateway.Status.OFFLINE).count(),
        },
        'alerts': {
            'open_sos': alerts.filter(
                status=SafetyAlert.Status.OPEN,
                alert_type__in=[SafetyAlert.AlertType.MANUAL_SOS, SafetyAlert.AlertType.FALL_DETECTED],
            ).count(),
            'open_total': alerts.filter(status__in=[SafetyAlert.Status.OPEN, SafetyAlert.Status.ACKNOWLEDGED]).count(),
            'resolved_total': alerts.filter(status=SafetyAlert.Status.RESOLVED).count(),
            'avg_response_time_sec': round(float(avg_resp), 1) if avg_resp is not None else 0.0,
        },
        'pending_requests_count': pending_requests,
        'pending_tasks_count': pending_tasks,
    }
