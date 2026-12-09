from django.contrib import admin

from apps.attendance.models import AttendanceLog


@admin.register(AttendanceLog)
class AttendanceLogAdmin(admin.ModelAdmin):
    list_display = ('worker', 'date', 'status', 'clock_in', 'clock_out', 'active_hours', 'vest_verified', 'organization')
    list_filter = ('organization', 'status', 'date', 'vest_verified')
    search_fields = ('worker__email', 'worker__first_name', 'worker__last_name')
