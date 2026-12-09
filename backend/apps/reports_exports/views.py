from django.apps import apps
from django.db.models import Sum
from django.utils import timezone
from rest_framework import views
from rest_framework.renderers import JSONRenderer
from rest_framework.response import Response

from apps.accounts.permissions import IsManagementOrHR, IsSupervisorOrAbove, IsTenantUser
from apps.attendance.models import AttendanceLog
from apps.core.tenant_mixins import TenantScopedViewMixin
from apps.org_structure.models import ExternalSite
from apps.owner_fleet.models import EdgeGateway, SmartVest
from apps.payroll.models import MonthlyPayroll
from apps.reports_exports.exporters import export_pdf_response, export_xlsx_response
from apps.reports_exports.renderers import PDFRenderer, XLSXRenderer
from apps.shifts.models import WorkerSchedule
from apps.workforce.models import EmployeeProfile


def _dispatch_export(request, filename: str, title: str, headers: list, rows: list, json_payload: dict):
    fmt = (request.query_params.get('format') or 'json').lower()
    if fmt == 'xlsx':
        return export_xlsx_response(filename, title, headers, rows)
    if fmt == 'pdf':
        return export_pdf_response(filename, title, headers, rows)
    return Response(json_payload)


class HROverviewKPIView(TenantScopedViewMixin, views.APIView):
    """
    GET /api/v1/reports/overview/hr/
    مؤشرات لوحة الإدارة والموارد البشرية.
    """
    permission_classes = [IsManagementOrHR]

    def get(self, request):
        org = self.get_tenant_organization()
        today = timezone.localdate()

        employees_qs = EmployeeProfile.objects.filter(organization=org)
        active_employees = employees_qs.filter(status=EmployeeProfile.Status.ACTIVE).count()
        scheduled_today = WorkerSchedule.objects.filter(
            organization=org,
            date=today,
            is_rest_day=False,
        ).count()

        today_logs = AttendanceLog.objects.filter(organization=org, date=today)
        present_today = today_logs.filter(clock_in__isnull=False).count()
        late_today = today_logs.filter(status=AttendanceLog.Status.LATE).count()
        absent_today = today_logs.filter(status=AttendanceLog.Status.ABSENT).count()

        hours_agg = today_logs.aggregate(
            active=Sum('active_hours'),
            rest=Sum('rest_hours'),
        )
        coverage_pct = round((present_today / scheduled_today) * 100, 1) if scheduled_today else 0.0

        month_payrolls = MonthlyPayroll.objects.filter(
            organization=org,
            month=today.month,
            year=today.year,
        )
        is_month_closed = (
            month_payrolls.exists()
            and not month_payrolls.filter(is_closed=False).exists()
        )

        return Response({
            'success': True,
            'date': str(today),
            'kpis': {
                'total_employees': employees_qs.count(),
                'active_employees': active_employees,
                'sites_count': ExternalSite.objects.filter(organization=org, is_active=True).count(),
                'scheduled_today': scheduled_today,
                'present_today': present_today,
                'late_today': late_today,
                'absent_today': absent_today,
                'coverage_pct': coverage_pct,
                'active_hours_today': float(hours_agg['active'] or 0),
                'rest_hours_today': float(hours_agg['rest'] or 0),
                'payroll_month': today.month,
                'payroll_year': today.year,
                'is_payroll_closed': is_month_closed,
            },
        })


