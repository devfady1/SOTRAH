from rest_framework import serializers

from apps.comms.models import Announcement, DeviceFCMToken, Notification, WorkerNote
from apps.core.tenant_mixins import TenantOwnedFieldValidationMixin


class WorkerNoteSerializer(TenantOwnedFieldValidationMixin, serializers.ModelSerializer):
    """
    سيريالايزر بلاغات وملاحظات العمال.
    ضابط أمني إلزامي: عند is_anonymous=True يُحجب author و author_id و author_name نهائياً (null دائماً).
    """
    author_id = serializers.SerializerMethodField()
    author_name = serializers.SerializerMethodField()
    work_line_name = serializers.CharField(source='work_line.name', read_only=True)
    category_display = serializers.CharField(source='get_category_display', read_only=True)
    status_display = serializers.CharField(source='get_status_display', read_only=True)

    class Meta:
        model = WorkerNote
        fields = [
            'id',
            'organization',
            'category',
            'category_display',
            'work_line',
            'work_line_name',
            'content',
            'image',
            'is_anonymous',
            'author',
            'author_id',
            'author_name',
            'status',
            'status_display',
            'created_at',
            'updated_at',
        ]
        read_only_fields = ['id', 'organization', 'author', 'created_at', 'updated_at']

    def get_author_id(self, obj):
        if obj.is_anonymous or not obj.author_id:
            return None
        return str(obj.author_id)

    def get_author_name(self, obj):
        if obj.is_anonymous or not obj.author:
            return None
        return obj.author.get_full_name() or obj.author.email

    def to_representation(self, instance):
        data = super().to_representation(instance)
        if instance.is_anonymous:
            data['author'] = None
            data['author_id'] = None
            data['author_name'] = None
        return data

    def validate(self, attrs):
        self.assert_same_org(attrs.get('work_line'), 'work_line')
        if self.instance is not None:
            immutable_fields = ('is_anonymous', 'category', 'content', 'work_line', 'image')
            attempted = [
                field for field in immutable_fields
                if field in self.initial_data
            ]
            if attempted:
                raise serializers.ValidationError({
                    field: "لا يمكن تعديل هذا الحقل بعد إنشاء البلاغ؛ يمكن تحديث الحالة (status) فقط."
                    for field in attempted
                })
        return attrs


class AnnouncementSerializer(TenantOwnedFieldValidationMixin, serializers.ModelSerializer):
    target_department_name = serializers.CharField(source='target_department.name', read_only=True)
    created_by_name = serializers.SerializerMethodField()

    class Meta:
        model = Announcement
        fields = [
            'id',
            'organization',
            'title',
            'content',
            'target_department',
            'target_department_name',
            'is_emergency',
            'created_by',
            'created_by_name',
            'created_at',
            'updated_at',
        ]
        read_only_fields = ['id', 'organization', 'created_by', 'created_at', 'updated_at']

    def get_created_by_name(self, obj):
        if not obj.created_by:
            return None
        return obj.created_by.get_full_name() or obj.created_by.email

    def validate(self, attrs):
        self.assert_same_org(attrs.get('target_department'), 'target_department')
        return attrs


class NotificationSerializer(serializers.ModelSerializer):
    class Meta:
        model = Notification
        fields = [
            'id',
            'organization',
            'user',
            'title',
            'message',
            'priority',
            'category',
            'payload',
            'is_read',
            'read_at',
            'created_at',
        ]
        read_only_fields = fields


class DeviceFCMTokenSerializer(serializers.ModelSerializer):
    class Meta:
        model = DeviceFCMToken
        fields = ['id', 'token', 'platform', 'is_active', 'created_at']
        read_only_fields = ['id', 'is_active', 'created_at']
