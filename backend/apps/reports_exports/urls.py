from django.urls import path

from apps.reports_exports.views import (
    AttendanceReportView,
    HROverviewKPIView,
    PayrollReportView,
    RequestsTasksReportView,
    SafetyReportView,
    VestReadinessReportView,
)

app_name = 'reports_exports'

urlpatterns = [
    path('overview/hr/', HROverviewKPIView.as_view(), name='hr_overview'),
    path('attendance/', AttendanceReportView.as_view(), name='attendance_report'),
    path('payroll/', PayrollReportView.as_view(), name='payroll_report'),
    path('safety/', SafetyReportView.as_view(), name='safety_report'),
    path('requests-tasks/', RequestsTasksReportView.as_view(), name='requests_tasks_report'),
    path('vest-readiness/', VestReadinessReportView.as_view(), name='vest_readiness_report'),
]
