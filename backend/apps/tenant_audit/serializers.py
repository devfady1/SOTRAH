from rest_framework import serializers

from apps.accounts.models import User
from apps.tenant_audit.models import TenantAuditLog


class TenantAuditLogSerializer(serializers.ModelSerializer):
    actor_email = serializers.CharField(source='actor.email', read_only=True)
    actor_name = serializers.SerializerMethodField()

    class Meta:
        model = TenantAuditLog
        fields = [
            'id',
            'organization',
            'actor',
            'actor_email',
            'actor_name',
            'action',
            'module',
            'target_type',
            'target_id',
            'target_label',
            'metadata',
            'ip_address',
            'created_at',
        ]
        read_only_fields = fields

    def get_actor_name(self, obj):
        if not obj.actor:
            return None
        return obj.actor.get_full_name() or obj.actor.email


class TenantManagerSerializer(serializers.ModelSerializer):
    full_name = serializers.SerializerMethodField()
    role_display = serializers.CharField(source='get_role_display', read_only=True)
    password = serializers.CharField(write_only=True, required=False, min_length=8)

    class Meta:
        model = User
        fields = [
            'id',
            'email',
            'first_name',
            'last_name',
            'full_name',
            'role',
            'role_display',
            'phone_number',
            'job_title',
            'is_active',
            'password',
            'created_at',
        ]
        read_only_fields = ['id', 'created_at']

    def get_full_name(self, obj):
        return obj.get_full_name() or obj.email

    def validate_role(self, value):
        if value == User.Role.SUPER_ADMIN:
            raise serializers.ValidationError("لا يمكن إسناد دور SUPER_ADMIN داخل المنشأة.")
        return value

    def validate_email(self, value):
        normalized = value.strip().lower()
        qs = User.objects.filter(email__iexact=normalized)
        if self.instance:
            qs = qs.exclude(pk=self.instance.pk)
        if qs.exists():
            raise serializers.ValidationError("البريد الإلكتروني مسجل بالفعل.")
        return normalized

    def validate(self, attrs):
        if self.instance is None and not attrs.get('password'):
            raise serializers.ValidationError({'password': 'كلمة المرور مطلوبة عند إنشاء حساب مدير جديد.'})
        return attrs

    def create(self, validated_data):
        org = validated_data.pop('organization')
        if org.users.count() >= org.max_users:
            raise serializers.ValidationError({'organization': 'تم بلوغ الحد الأقصى للمستخدمين في باقة المنشأة.'})
        password = validated_data.pop('password')
        return User.objects.create_user(
            organization=org,
            password=password,
            **validated_data,
        )

    def update(self, instance, validated_data):
        password = validated_data.pop('password', None)
        for attr, val in validated_data.items():
            setattr(instance, attr, val)
        if password:
            instance.set_password(password)
        instance.save()
        return instance