class AttendanceReportView(TenantScopedViewMixin, views.APIView):
    """GET /api/v1/reports/attendance/?format=json|xlsx|pdf&date_from=&date_to=&site="""
    permission_classes = [IsSupervisorOrAbove]
    renderer_classes = [JSONRenderer, XLSXRenderer, PDFRenderer]

    def get(self, request):
        org = self.get_tenant_organization()
        qs = AttendanceLog.objects.select_related('worker', 'schedule__site').filter(organization=org)
        if request.query_params.get('date_from'):
            qs = qs.filter(date__gte=request.query_params['date_from'])
        if request.query_params.get('date_to'):
            qs = qs.filter(date__lte=request.query_params['date_to'])
        if request.query_params.get('site'):
            qs = qs.filter(schedule__site_id=request.query_params['site'])

        headers = ['Date', 'Worker', 'Site', 'Status', 'Active Hours', 'Rest Hours', 'Late (min)', 'Vest Verified']
        rows = []
        items = []
        for log in qs:
            worker_name = log.worker.get_full_name() or log.worker.email
            site_name = log.schedule.site.name if (log.schedule and log.schedule.site) else '-'
            rows.append([
                str(log.date),
                worker_name,
                site_name,
                log.status,
                str(log.active_hours),
                str(log.rest_hours),
                log.late_minutes,
                'Yes' if log.vest_verified else 'No',
            ])
            items.append({
                'id': str(log.id),
                'date': str(log.date),
                'worker': worker_name,
                'site': site_name,
                'status': log.status,
                'active_hours': str(log.active_hours),
                'rest_hours': str(log.rest_hours),
                'late_minutes': log.late_minutes,
                'vest_verified': log.vest_verified,
            })

        return _dispatch_export(
            request,
            filename='attendance_report',
            title='Sotrah Attendance Report',
            headers=headers,
            rows=rows,
            json_payload={'success': True, 'count': len(items), 'results': items},
        )


class PayrollReportView(TenantScopedViewMixin, views.APIView):
    """GET /api/v1/reports/payroll/?format=json|xlsx|pdf&month=&year="""
    permission_classes = [IsManagementOrHR]
    renderer_classes = [JSONRenderer, XLSXRenderer, PDFRenderer]

    def get(self, request):
        org = self.get_tenant_organization()
        today = timezone.localdate()
        month = int(request.query_params.get('month', today.month))
        year = int(request.query_params.get('year', today.year))

        qs = MonthlyPayroll.objects.select_related('worker').filter(
            organization=org,
            month=month,
            year=year,
        )
        headers = ['Worker', 'Month/Year', 'Base Salary', 'Additions', 'Deductions', 'Net Salary', 'Closed']
        rows = []
        items = []
        for p in qs:
            worker_name = p.worker.get_full_name() or p.worker.email
            rows.append([
                worker_name,
                f"{p.month}/{p.year}",
                str(p.base_salary),
                str(p.total_additions),
                str(p.total_deductions),
                str(p.net_salary),
                'Yes' if p.is_closed else 'No',
            ])
            items.append({
                'id': str(p.id),
                'worker': worker_name,
                'month': p.month,
                'year': p.year,
                'base_salary': str(p.base_salary),
                'total_additions': str(p.total_additions),
                'total_deductions': str(p.total_deductions),
                'net_salary': str(p.net_salary),
                'is_closed': p.is_closed,
            })

        return _dispatch_export(
            request,
            filename=f'payroll_{year}_{month}',
            title=f'Sotrah Payroll Report ({month}/{year})',
            headers=headers,
            rows=rows,
            json_payload={'success': True, 'month': month, 'year': year, 'count': len(items), 'results': items},
        )


class SafetyReportView(TenantScopedViewMixin, views.APIView):
    """GET /api/v1/reports/safety/?format=json|xlsx|pdf&date_from=&date_to="""
    permission_classes = [IsSupervisorOrAbove]
    renderer_classes = [JSONRenderer, XLSXRenderer, PDFRenderer]

    def get(self, request):
        org = self.get_tenant_organization()
        headers = ['Alert Type', 'Severity', 'Status', 'Worker', 'Response (sec)', 'Created At']
        rows = []
        items = []

        if apps.is_installed('apps.iot_safety'):
            from apps.iot_safety.models import SafetyAlert

            qs = SafetyAlert.objects.select_related('worker', 'vest').filter(organization=org)
            if request.query_params.get('date_from'):
                qs = qs.filter(created_at__date__gte=request.query_params['date_from'])
            if request.query_params.get('date_to'):
                qs = qs.filter(created_at__date__lte=request.query_params['date_to'])

            for alert in qs:
                worker_name = (alert.worker.get_full_name() or alert.worker.email) if alert.worker else '-'
                rows.append([
                    alert.alert_type,
                    alert.severity,
                    alert.status,
                    worker_name,
                    alert.response_time_sec if alert.response_time_sec is not None else '-',
                    alert.created_at.strftime('%Y-%m-%d %H:%M'),
                ])
                items.append({
                    'id': str(alert.id),
                    'alert_type': alert.alert_type,
                    'severity': alert.severity,
                    'status': alert.status,
                    'worker': worker_name,
                    'vest_serial': alert.vest.serial_number if alert.vest else None,
                    'response_time_sec': alert.response_time_sec,
                    'created_at': alert.created_at.isoformat(),
                })

        return _dispatch_export(
            request,
            filename='safety_alerts_report',
            title='Sotrah Safety Alerts Report',
            headers=headers,
            rows=rows,
            json_payload={'success': True, 'count': len(items), 'results': items},
        )


