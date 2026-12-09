from datetime import timedelta
from decimal import Decimal

from celery import shared_task
from django.apps import apps
from django.conf import settings
from django.db import transaction
from django.utils import timezone

from apps.attendance.models import AttendanceLog
from apps.attendance.services import _shift_bounds
from apps.core.signals import attendance_violation_detected
from apps.shifts.models import WorkerSchedule


@shared_task(name='apps.attendance.tasks.detect_late_and_absent_workers')
def detect_late_and_absent_workers(now=None):
    """
    مهمة دورية كل 15 دقيقة لفحص العمال المتأخرين أو الغائبين عن ورديات اليوم:
    - تنشئ سجل AttendanceLog بالحالة المناسبة (ABSENT أو LATE)
    - تنشئ خصماً تلقائياً في FinancialAdjustment (بمعرّف source_reference لمنع التكرار)
    - تطلق إشارة attendance_violation_detected ليرسل BE-2 إشعاراً فورياً
    """
    now = now or timezone.now()
    local_now = timezone.localtime(now)
    today = local_now.date()

    schedules = WorkerSchedule.objects.select_related(
        'organization', 'worker', 'site', 'shift_template'
    ).filter(
        date=today,
        is_rest_day=False,
        shift_template__isnull=False,
    )

    flagged_count = 0
    for sched in schedules:
        shift_start, shift_end = _shift_bounds(sched)
        grace_deadline = shift_start + timedelta(minutes=sched.site.grace_period_minutes)

        if local_now <= grace_deadline:
            continue

        existing = AttendanceLog.objects.filter(
            organization=sched.organization,
            worker=sched.worker,
            date=today,
        ).first()
        if existing and existing.clock_in is not None:
            continue

        # لو انتهت الوردية أو مر أكثر من ساعتين على انتهاء فترة السماح يُسجل غياباً، وإلا تأخير
        absence_cutoff = min(shift_end, grace_deadline + timedelta(hours=2))
        violation_status = (
            AttendanceLog.Status.ABSENT
            if local_now >= absence_cutoff
            else AttendanceLog.Status.LATE
        )
        late_minutes = int((local_now - shift_start).total_seconds() // 60)

        if existing and existing.status == violation_status:
            continue

        with transaction.atomic():
            if existing:
                existing.status = violation_status
                existing.late_minutes = late_minutes
                existing.save(update_fields=['status', 'late_minutes', 'updated_at'])
                log = existing
            else:
                log = AttendanceLog.objects.create(
                    organization=sched.organization,
                    worker=sched.worker,
                    schedule=sched,
                    date=today,
                    late_minutes=late_minutes,
                    status=violation_status,
                )

            if apps.is_installed('apps.payroll'):
                from apps.payroll.models import FinancialAdjustment

                adj_type = (
                    FinancialAdjustment.AdjustmentType.ABSENCE
                    if violation_status == AttendanceLog.Status.ABSENT
                    else FinancialAdjustment.AdjustmentType.LATE
                )
                source_ref = f"ATT:{sched.id}:{adj_type}"
                if not FinancialAdjustment.objects.filter(
                    organization=sched.organization,
                    source_reference=source_ref,
                ).exists():
                    amount = (
                        Decimal(getattr(settings, 'ATTENDANCE_ABSENCE_PENALTY_AMOUNT', '150.00'))
                        if adj_type == 'ABSENCE'
                        else Decimal(getattr(settings, 'ATTENDANCE_LATE_PENALTY_AMOUNT', '50.00'))
                    )
                    FinancialAdjustment.objects.create(
                        organization=sched.organization,
                        worker=sched.worker,
                        adjustment_type=adj_type,
                        amount=amount,
                        date=today,
                        reason=f"رصد آلي: {log.get_status_display()} عن وردية {sched.shift_template.name}",
                        source_reference=source_ref,
                        is_approved=True,
                    )

        attendance_violation_detected.send(
            sender=detect_late_and_absent_workers,
            organization=sched.organization,
            worker=sched.worker,
            schedule=sched,
            attendance_log=log,
            violation_type=violation_status,
        )
        flagged_count += 1

    return {'checked_date': str(today), 'flagged': flagged_count}
