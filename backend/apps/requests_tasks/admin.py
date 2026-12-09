from django.contrib import admin

from apps.requests_tasks.models import EmployeeRequest, Task


@admin.register(EmployeeRequest)
class EmployeeRequestAdmin(admin.ModelAdmin):
    list_display = ('worker', 'request_type', 'start_date', 'status', 'organization')
    list_filter = ('organization', 'request_type', 'status')


@admin.register(Task)
class TaskAdmin(admin.ModelAdmin):
    list_display = ('title', 'assigned_to', 'priority', 'progress_pct', 'status', 'deadline', 'organization')
    list_filter = ('organization', 'priority', 'status')
