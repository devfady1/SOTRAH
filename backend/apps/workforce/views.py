from django.db.models import Q
from django.shortcuts import get_object_or_404
from rest_framework import permissions, status, views, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied
from rest_framework.response import Response

from apps.accounts.models import User
from apps.accounts.permissions import (
    IsManagementOrHR,
    IsSafetyOrMedical,
    IsTenantUser,
    normalize_role,
)
from apps.core.tenant_mixins import TenantScopedViewMixin
from apps.workforce.models import EmployeeProfile, MedicalRecord
from apps.workforce.serializers import EmployeeProfileSerializer, MedicalRecordSerializer
from apps.workforce.services import build_profile_360


class EmployeeProfileViewSet(TenantScopedViewMixin, viewsets.ModelViewSet):
    """
    إدارة ملفات الموظفين والملف الطبي والملف الشامل 360°.
    /api/v1/workforce/employees/
    """
    queryset = EmployeeProfile.objects.select_related(
        'user',
        'department',
        'direct_manager',
        'primary_site',
        'primary_work_line',
        'medical_record',
    )
    serializer_class = EmployeeProfileSerializer

    def get_permissions(self):
        if self.action in ('create', 'update', 'partial_update', 'destroy'):
            return [IsManagementOrHR()]
        return [IsTenantUser()]

    def get_queryset(self):
        qs = super().get_queryset()
        user = self.request.user
        role = normalize_role(user.role)

        if role == User.Role.WORKER:
            qs = qs.filter(user=user)
        elif role == User.Role.SENIOR:
            qs = qs.filter(
                Q(user=user) | Q(primary_work_line__senior=user)
            ).distinct()
        elif role == User.Role.SUPERVISOR:
            qs = qs.filter(
                Q(user=user)
                | Q(primary_work_line__supervisor=user)
                | Q(primary_site__work_lines__supervisor=user)
            ).distinct()

        params = self.request.query_params
        if params.get('department'):
            qs = qs.filter(department_id=params['department'])
        if params.get('site'):
            qs = qs.filter(primary_site_id=params['site'])
        if params.get('status'):
            qs = qs.filter(status=params['status'])
        if params.get('role'):
            qs = qs.filter(user__role=params['role'])
        search = params.get('search', '').strip()
        if search:
            qs = qs.filter(
                Q(employee_code__icontains=search)
                | Q(job_title__icontains=search)
                | Q(user__first_name__icontains=search)
                | Q(user__last_name__icontains=search)
                | Q(user__email__icontains=search)
            )
        return qs

    @action(detail=True, methods=['get', 'put', 'patch'], url_path='medical-record')
    def medical_record(self, request, pk=None):
        """
        GET/PUT/PATCH /api/v1/workforce/employees/{id}/medical-record/
        الكتابة مقصورة على SAFETY_MEDICAL و FACTORY_OWNER.
        """
        employee = self.get_object()
        role = normalize_role(request.user.role)

        if request.method in permissions.SAFE_METHODS:
            allowed_read = {
                User.Role.FACTORY_OWNER,
                User.Role.MANAGER,
                User.Role.HR_MANAGER,
                User.Role.SAFETY_MEDICAL,
            }
            if role not in allowed_read and employee.user_id != request.user.id:
                raise PermissionDenied("ليست لديك صلاحية عرض الملف الطبي لهذا الموظف.")
        else:
            if role not in {User.Role.SAFETY_MEDICAL, User.Role.FACTORY_OWNER}:
                raise PermissionDenied("تعديل الملف الطبي مقصور على مسؤول السلامة والطب المهني أو مالك المنشأة.")

        record, _ = MedicalRecord.objects.get_or_create(
            employee=employee,
            defaults={
                'organization': employee.organization,
                'blood_type': employee.user.blood_type,
            },
        )

        if request.method == 'GET':
            return Response(MedicalRecordSerializer(record).data)

        serializer = MedicalRecordSerializer(
            record,
            data=request.data,
            partial=(request.method == 'PATCH'),
            context={'request': request},
        )
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(serializer.data)

    @action(detail=True, methods=['get'], url_path='profile-360')
    def profile_360(self, request, pk=None):
        """GET /api/v1/workforce/employees/{id}/profile-360/"""
        employee = self.get_object()
        return Response({'success': True, 'profile_360': build_profile_360(employee)})


class MyEmployeeProfileView(views.APIView):
    """
    GET /api/v1/workforce/me/
    يعيد ملف العامل الحالي لتطبيق Flutter (أو بياناته الأساسية مع الملف الشامل).
    """
    permission_classes = [IsTenantUser]

    def get(self, request):
        employee = get_object_or_404(
            EmployeeProfile.objects.select_related(
                'user', 'department', 'direct_manager', 'primary_site', 'primary_work_line', 'medical_record'
            ),
            organization=request.user.organization,
            user=request.user,
        )
        return Response({
            'success': True,
            'employee': EmployeeProfileSerializer(employee).data,
            'profile_360': build_profile_360(employee),
        })
