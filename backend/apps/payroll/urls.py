from django.urls import include, path
from rest_framework.routers import DefaultRouter

from apps.payroll.views import (
    FinancialAdjustmentViewSet,
    MonthlyPayrollCloseView,
    MonthlyPayrollGenerateView,
    MonthlyPayrollListView,
    MyPayslipView,
    PayrollClosingPreviewView,
)

app_name = 'payroll'

router = DefaultRouter()
router.register(r'adjustments', FinancialAdjustmentViewSet, basename='adjustment')

urlpatterns = [
    path('monthly/', MonthlyPayrollListView.as_view(), name='monthly_list'),
    path('monthly/generate/', MonthlyPayrollGenerateView.as_view(), name='monthly_generate'),
    path('monthly/close/', MonthlyPayrollCloseView.as_view(), name='monthly_close'),
    path('closing-preview/', PayrollClosingPreviewView.as_view(), name='closing_preview'),
    path('my-payslip/', MyPayslipView.as_view(), name='my_payslip'),
    path('', include(router.urls)),
]
