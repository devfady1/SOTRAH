from django.contrib import admin

from apps.payroll.models import FinancialAdjustment, MonthlyPayroll


@admin.register(FinancialAdjustment)
class FinancialAdjustmentAdmin(admin.ModelAdmin):
    list_display = ('worker', 'adjustment_type', 'amount', 'date', 'is_approved', 'organization')
    list_filter = ('organization', 'adjustment_type', 'is_approved', 'date')


@admin.register(MonthlyPayroll)
class MonthlyPayrollAdmin(admin.ModelAdmin):
    list_display = ('worker', 'month', 'year', 'base_salary', 'net_salary', 'is_closed', 'organization')
    list_filter = ('organization', 'year', 'month', 'is_closed')
