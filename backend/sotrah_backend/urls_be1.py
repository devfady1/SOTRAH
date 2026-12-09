from django.urls import include, path

urlpatterns = [
    path('org/', include('apps.org_structure.urls', namespace='org_structure')),
    path('workforce/', include('apps.workforce.urls', namespace='workforce')),
    path('shifts/', include('apps.shifts.urls', namespace='shifts')),
    path('attendance/', include('apps.attendance.urls', namespace='attendance')),
    path('payroll/', include('apps.payroll.urls', namespace='payroll')),
    path('reports/', include('apps.reports_exports.urls', namespace='reports_exports')),
]
