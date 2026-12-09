from django.contrib import admin

from apps.shifts.models import ShiftTemplate, TemporaryTransfer, WorkerSchedule


@admin.register(ShiftTemplate)
class ShiftTemplateAdmin(admin.ModelAdmin):
    list_display = ('name', 'shift_type', 'start_time', 'end_time', 'organization', 'is_active')
    list_filter = ('organization', 'shift_type', 'is_active')


@admin.register(WorkerSchedule)
class WorkerScheduleAdmin(admin.ModelAdmin):
    list_display = ('worker', 'date', 'site', 'shift_template', 'is_rest_day', 'organization')
    list_filter = ('organization', 'date', 'is_rest_day', 'site')


@admin.register(TemporaryTransfer)
class TemporaryTransferAdmin(admin.ModelAdmin):
    list_display = ('worker', 'from_line', 'to_line', 'start_dt', 'end_dt', 'is_active')
    list_filter = ('organization', 'is_active')
