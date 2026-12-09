from rest_framework import serializers

from apps.accounts.models import User
from apps.accounts.permissions import normalize_role
from apps.core.tenant_mixins import TenantOwnedFieldValidationMixin
from apps.payroll.models import FinancialAdjustment, MonthlyPayroll
from apps.payroll.services import is_month_closed


class FinancialAdjustmentSerializer(TenantOwnedFieldValidationMixin, serializers.ModelSerializer):
    worker_name = serializers.SerializerMethodField()
    adjustment_type_display = serializers.CharField(source='get_adjustment_type_display', read_only=True)

    class Meta:
        model = FinancialAdjustment
        fields = [
            'id',
            'organization',
            'worker',
            'worker_name',
            'adjustment_type',
            'adjustment_type_display',
            'amount',
            'date',
            'reason',
            'source_reference',
            'created_by',
            'is_approved',
            'created_at',
            'updated_at',
        ]
        read_only_fields = ['id', 'organization', 'created_by', 'created_at', 'updated_at']

    def get_worker_name(self, obj):
        return obj.worker.get_full_name() or obj.worker.email

    def validate(self, attrs):
        self.assert_same_org(attrs.get('worker'), 'worker')
        org = self.get_request_organization()
        worker = attrs.get('worker', getattr(self.instance, 'worker', None))
        adj_date = attrs.get('date', getattr(self.instance, 'date', None))
        amount = attrs.get('amount', getattr(self.instance, 'amount', None))

        if amount is not None and amount <= 0:
            raise serializers.ValidationError({'amount': 'القيمة يجب أن تكون أكبر من صفر.'})

        if org and adj_date and is_month_closed(org, adj_date.month, adj_date.year, worker=worker):
            raise serializers.ValidationError(
                f"لا يمكن إضافة أو تعديل حركات مالية لشهر مغلق ({adj_date.month}/{adj_date.year})."
            )

        request = self.context.get('request')
        if request and request.user:
            role = normalize_role(request.user.role)
            # المشرف يوصي فقط (is_approved=False) والاعتماد من HR_MANAGER أو FACTORY_OWNER
            if role == User.Role.SUPERVISOR:
                attrs['is_approved'] = False

        return attrs


class MonthlyPayrollSerializer(serializers.ModelSerializer):
    worker_name = serializers.SerializerMethodField()
    employee_code = serializers.SerializerMethodField()

    class Meta:
        model = MonthlyPayroll
        fields = [
            'id',
            'organization',
            'worker',
            'worker_name',
            'employee_code',
            'month',
            'year',
            'base_salary',
            'total_overtime',
            'total_incentives',
            'total_additions',
            'total_lateness',
            'total_absence',
            'total_loans',
            'total_penalties',
            'total_deductions',
            'net_salary',
            'is_closed',
            'closed_by',
            'closed_at',
            'created_at',
            'updated_at',
        ]
        read_only_fields = fields

    def get_worker_name(self, obj):
        return obj.worker.get_full_name() or obj.worker.email

    def get_employee_code(self, obj):
        profile = getattr(obj.worker, 'employee_profile', None)
        return profile.employee_code if profile else None


class MonthYearSerializer(serializers.Serializer):
    month = serializers.IntegerField(min_value=1, max_value=12)
    year = serializers.IntegerField(min_value=2020, max_value=2100)
