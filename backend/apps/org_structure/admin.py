from django.contrib import admin

from apps.org_structure.models import Department, ExternalSite, WorkLine


@admin.register(Department)
class DepartmentAdmin(admin.ModelAdmin):
    list_display = ('name', 'code', 'organization', 'head_manager', 'is_active')
    list_filter = ('organization', 'is_active')
    search_fields = ('name', 'code')


@admin.register(ExternalSite)
class ExternalSiteAdmin(admin.ModelAdmin):
    list_display = ('name', 'site_type', 'organization', 'grace_period_minutes', 'is_active')
    list_filter = ('organization', 'site_type', 'is_active')
    search_fields = ('name', 'address')


@admin.register(WorkLine)
class WorkLineAdmin(admin.ModelAdmin):
    list_display = ('name', 'site', 'organization', 'supervisor', 'senior', 'is_active')
    list_filter = ('organization', 'site', 'is_active')
    search_fields = ('name',)
