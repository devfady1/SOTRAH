from django.utils import timezone
from rest_framework import permissions, status, views, viewsets
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.response import Response

from apps.accounts.models import User
from apps.accounts.permissions import (
    IsManagementOrHR,
    IsSupervisorOrAbove,
    IsTenantUser,
    normalize_role,
)
from apps.core.tenant_mixins import TenantScopedViewMixin, parse_month_year_params
from apps.payroll.models import FinancialAdjustment, MonthlyPayroll
from apps.payroll.serializers import (
    FinancialAdjustmentSerializer,
    MonthlyPayrollSerializer,
    MonthYearSerializer,
)
from apps.payroll.services import (
    build_closing_preview,
    close_monthly_payroll,
    generate_monthly_payroll,
    is_month_closed,
)


class FinancialAdjustmentViewSet(TenantScopedViewMixin, viewsets.ModelViewSet):
    """
    إدارة الخصومات والحوافز والجزاءات.
    /api/v1/payroll/adjustments/
    - SUPERVISOR يوصي بجزاء/حافز (is_approved=False).
    - HR_MANAGER / FACTORY_OWNER يعتمد ويعدل.
    """
    queryset = FinancialAdjustment.objects.select_related('worker', 'created_by')
    serializer_class = FinancialAdjustmentSerializer

    def get_permissions(self):
        if self.request.method in permissions.SAFE_METHODS:
            return [IsTenantUser()]
        if self.action == 'create':
            return [IsSupervisorOrAbove()]
        return [IsManagementOrHR()]

    def get_queryset(self):
        qs = super().get_queryset()
        user = self.request.user
        role = normalize_role(user.role)
        if role in {User.Role.WORKER, User.Role.SENIOR}:
            qs = qs.filter(worker=user)
        elif role == User.Role.SUPERVISOR:
            qs = qs.filter(created_by=user) | qs.filter(worker=user)

        params = self.request.query_params
        if params.get('worker'):
            qs = qs.filter(worker_id=params['worker'])
        if params.get('adjustment_type'):
            qs = qs.filter(adjustment_type=params['adjustment_type'])
        if params.get('month'):
            try:
                month_val = int(params['month'])
                if not (1 <= month_val <= 12):
                    raise ValueError
            except ValueError:
                raise ValidationError({'month': 'قيمة الشهر يجب أن تكون رقماً بين 1 و 12.'})
            qs = qs.filter(date__month=month_val)
        if params.get('year'):
            try:
                year_val = int(params['year'])
            except ValueError:
                raise ValidationError({'year': 'قيمة السنة يجب أن تكون رقماً صحيحاً.'})
            qs = qs.filter(date__year=year_val)
        if params.get('is_approved') in ('true', 'false'):
            qs = qs.filter(is_approved=(params['is_approved'] == 'true'))
        return qs

    def perform_create(self, serializer):
        org = self.get_tenant_organization()
        role = normalize_role(self.request.user.role)
        if role == User.Role.SAFETY_MEDICAL:
            raise PermissionDenied("مسؤول السلامة لا ينشئ تسويات مالية.")
        serializer.save(organization=org, created_by=self.request.user)

    def perform_destroy(self, instance):
        if is_month_closed(instance.organization, instance.date.month, instance.date.year, worker=instance.worker):
            raise PermissionDenied("لا يمكن حذف حركة مالية لشهر مغلق.")
        super().perform_destroy(instance)


class MonthlyPayrollListView(TenantScopedViewMixin, views.APIView):
    """GET /api/v1/payroll/monthly/?month=&year="""
    permission_classes = [IsManagementOrHR]

    def get(self, request):
        org = self.get_tenant_organization()
        month, year = parse_month_year_params(request)
        qs = MonthlyPayroll.objects.select_related('worker', 'worker__employee_profile').filter(
            organization=org,
            month=month,
            year=year,
        )
        return Response({
            'success': True,
            'month': month,
            'year': year,
            'results': MonthlyPayrollSerializer(qs, many=True).data,
        })


class MonthlyPayrollGenerateView(TenantScopedViewMixin, views.APIView):
    """POST /api/v1/payroll/monthly/generate/"""
    permission_classes = [IsManagementOrHR]

    def post(self, request):
        org = self.get_tenant_organization()
        serializer = MonthYearSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        payrolls = generate_monthly_payroll(
            org,
            month=serializer.validated_data['month'],
            year=serializer.validated_data['year'],
        )
        return Response({
            'success': True,
            'message': 'تم احتساب مسير الرواتب بنجاح.',
            'count': len(payrolls),
            'results': MonthlyPayrollSerializer(payrolls, many=True).data,
        })


class PayrollClosingPreviewView(TenantScopedViewMixin, views.APIView):
    """GET /api/v1/payroll/closing-preview/?month=&year="""
    permission_classes = [IsManagementOrHR]

    def get(self, request):
        org = self.get_tenant_organization()
        month, year = parse_month_year_params(request)
        preview = build_closing_preview(org, month, year)
        return Response({'success': True, 'preview': preview})


class MonthlyPayrollCloseView(TenantScopedViewMixin, views.APIView):
    """POST /api/v1/payroll/monthly/close/ — مقصور على HR_MANAGER و FACTORY_OWNER."""
    permission_classes = [IsTenantUser]

    def post(self, request):
        role = normalize_role(request.user.role)
        if role not in {User.Role.HR_MANAGER, User.Role.FACTORY_OWNER}:
            raise PermissionDenied("الإغلاق الشهري مقصور على مدير الموارد البشرية أو مالك المنشأة.")
        org = self.get_tenant_organization()
        serializer = MonthYearSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        closed_qs = close_monthly_payroll(
            org,
            month=serializer.validated_data['month'],
            year=serializer.validated_data['year'],
            closed_by=request.user,
        )
        return Response({
            'success': True,
            'message': 'تم الإغلاق الشهري للرواتب وقفل الشهر بنجاح.',
            'count': closed_qs.count(),
            'results': MonthlyPayrollSerializer(closed_qs, many=True).data,
        })


class MyPayslipView(TenantScopedViewMixin, views.APIView):
    """GET /api/v1/payroll/my-payslip/?month=&year="""
    permission_classes = [IsTenantUser]

    def get(self, request):
        org = self.get_tenant_organization()
        month, year = parse_month_year_params(request)

        payroll = MonthlyPayroll.objects.filter(
            organization=org,
            worker=request.user,
            month=month,
            year=year,
        ).first()
        adjustments = FinancialAdjustment.objects.filter(
            organization=org,
            worker=request.user,
            date__month=month,
            date__year=year,
            is_approved=True,
        ).order_by('-date')

        return Response({
            'success': True,
            'month': month,
            'year': year,
            'payroll': MonthlyPayrollSerializer(payroll).data if payroll else None,
            'adjustments': FinancialAdjustmentSerializer(adjustments, many=True).data,
        })
