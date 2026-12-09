from decimal import Decimal
from django.dispatch import receiver

from apps.core.signals import employee_request_approved
from apps.payroll.models import FinancialAdjustment


@receiver(employee_request_approved)
def handle_loan_request_approved(sender, employee_request=None, **kwargs):
    """
    عند الاعتماد النهائي لطلب سلفة (LOAN) من BE-2،
    يتم إنشاء تسوية مالية تلقائياً في FinancialAdjustment.
    """
    if not employee_request or employee_request.request_type != 'LOAN':
        return
    if not employee_request.amount or Decimal(employee_request.amount) <= 0:
        return

    source_ref = f"REQ:{employee_request.id}"
    FinancialAdjustment.objects.get_or_create(
        organization=employee_request.organization,
        source_reference=source_ref,
        defaults={
            'worker': employee_request.worker,
            'adjustment_type': FinancialAdjustment.AdjustmentType.LOAN,
            'amount': employee_request.amount,
            'date': employee_request.start_date,
            'reason': f"سلفة معتمدة: {employee_request.reason or 'طلب سلفة'}",
            'created_by': employee_request.final_approved_by,
            'is_approved': True,
        },
    )
