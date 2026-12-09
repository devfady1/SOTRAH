from django.urls import path

from apps.attendance.views import (
    AttendanceLogListView,
    ClockInView,
    ClockOutView,
    MyAttendanceSummaryView,
)

app_name = 'attendance'

urlpatterns = [
    path('clock-in/', ClockInView.as_view(), name='clock_in'),
    path('clock-out/', ClockOutView.as_view(), name='clock_out'),
    path('logs/', AttendanceLogListView.as_view(), name='logs'),
    path('my-summary/', MyAttendanceSummaryView.as_view(), name='my_summary'),
]
