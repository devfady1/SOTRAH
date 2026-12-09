from rest_framework import serializers

from apps.core.geo import validate_polygon_geojson
from apps.core.tenant_mixins import TenantOwnedFieldValidationMixin
from apps.org_structure.models import Department, ExternalSite, WorkLine


class DepartmentSerializer(TenantOwnedFieldValidationMixin, serializers.ModelSerializer):
    head_manager_name = serializers.SerializerMethodField()

    class Meta:
        model = Department
        fields = [
            'id',
            'organization',
            'name',
            'code',
            'head_manager',
            'head_manager_name',
            'is_active',
            'created_at',
            'updated_at',
        ]
        read_only_fields = ['id', 'organization', 'created_at', 'updated_at']

    def get_head_manager_name(self, obj):
        if not obj.head_manager:
            return None
        return obj.head_manager.get_full_name() or obj.head_manager.email

    def validate(self, attrs):
        self.assert_same_org(attrs.get('head_manager'), 'head_manager')
        org = self.get_request_organization()
        code = attrs.get('code')
        if org and code:
            qs = Department.objects.filter(organization=org, code=code)
            if self.instance:
                qs = qs.exclude(pk=self.instance.pk)
            if qs.exists():
                raise serializers.ValidationError({'code': 'كود القسم مستخدم بالفعل داخل المنشأة.'})
        return attrs


class ExternalSiteSerializer(serializers.ModelSerializer):
    site_type_display = serializers.CharField(source='get_site_type_display', read_only=True)
    work_lines_count = serializers.IntegerField(source='work_lines.count', read_only=True)

    class Meta:
        model = ExternalSite
        fields = [
            'id',
            'organization',
            'name',
            'site_type',
            'site_type_display',
            'geofence_polygon',
            'grace_period_minutes',
            'require_vest_for_clock_in',
            'address',
            'is_active',
            'work_lines_count',
            'created_at',
            'updated_at',
        ]
        read_only_fields = ['id', 'organization', 'created_at', 'updated_at']

    def validate_geofence_polygon(self, value):
        return validate_polygon_geojson(value)


class WorkLineSerializer(TenantOwnedFieldValidationMixin, serializers.ModelSerializer):
    site_name = serializers.CharField(source='site.name', read_only=True)
    supervisor_name = serializers.SerializerMethodField()
    senior_name = serializers.SerializerMethodField()

    class Meta:
        model = WorkLine
        fields = [
            'id',
            'organization',
            'site',
            'site_name',
            'name',
            'zone_polygon',
            'supervisor',
            'supervisor_name',
            'senior',
            'senior_name',
            'is_active',
            'created_at',
            'updated_at',
        ]
        read_only_fields = ['id', 'organization', 'created_at', 'updated_at']

    def get_supervisor_name(self, obj):
        return (obj.supervisor.get_full_name() or obj.supervisor.email) if obj.supervisor else None

    def get_senior_name(self, obj):
        return (obj.senior.get_full_name() or obj.senior.email) if obj.senior else None

    def validate_zone_polygon(self, value):
        if value in (None, {}):
            return value
        return validate_polygon_geojson(value)

    def validate(self, attrs):
        self.assert_same_org(attrs.get('site'), 'site')
        self.assert_same_org(attrs.get('supervisor'), 'supervisor')
        self.assert_same_org(attrs.get('senior'), 'senior')
        return attrs
