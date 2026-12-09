from datetime import timedelta

from celery import shared_task
from django.utils import timezone

from apps.iot_safety.models import SafetyAlert, VestAssignment
from apps.iot_safety.services import _create_safety_alert, get_or_create_thresholds
from apps.owner_fleet.models import EdgeGateway, SmartVest


@shared_task(name='apps.iot_safety.tasks.monitor_gateways_and_batteries')
def monitor_gateways_and_batteries(now=None):
    """
    مهمة مراقبة دورية كل 3 دقائق:
    - فحص انقطاع البوابات (EdgeGateway.last_heartbeat_at)
    - فحص انخفاض بطارية السترات (SmartVest.battery_health_pct < battery_low_pct)
    وتوليد SafetyAlert وبثه على WebSocket.
    """
    now = now or timezone.now()
    alerts_created = 0

    gateways = EdgeGateway.objects.select_related('organization').filter(
        organization__isnull=False,
    ).exclude(status__in=[EdgeGateway.Status.IN_STOCK, EdgeGateway.Status.MAINTENANCE])

    for gw in gateways:
        thresholds = get_or_create_thresholds(gw.organization)
        cutoff = now - timedelta(minutes=thresholds.gateway_offline_minutes)
        if gw.last_heartbeat_at and gw.last_heartbeat_at < cutoff:
            if gw.status != EdgeGateway.Status.OFFLINE:
                gw.status = EdgeGateway.Status.OFFLINE
                gw.save(update_fields=['status', 'updated_at'])

            has_open = SafetyAlert.objects.filter(
                organization=gw.organization,
                alert_type=SafetyAlert.AlertType.GATEWAY_OFFLINE,
                status__in=[SafetyAlert.Status.OPEN, SafetyAlert.Status.ACKNOWLEDGED],
                resolution_notes__icontains=gw.gateway_uid,
            ).exists()
            if not has_open:
                alert = _create_safety_alert(
                    organization=gw.organization,
                    vest=None,
                    worker=None,
                    alert_type=SafetyAlert.AlertType.GATEWAY_OFFLINE,
                    severity=SafetyAlert.Severity.CRITICAL,
                    location=None,
                    emit_fcm=True,
                )
                alert.resolution_notes = f"Gateway {gw.gateway_uid} offline"
                alert.save(update_fields=['resolution_notes'])
                alerts_created += 1

    vests = SmartVest.objects.select_related('organization').filter(
        organization__isnull=False,
        status__in=[SmartVest.Status.ACTIVE, SmartVest.Status.ASSIGNED],
    )
    for vest in vests:
        thresholds = get_or_create_thresholds(vest.organization)
        if vest.battery_health_pct < thresholds.battery_low_pct:
            has_open = SafetyAlert.objects.filter(
                organization=vest.organization,
                vest=vest,
                alert_type=SafetyAlert.AlertType.LOW_BATTERY,
                status__in=[SafetyAlert.Status.OPEN, SafetyAlert.Status.ACKNOWLEDGED],
            ).exists()
            if not has_open:
                assignment = VestAssignment.objects.select_related('worker').filter(
                    organization=vest.organization,
                    vest=vest,
                    is_active=True,
                ).first()
                _create_safety_alert(
                    organization=vest.organization,
                    vest=vest,
                    worker=assignment.worker if assignment else None,
                    alert_type=SafetyAlert.AlertType.LOW_BATTERY,
                    severity=SafetyAlert.Severity.WARNING,
                    location=None,
                )
                alerts_created += 1

    return {'alerts_created': alerts_created}
