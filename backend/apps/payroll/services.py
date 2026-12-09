from decimal import Decimal
from django.apps import apps
from django.db import transaction
from django.db.models import Sum
from django.utils import timezone
from rest_framework.exceptions import ValidationError

from apps.payroll.models import FinancialAdjustment, MonthlyPayroll
from apps.workforce.models import EmployeeProfile


def is_month_closed(organization, month: int, year: int, worker=None) -> bool:
    qs = MonthlyPayroll.objects.filter(
        organization=organization,
        month=month,
        year=year,
        is_closed=True,
    )
    if worker is not None:
        qs = qs.filter(worker=worker)
    return qs.exists()


def _sum_adjustments(organization, worker, month: int, year: int, adj_type: str) -> Decimal:
    total = (
        FinancialAdjustment.objects.filter(
            organization=organization,
            worker=worker,
            date__month=month,
            date__year=year,
            adjustment_type=adj_type,
            is_approved=True,
        ).aggregate(total=Sum('amount'))['total']
    )
    return Decimal(total or 0).quantize(Decimal('0.01'))


def generate_monthly_payroll(organization, month: int, year: int):
    """
    حساب/تحديث كشوف الرواتب الشهرية لجميع موظفي المنشأة النشطين:
    Net Salary = Base Salary + Overtime + Incentives - (Lateness + Absence + Loans + Penalties)
    """
    if not (1 <= month <= 12):
        raise ValidationError({'month': 'الشهر يجب أن يكون بين 1 و 12.'})

    profiles = EmployeeProfile.objects.select_related('user').filter(
        organization=organization,
    ).exclude(status=EmployeeProfile.Status.TERMINATED)

    results = []
    with transaction.atomic():
        for profile in profiles:
            worker = profile.user
            existing = MonthlyPayroll.objects.filter(
                organization=organization,
                worker=worker,
                month=month,
                year=year,
            ).first()
            if existing and existing.is_closed:
                results.append(existing)
                continue

            base_salary = Decimal(profile.base_salary or 0).quantize(Decimal('0.01'))
            total_overtime = _sum_adjustments(organization, worker, month, year, FinancialAdjustment.AdjustmentType.OVERTIME)
            total_incentives = _sum_adjustments(organization, worker, month, year, FinancialAdjustment.AdjustmentType.BONUS)
            total_lateness = _sum_adjustments(organization, worker, month, year, FinancialAdjustment.AdjustmentType.LATE)
            total_absence = _sum_adjustments(organization, worker, month, year, FinancialAdjustment.AdjustmentType.ABSENCE)
            total_loans = _sum_adjustments(organization, worker, month, year, FinancialAdjustment.AdjustmentType.LOAN)
            total_penalties = _sum_adjustments(organization, worker, month, year, FinancialAdjustment.AdjustmentType.PENALTY)

            total_additions = total_overtime + total_incentives
            total_deductions = total_lateness + total_absence + total_loans + total_penalties
            net_salary = base_salary + total_additions - total_deductions

            payroll, _ = MonthlyPayroll.objects.update_or_create(
                organization=organization,
                worker=worker,
                month=month,
                year=year,
                defaults={
                    'base_salary': base_salary,
                    'total_overtime': total_overtime,
                    'total_incentives': total_incentives,
                    'total_additions': total_additions,
                    'total_lateness': total_lateness,
                    'total_absence': total_absence,
                    'total_loans': total_loans,
                    'total_penalties': total_penalties,
                    'total_deductions': total_deductions,
                    'net_salary': net_salary,
                },
            )
            results.append(payroll)

    return results


def build_closing_preview(organization, month: int, year: int) -> dict:
    """شاشة مراجعة وتصفية المعلقات قبل الإغلاق الشهري."""
    pending_adjustments = FinancialAdjustment.objects.select_related('worker').filter(
        organization=organization,
        date__month=month,
        date__year=year,
        is_approved=False,
    )
    pending_requests_count = 0
    if apps.is_installed('apps.requests_tasks'):
        from apps.requests_tasks.models import EmployeeRequest

        pending_requests_count = EmployeeRequest.objects.filter(
            organization=organization,
            status__in=[EmployeeRequest.Status.PENDING, EmployeeRequest.Status.SUPERVISOR_APPROVED],
            start_date__month=month,
            start_date__year=year,
        ).count()

    payrolls = MonthlyPayroll.objects.filter(organization=organization, month=month, year=year)
    totals = payrolls.aggregate(
        total_net=Sum('net_salary'),
        total_additions=Sum('total_additions'),
        total_deductions=Sum('total_deductions'),
    )
    return {
        'month': month,
        'year': year,
        'employees_count': payrolls.count(),
        'is_closed': payrolls.filter(is_closed=True).exists() and not payrolls.filter(is_closed=False).exists() if payrolls.exists() else False,
        'pending_adjustments_count': pending_adjustments.count(),
        'pending_adjustments': [
            {
                'id': str(a.id),
                'worker_id': str(a.worker_id),
                'worker_name': a.worker.get_full_name() or a.worker.email,
                'adjustment_type': a.adjustment_type,
                'amount': str(a.amount),
                'date': str(a.date),
                'reason': a.reason,
            }
            for a in pending_adjustments
        ],
        'pending_requests_count': pending_requests_count,
        'total_net_payroll': str(totals['total_net'] or Decimal('0.00')),
        'total_additions': str(totals['total_additions'] or Decimal('0.00')),
        'total_deductions': str(totals['total_deductions'] or Decimal('0.00')),
    }


def close_monthly_payroll(organization, month: int, year: int, closed_by):
    """إغلاق الشهر مالياً وقفل تعديلات خصوماته وحوافزه."""
    payrolls = generate_monthly_payroll(organization, month, year)
    now = timezone.now()
    MonthlyPayroll.objects.filter(
        organization=organization,
        month=month,
        year=year,
        is_closed=False,
    ).update(is_closed=True, closed_by=closed_by, closed_at=now)
    return MonthlyPayroll.objects.filter(organization=organization, month=month, year=year)
