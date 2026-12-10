from django.db import transaction
from django.utils.crypto import get_random_string
from rest_framework import serializers

from apps.accounts.models import User
from apps.core.tenant_mixins import TenantOwnedFieldValidationMixin
from apps.workforce.models import EmployeeProfile, MedicalRecord


class MedicalRecordSerializer(serializers.ModelSerializer):
    blood_type_display = serializers.CharField(source='get_blood_type_display', read_only=True)

    class Meta:
        model = MedicalRecord
        fields = [
            'id',
            'organization',
            'employee',
            'blood_type',
            'blood_type_display',
            'chronic_conditions',
            'allergies',
            'medications',
            'baseline_vitals',
            'notes',
            'last_checkup_date',
            'created_at',
            'updated_at',
        ]
        read_only_fields = ['id', 'organization', 'employee', 'created_at', 'updated_at']


class EmployeeUserBriefSerializer(serializers.ModelSerializer):
    full_name = serializers.SerializerMethodField()
    role_display = serializers.CharField(source='get_role_display', read_only=True)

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
            'national_id',
            'blood_type',
            'is_active',
        ]

    def get_full_name(self, obj):
        return obj.get_full_name() or obj.email


class EmployeeProfileSerializer(TenantOwnedFieldValidationMixin, serializers.ModelSerializer):
    user_details = EmployeeUserBriefSerializer(source='user', read_only=True)
    department_name = serializers.CharField(source='department.name', read_only=True)
    primary_site_name = serializers.CharField(source='primary_site.name', read_only=True)
    primary_work_line_name = serializers.CharField(source='primary_work_line.name', read_only=True)
    direct_manager_name = serializers.SerializerMethodField()
    status_display = serializers.CharField(source='get_status_display', read_only=True)
    medical_record = MedicalRecordSerializer(read_only=True)

    # حقول اختيارية لإنشاء مستخدم جديد مباشرة عند إضافة موظف إذا لم يُمرر user
    user = serializers.PrimaryKeyRelatedField(queryset=User.objects.all(), required=False)
    email = serializers.EmailField(write_only=True, required=False)
    first_name = serializers.CharField(write_only=True, required=False)
    last_name = serializers.CharField(write_only=True, required=False)
    password = serializers.CharField(write_only=True, required=False)
    role = serializers.ChoiceField(choices=User.Role.choices, write_only=True, required=False)
    phone_number = serializers.CharField(write_only=True, required=False, allow_blank=True)

    class Meta:
        model = EmployeeProfile
        fields = [
            'id',
            'organization',
            'user',
            'user_details',
            'employee_code',
            'department',
            'department_name',
            'direct_manager',
            'direct_manager_name',
            'primary_site',
            'primary_site_name',
            'primary_work_line',
            'primary_work_line_name',
            'job_title',
            'base_salary',
            'hire_date',
            'status',
            'status_display',
            'emergency_contact_name',
            'emergency_contact_phone',
            'medical_record',
            'email',
            'first_name',
            'last_name',
            'password',
            'role',
            'phone_number',
            'created_at',
            'updated_at',
        ]
        read_only_fields = ['id', 'organization', 'created_at', 'updated_at']

    def get_direct_manager_name(self, obj):
        if not obj.direct_manager:
            return None
        return obj.direct_manager.get_full_name() or obj.direct_manager.email

    def validate(self, attrs):
        self.assert_same_org(attrs.get('user'), 'user')
        self.assert_same_org(attrs.get('department'), 'department')
        self.assert_same_org(attrs.get('direct_manager'), 'direct_manager')
        self.assert_same_org(attrs.get('primary_site'), 'primary_site')
        self.assert_same_org(attrs.get('primary_work_line'), 'primary_work_line')

        org = self.get_request_organization()
        code = attrs.get('employee_code')
        if org and code:
            qs = EmployeeProfile.objects.filter(organization=org, employee_code=code)
            if self.instance:
                qs = qs.exclude(pk=self.instance.pk)
            if qs.exists():
                raise serializers.ValidationError({'employee_code': 'الكود الوظيفي مستخدم بالفعل داخل المنشأة.'})

        if self.instance is None:
            user = attrs.get('user')
            email = attrs.get('email')
            if not user and not email:
                raise serializers.ValidationError({'user': 'يرجى تحديد user أو إدخال email لإنشاء حساب للموظف.'})
            if not user and email and User.objects.filter(email__iexact=email.strip()).exists():
                raise serializers.ValidationError({'email': 'البريد الإلكتروني مسجل بالفعل.'})
            if user and hasattr(user, 'employee_profile'):
                raise serializers.ValidationError({'user': 'هذا المستخدم لديه ملف موظف بالفعل.'})

        return attrs

    def create(self, validated_data):
        org = validated_data['organization']
        user = validated_data.get('user')
        email = validated_data.pop('email', None)
        first_name = validated_data.pop('first_name', '')
        last_name = validated_data.pop('last_name', '')
        password = validated_data.pop('password', None)
        role = validated_data.pop('role', User.Role.WORKER)
        phone_number = validated_data.pop('phone_number', '')

        if role == User.Role.SUPER_ADMIN:
            raise serializers.ValidationError({'role': 'لا يمكن إنشاء SUPER_ADMIN داخل منشأة.'})

        with transaction.atomic():
            if not user:
                if org.users.count() >= org.max_users:
                    raise serializers.ValidationError({'organization': 'تم الوصول للحد الأقصى للمستخدمين المسموح في الباقة.'})
                user = User.objects.create_user(
                    email=email.strip().lower(),
                    password=password or get_random_string(16),
                    first_name=first_name,
                    last_name=last_name,
                    phone_number=phone_number,
                    organization=org,
                    role=role,
                    employee_id=validated_data.get('employee_code', ''),
                    job_title=validated_data.get('job_title', ''),
                )
                validated_data['user'] = user

            profile = EmployeeProfile.objects.create(**validated_data)
            MedicalRecord.objects.get_or_create(
                employee=profile,
                defaults={
                    'organization': org,
                    'blood_type': user.blood_type,
                    'baseline_vitals': {'hr_min': 55, 'hr_max': 115, 'rr_normal': 16, 'temp_normal': 36.8},
                },
            )
            return profile

    def update(self, instance, validated_data):
        first_name = validated_data.pop('first_name', None)
        last_name = validated_data.pop('last_name', None)
        phone_number = validated_data.pop('phone_number', None)
        email = validated_data.pop('email', None)
        validated_data.pop('password', None)
        role = validated_data.pop('role', None)

        with transaction.atomic():
            user = instance.user
            user_fields = []
            if first_name is not None:
                user.first_name = first_name.strip()
                user_fields.append('first_name')
            if last_name is not None:
                user.last_name = last_name.strip()
                user_fields.append('last_name')
            if phone_number is not None:
                user.phone_number = phone_number.strip()
                user_fields.append('phone_number')
            if email is not None:
                normalized_email = email.strip().lower()
                if normalized_email and normalized_email != user.email.lower():
                    if User.objects.filter(email__iexact=normalized_email).exclude(pk=user.pk).exists():
                        raise serializers.ValidationError({'email': 'البريد الإلكتروني مسجل بالفعل لمستخدم آخر.'})
                    user.email = normalized_email
                    user.username = normalized_email
                    user_fields.extend(['email', 'username'])
            if role is not None and role != User.Role.SUPER_ADMIN and user.role != User.Role.FACTORY_OWNER:
                user.role = role
                user_fields.append('role')
            if 'employee_code' in validated_data:
                user.employee_id = validated_data['employee_code']
                user_fields.append('employee_id')
            if 'job_title' in validated_data:
                user.job_title = validated_data['job_title']
                user_fields.append('job_title')

            if user_fields:
                user.save(update_fields=list(dict.fromkeys(user_fields)))

            return super().update(instance, validated_data)
