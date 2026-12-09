from django.db import transaction
from django.dispatch import receiver

from apps.core.signals import employee_request_approved
from apps.shifts.models import WorkerSchedule


@receiver(employee_request_approved)
def handle_shift_swap_approved(sender, employee_request=None, **kwargs):
    """
    عند اعتماد طلب تبديل شيفت (SHIFT_SWAP) من BE-2،
    يتم تبديل جدولي العمل في تاريخ start_date بين العاملين تلقائياً.
    """
    if not employee_request or employee_request.request_type != 'SHIFT_SWAP':
        return
    if not employee_request.swap_with_id:
        return

    org = employee_request.organization
    target_date = employee_request.start_date
    worker_a = employee_request.worker
    worker_b = employee_request.swap_with

    with transaction.atomic():
        sched_a = WorkerSchedule.objects.filter(organization=org, worker=worker_a, date=target_date).first()
        sched_b = WorkerSchedule.objects.filter(organization=org, worker=worker_b, date=target_date).first()

        if sched_a and sched_b:
            a_vals = (sched_a.site_id, sched_a.work_line_id, sched_a.shift_template_id, sched_a.is_rest_day)
            b_vals = (sched_b.site_id, sched_b.work_line_id, sched_b.shift_template_id, sched_b.is_rest_day)

            sched_a.site_id, sched_a.work_line_id, sched_a.shift_template_id, sched_a.is_rest_day = b_vals
            sched_b.site_id, sched_b.work_line_id, sched_b.shift_template_id, sched_b.is_rest_day = a_vals
            sched_a.save(update_fields=['site', 'work_line', 'shift_template', 'is_rest_day', 'updated_at'])
            sched_b.save(update_fields=['site', 'work_line', 'shift_template', 'is_rest_day', 'updated_at'])
        elif sched_a and not sched_b:
            sched_a.worker = worker_b
            sched_a.save(update_fields=['worker', 'updated_at'])
        elif sched_b and not sched_a:
            sched_b.worker = worker_a
            sched_b.save(update_fields=['worker', 'updated_at'])
