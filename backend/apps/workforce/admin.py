from django.contrib import admin

from apps.workforce.models import EmployeeProfile, MedicalRecord


@admin.register(EmployeeProfile)
class EmployeeProfileAdmin(admin.ModelAdmin):
    list_display = ('employee_code', 'user', 'organization', 'department', 'primary_site', 'status')
    list_filter = ('organization', 'status', 'department')
    search_fields = ('employee_code', 'user__email', 'user__first_name', 'user__last_name')


@admin.register(MedicalRecord)
class MedicalRecordAdmin(admin.ModelAdmin):
    list_display = ('employee', 'organization', 'blood_type', 'last_checkup_date')
    list_filter = ('organization', 'blood_type')
