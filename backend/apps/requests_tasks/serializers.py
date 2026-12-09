from rest_framework import serializers

from apps.core.tenant_mixins import TenantOwnedFieldValidationMixin
from apps.requests_tasks.models import EmployeeRequest, Task


class EmployeeRequestSerializer(TenantOwnedFieldValidationMixin, serializers.ModelSerializer):
    worker_name = serializers.SerializerMethodField()
    swap_with_name = serializers.SerializerMethodField()
    request_type_display = serializers.CharField(source='get_request_type_display', read_only=True)
    status_display = serializers.CharField(source='get_status_display', read_only=True)

    class Meta:
        model = EmployeeRequest
        fields = [
            'id',
            'organization',
            'worker',
            'worker_name',
            'request_type',
            'request_type_display',
            'start_date',
            'end_date',
            'days_count',
            'amount',
            'swap_with',
            'swap_with_name',
            'reason',
            'status',
            'status_display',
            'supervisor_approved_by',
            'supervisor_approved_at',
            'final_approved_by',
            'approved_at',
            'rejection_reason',
            'created_at',
            'updated_at',
        ]
        read_only_fields = [
            'id',
            'organization',
            'worker',
            'status',
            'supervisor_approved_by',
            'supervisor_approved_at',
            'final_approved_by',
            'approved_at',
            'rejection_reason',
            'created_at',
            'updated_at',
        ]

    def get_worker_name(self, obj):
        return obj.worker.get_full_name() or obj.worker.email

    def get_swap_with_name(self, obj):
        if not obj.swap_with:
            return None
        return obj.swap_with.get_full_name() or obj.swap_with.email

    def validate(self, attrs):
        self.assert_same_org(attrs.get('swap_with'), 'swap_with')
        req_type = attrs.get('request_type', getattr(self.instance, 'request_type', None))
        if req_type == EmployeeRequest.RequestType.LOAN:
            amount = attrs.get('amount', getattr(self.instance, 'amount', None))
            if amount is None or amount <= 0:
                raise serializers.ValidationError({'amount': 'يجب تحديد قيمة السلفة (> 0).'})
        if req_type == EmployeeRequest.RequestType.SHIFT_SWAP:
            swap_with = attrs.get('swap_with', getattr(self.instance, 'swap_with', None))
            if not swap_with:
                raise serializers.ValidationError({'swap_with': 'يجب تحديد الزميل المطلوب التبديل معه.'})
        return attrs


class RejectRequestSerializer(serializers.Serializer):
    rejection_reason = serializers.CharField(required=False, allow_blank=True, default='')


class TaskSerializer(TenantOwnedFieldValidationMixin, serializers.ModelSerializer):
    assigned_to_name = serializers.SerializerMethodField()
    created_by_name = serializers.SerializerMethodField()
    priority_display = serializers.CharField(source='get_priority_display', read_only=True)
    status_display = serializers.CharField(source='get_status_display', read_only=True)

    class Meta:
        model = Task
        fields = [
            'id',
            'organization',
            'title',
            'description',
            'assigned_to',
            'assigned_to_name',
            'created_by',
            'created_by_name',
            'deadline',
            'priority',
            'priority_display',
            'progress_pct',
            'status',
            'status_display',
            'created_at',
            'updated_at',
        ]
        read_only_fields = ['id', 'organization', 'created_by', 'created_at', 'updated_at']

    def get_assigned_to_name(self, obj):
        return obj.assigned_to.get_full_name() or obj.assigned_to.email

    def get_created_by_name(self, obj):
        if not obj.created_by:
            return None
        return obj.created_by.get_full_name() or obj.created_by.email

    def validate(self, attrs):
        self.assert_same_org(attrs.get('assigned_to'), 'assigned_to')
        return attrs


class TaskProgressSerializer(serializers.Serializer):
    progress_pct = serializers.IntegerField(min_value=0, max_value=100)
    status = serializers.ChoiceField(choices=Task.Status.choices, required=False)
