from datetime import date
from django.apps import apps
from django.db.models import Sum
from django.utils import timezone


def build_profile_360(employee):
    """
    يبني ملف العامل الشامل 360° بتجميع بيانات BE-1 (الوظيفية والطبية والشيفتات والحضور والرواتب)
    مع قراءة آمنة لبيانات BE-2 (السترة الذكية، آخر القراءات الحيوية، تنبيهات السلامة، والطلبات).
    """
    from apps.workforce.serializers import EmployeeProfileSerializer, MedicalRecordSerializer

    org = employee.organization
    user = employee.user
    today = timezone.localdate()
    now = timezone.now()

    payload = {
        'profile': EmployeeProfileSerializer(employee).data,
        'medical_record': (
            MedicalRecordSerializer(employee.medical_record).data
            if hasattr(employee, 'medical_record')
            else None
        ),
        'today_schedule': None,
        'active_transfer': None,
        'attendance_summary': {},
        'payroll_summary': {},
        'iot_safety': {
            'assigned_vest': None,
            'latest_telemetry': None,
            'recent_alerts': [],
        },
        'recent_requests': [],
    }

    if apps.is_installed('apps.shifts'):
        from apps.shifts.models import TemporaryTransfer, WorkerSchedule

        sched = (
            WorkerSchedule.objects.select_related('site', 'work_line', 'shift_template')
            .filter(organization=org, worker=user, date=today)
            .first()
        )
        if sched:
            payload['today_schedule'] = {
                'id': str(sched.id),
                'date': str(sched.date),
                'is_rest_day': sched.is_rest_day,
                'site_id': str(sched.site_id),
                'site_name': sched.site.name,
                'work_line_id': str(sched.work_line_id) if sched.work_line_id else None,
                'work_line_name': sched.work_line.name if sched.work_line else None,
                'shift_name': sched.shift_template.name if sched.shift_template else None,
                'start_time': str(sched.shift_template.start_time) if sched.shift_template else None,
                'end_time': str(sched.shift_template.end_time) if sched.shift_template else None,
            }

        transfer = (
            TemporaryTransfer.objects.select_related('from_line__site', 'to_line__site')
            .filter(organization=org, worker=user, is_active=True, start_dt__lte=now, end_dt__gte=now)
            .order_by('-start_dt')
            .first()
        )
        if transfer:
            payload['active_transfer'] = {
                'id': str(transfer.id),
                'from_line': transfer.from_line.name,
                'to_line': transfer.to_line.name,
                'to_site': transfer.to_line.site.name,
                'start_dt': transfer.start_dt.isoformat(),
                'end_dt': transfer.end_dt.isoformat(),
                'reason': transfer.reason,
            }

    if apps.is_installed('apps.attendance'):
        from apps.attendance.models import AttendanceLog

        month_logs = AttendanceLog.objects.filter(
            organization=org,
            worker=user,
            date__year=today.year,
            date__month=today.month,
        )
        agg = month_logs.aggregate(
            total_active_hours=Sum('active_hours'),
            total_rest_hours=Sum('rest_hours'),
            total_late_minutes=Sum('late_minutes'),
            total_overtime_minutes=Sum('overtime_minutes'),
        )
        payload['attendance_summary'] = {
            'month': today.month,
            'year': today.year,
            'days_logged': month_logs.count(),
            'on_time_days': month_logs.filter(status=AttendanceLog.Status.ON_TIME).count(),
            'late_days': month_logs.filter(status=AttendanceLog.Status.LATE).count(),
            'absent_days': month_logs.filter(status=AttendanceLog.Status.ABSENT).count(),
            'total_active_hours': float(agg['total_active_hours'] or 0),
            'total_rest_hours': float(agg['total_rest_hours'] or 0),
            'total_late_minutes': int(agg['total_late_minutes'] or 0),
            'total_overtime_minutes': int(agg['total_overtime_minutes'] or 0),
        }

    if apps.is_installed('apps.payroll'):
        from apps.payroll.models import FinancialAdjustment, MonthlyPayroll

        latest_payroll = (
            MonthlyPayroll.objects.filter(organization=org, worker=user)
            .order_by('-year', '-month')
            .first()
        )
        month_adjustments = FinancialAdjustment.objects.filter(
            organization=org,
            worker=user,
            date__year=today.year,
            date__month=today.month,
        ).order_by('-date')[:10]

        payload['payroll_summary'] = {
            'latest_payroll': (
                {
                    'month': latest_payroll.month,
                    'year': latest_payroll.year,
                    'base_salary': str(latest_payroll.base_salary),
                    'total_additions': str(latest_payroll.total_additions),
                    'total_deductions': str(latest_payroll.total_deductions),
                    'net_salary': str(latest_payroll.net_salary),
                    'is_closed': latest_payroll.is_closed,
                }
                if latest_payroll
                else None
            ),
            'recent_adjustments': [
                {
                    'id': str(adj.id),
                    'type': adj.adjustment_type,
                    'amount': str(adj.amount),
                    'date': str(adj.date),
                    'reason': adj.reason,
                    'is_approved': adj.is_approved,
                }
                for adj in month_adjustments
            ],
        }

    if apps.is_installed('apps.iot_safety'):
        from apps.iot_safety.models import SafetyAlert, VestAssignment, VestTelemetry

        assignment = (
            VestAssignment.objects.select_related('vest')
            .filter(organization=org, worker=user, is_active=True)
            .first()
        )
        if assignment:
            payload['iot_safety']['assigned_vest'] = {
                'id': str(assignment.vest_id),
                'serial_number': assignment.vest.serial_number,
                'status': assignment.vest.status,
                'battery_health_pct': assignment.vest.battery_health_pct,
                'last_seen_at': assignment.vest.last_seen_at.isoformat() if assignment.vest.last_seen_at else None,
            }

        telemetry = (
            VestTelemetry.objects.filter(organization=org, worker=user)
            .order_by('-timestamp')
            .first()
        )
        if telemetry:
            payload['iot_safety']['latest_telemetry'] = {
                'heart_rate': telemetry.heart_rate,
                'respiration_rate': telemetry.respiration_rate,
                'temp': str(telemetry.temp),
                'activity_state': telemetry.activity_state,
                'battery': telemetry.battery,
                'timestamp': telemetry.timestamp.isoformat(),
            }

        alerts = SafetyAlert.objects.filter(organization=org, worker=user).order_by('-created_at')[:5]
        payload['iot_safety']['recent_alerts'] = [
            {
                'id': str(a.id),
                'alert_type': a.alert_type,
                'severity': a.severity,
                'status': a.status,
                'created_at': a.created_at.isoformat(),
            }
            for a in alerts
        ]

    if apps.is_installed('apps.requests_tasks'):
        from apps.requests_tasks.models import EmployeeRequest

        reqs = EmployeeRequest.objects.filter(organization=org, worker=user).order_by('-created_at')[:5]
        payload['recent_requests'] = [
            {
                'id': str(r.id),
                'request_type': r.request_type,
                'status': r.status,
                'start_date': str(r.start_date),
                'created_at': r.created_at.isoformat(),
            }
            for r in reqs
        ]

    return payload
