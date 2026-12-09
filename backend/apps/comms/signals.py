from django.dispatch import receiver

from apps.accounts.models import User
from apps.accounts.permissions import normalize_role
from apps.comms.models import Notification
from apps.core.signals import attendance_violation_detected, safety_alert_created


@receiver(attendance_violation_detected)
def notify_on_attendance_violation(sender, organization=None, worker=None, schedule=None, attendance_log=None, violation_type=None, **kwargs):
    """يستمع لإشارة BE-1 عند رصد تأخير أو غياب وينشئ إشعاراً للعامل والمشرف."""
    if not organization or not worker:
        return

    label = 'تأخير' if violation_type == 'LATE' else 'غياب'
    worker_name = worker.get_full_name() or worker.email
    Notification.objects.create(
        organization=organization,
        user=worker,
        title=f"تنبيه حضور ({label})",
        message=f"تم تسجيل حالة {label} عن وردية اليوم ({schedule.date if schedule else ''}).",
        priority=Notification.Priority.HIGH,
        category='ATTENDANCE',
        payload={
            'violation_type': violation_type,
            'attendance_log_id': str(attendance_log.id) if attendance_log else None,
        },
    )

    supervisor = schedule.work_line.supervisor if (schedule and schedule.work_line) else None
    if supervisor and supervisor.id != worker.id:
        Notification.objects.create(
            organization=organization,
            user=supervisor,
            title=f"مخالفة حضور عامل: {worker_name}",
            message=f"تم رصد {label} للعامل {worker_name}.",
            priority=Notification.Priority.NORMAL,
            category='ATTENDANCE',
            payload={
                'worker_id': str(worker.id),
                'violation_type': violation_type,
            },
        )


@receiver(safety_alert_created)
def notify_on_safety_alert(sender, organization=None, alert=None, **kwargs):
    """ينشئ إشعاراً فورياً لفريق السلامة ومدير المنشأة عند تسجيل تنبيه سلامة."""
    if not organization or not alert:
        return

    priority = (
        Notification.Priority.CRITICAL
        if alert.severity == 'CRITICAL'
        else Notification.Priority.HIGH
    )
    recipients = [
        u for u in User.objects.filter(organization=organization, is_active=True)
        if normalize_role(u.role) in {User.Role.FACTORY_OWNER, User.Role.SAFETY_MEDICAL, User.Role.SUPERVISOR}
    ]
    worker_label = (alert.worker.get_full_name() or alert.worker.email) if alert.worker else 'سترة غير مرتبطة'
    for user in recipients:
        Notification.objects.create(
            organization=organization,
            user=user,
            title=f"تنبيه سلامة: {alert.get_alert_type_display()}",
            message=f"تم رصد تنبيه {alert.alert_type} ({alert.severity}) للعامل: {worker_label}.",
            priority=priority,
            category='SAFETY',
            payload={
                'alert_id': str(alert.id),
                'alert_type': alert.alert_type,
                'severity': alert.severity,
            },
        )
