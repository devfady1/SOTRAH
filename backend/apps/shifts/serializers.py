from rest_framework import serializers

from apps.core.tenant_mixins import TenantOwnedFieldValidationMixin
from apps.shifts.models import ShiftTemplate, TemporaryTransfer, WorkerSchedule


class ShiftTemplateSerializer(serializers.ModelSerializer):
    shift_type_display = serializers.CharField(source='get_shift_type_display', read_only=True)

    class Meta:
        model = ShiftTemplate
        fields = [
            'id',
            'organization',
            'name',
            'shift_type',
            'shift_type_display',
            'start_time',
            'end_time',
            'max_hours',
            'overtime_rate',
            'is_active',
            'created_at',
            'updated_at',
        ]
        read_only_fields = ['id', 'organization', 'created_at', 'updated_at']


class WorkerScheduleSerializer(TenantOwnedFieldValidationMixin, serializers.ModelSerializer):
    worker_name = serializers.SerializerMethodField()
    site_name = serializers.CharField(source='site.name', read_only=True)
    work_line_name = serializers.CharField(source='work_line.name', read_only=True)
    shift_name = serializers.CharField(source='shift_template.name', read_only=True)
    start_time = serializers.TimeField(source='shift_template.start_time', read_only=True)
    end_time = serializers.TimeField(source='shift_template.end_time', read_only=True)

    class Meta:
        model = WorkerSchedule
        fields = [
            'id',
            'organization',
            'worker',
            'worker_name',
            'site',
            'site_name',
            'work_line',
            'work_line_name',
            'shift_template',
            'shift_name',
            'start_time',
            'end_time',
            'date',
            'is_rest_day',
            'created_at',
            'updated_at',
        ]
        read_only_fields = ['id', 'organization', 'created_at', 'updated_at']

    def get_worker_name(self, obj):
        return obj.worker.get_full_name() or obj.worker.email

    def validate(self, attrs):
        self.assert_same_org(attrs.get('worker'), 'worker')
        self.assert_same_org(attrs.get('site'), 'site')
        self.assert_same_org(attrs.get('work_line'), 'work_line')
        self.assert_same_org(attrs.get('shift_template'), 'shift_template')
        is_rest = attrs.get('is_rest_day', getattr(self.instance, 'is_rest_day', False))
        shift_template = attrs.get('shift_template', getattr(self.instance, 'shift_template', None))
        if not is_rest and shift_template is None:
            raise serializers.ValidationError({'shift_template': 'يجب تحديد قالب الوردية ما لم يكن اليوم يوم راحة.'})
        return attrs


class BulkScheduleItemSerializer(TenantOwnedFieldValidationMixin, serializers.Serializer):
    worker = serializers.UUIDField()
    site = serializers.UUIDField()
    work_line = serializers.UUIDField(required=False, allow_null=True)
    shift_template = serializers.UUIDField(required=False, allow_null=True)
    date = serializers.DateField()
    is_rest_day = serializers.BooleanField(default=False)


class TemporaryTransferSerializer(TenantOwnedFieldValidationMixin, serializers.ModelSerializer):
    worker_name = serializers.SerializerMethodField()
    from_line_name = serializers.CharField(source='from_line.name', read_only=True)
    to_line_name = serializers.CharField(source='to_line.name', read_only=True)
    from_site_name = serializers.CharField(source='from_line.site.name', read_only=True)
    to_site_name = serializers.CharField(source='to_line.site.name', read_only=True)

    class Meta:
        model = TemporaryTransfer
        fields = [
            'id',
            'organization',
            'worker',
            'worker_name',
            'from_line',
            'from_line_name',
            'from_site_name',
            'to_line',
            'to_line_name',
            'to_site_name',
            'start_dt',
            'end_dt',
            'reason',
            'assigned_by',
            'is_active',
            'created_at',
            'updated_at',
        ]
        read_only_fields = ['id', 'organization', 'assigned_by', 'created_at', 'updated_at']

    def get_worker_name(self, obj):
        return obj.worker.get_full_name() or obj.worker.email

    def validate(self, attrs):
        self.assert_same_org(attrs.get('worker'), 'worker')
        self.assert_same_org(attrs.get('from_line'), 'from_line')
        self.assert_same_org(attrs.get('to_line'), 'to_line')
        start_dt = attrs.get('start_dt', getattr(self.instance, 'start_dt', None))
        end_dt = attrs.get('end_dt', getattr(self.instance, 'end_dt', None))
        if start_dt and end_dt and end_dt <= start_dt:
            raise serializers.ValidationError({'end_dt': 'وقت نهاية النقل يجب أن يكون بعد وقت البداية.'})
        return attrs