class RequestsTasksReportView(TenantScopedViewMixin, views.APIView):
    """GET /api/v1/reports/requests-tasks/?format=json|xlsx|pdf"""
    permission_classes = [IsManagementOrHR]
    renderer_classes = [JSONRenderer, XLSXRenderer, PDFRenderer]

    def get(self, request):
        org = self.get_tenant_organization()
        headers = ['Kind', 'Title / Type', 'Worker / Assignee', 'Status', 'Date / Deadline']
        rows = []
        items = []

        if apps.is_installed('apps.requests_tasks'):
            from apps.requests_tasks.models import EmployeeRequest, Task

            for req in EmployeeRequest.objects.select_related('worker').filter(organization=org):
                worker_name = req.worker.get_full_name() or req.worker.email
                rows.append(['REQUEST', req.request_type, worker_name, req.status, str(req.start_date)])
                items.append({
                    'kind': 'REQUEST',
                    'id': str(req.id),
                    'label': req.request_type,
                    'user': worker_name,
                    'status': req.status,
                    'date': str(req.start_date),
                })

            for task in Task.objects.select_related('assigned_to').filter(organization=org):
                assignee = task.assigned_to.get_full_name() or task.assigned_to.email
                rows.append(['TASK', task.title, assignee, task.status, task.deadline.strftime('%Y-%m-%d')])
                items.append({
                    'kind': 'TASK',
                    'id': str(task.id),
                    'label': task.title,
                    'user': assignee,
                    'status': task.status,
                    'date': task.deadline.isoformat(),
                })

        return _dispatch_export(
            request,
            filename='requests_tasks_report',
            title='Sotrah Requests & Tasks Report',
            headers=headers,
            rows=rows,
            json_payload={'success': True, 'count': len(items), 'results': items},
        )


class VestReadinessReportView(TenantScopedViewMixin, views.APIView):
    """GET /api/v1/reports/vest-readiness/?format=json|xlsx|pdf"""
    permission_classes = [IsTenantUser]
    renderer_classes = [JSONRenderer, XLSXRenderer, PDFRenderer]

    def get(self, request):
        org = self.get_tenant_organization()
        vests = SmartVest.objects.filter(organization=org)
        gateways = EdgeGateway.objects.filter(organization=org)

        headers = ['Device Kind', 'Identifier', 'Status', 'Battery %', 'Firmware', 'Last Seen']
        rows = []
        items = []

        for v in vests:
            last_seen = v.last_seen_at.strftime('%Y-%m-%d %H:%M') if v.last_seen_at else '-'
            rows.append(['VEST', v.serial_number, v.status, f"{v.battery_health_pct}%", v.firmware_version, last_seen])
            items.append({
                'kind': 'VEST',
                'identifier': v.serial_number,
                'status': v.status,
                'battery_health_pct': v.battery_health_pct,
                'firmware_version': v.firmware_version,
                'last_seen': last_seen,
            })

        for gw in gateways:
            last_hb = gw.last_heartbeat_at.strftime('%Y-%m-%d %H:%M') if gw.last_heartbeat_at else '-'
            rows.append(['GATEWAY', gw.gateway_uid, gw.status, '-', gw.firmware_version, last_hb])
            items.append({
                'kind': 'GATEWAY',
                'identifier': gw.gateway_uid,
                'status': gw.status,
                'firmware_version': gw.firmware_version,
                'last_seen': last_hb,
            })

        return _dispatch_export(
            request,
            filename='vest_readiness_report',
            title='Sotrah Smart Vest & Gateway Readiness',
            headers=headers,
            rows=rows,
            json_payload={
                'success': True,
                'vests_count': vests.count(),
                'gateways_count': gateways.count(),
                'results': items,
            },
        )
