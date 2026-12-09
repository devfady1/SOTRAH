from django.db.models import Q
from rest_framework import permissions, viewsets

from apps.accounts.models import User
from apps.accounts.permissions import IsFactoryOwnerOrManager, IsTenantUser, normalize_role
from apps.core.tenant_mixins import TenantScopedViewMixin
from apps.org_structure.models import Department, ExternalSite, WorkLine
from apps.org_structure.serializers import (
    DepartmentSerializer,
    ExternalSiteSerializer,
    WorkLineSerializer,
)


class _OrgStructureAccessMixin(TenantScopedViewMixin):
    def get_permissions(self):
        if self.request.method in permissions.SAFE_METHODS:
            return [IsTenantUser()]
        return [IsFactoryOwnerOrManager()]


class DepartmentViewSet(_OrgStructureAccessMixin, viewsets.ModelViewSet):
    """إدارة الأقسام داخل المنشأة /api/v1/org/departments/"""
    queryset = Department.objects.select_related('head_manager')
    serializer_class = DepartmentSerializer

    def get_queryset(self):
        qs = super().get_queryset()
        is_active = self.request.query_params.get('is_active')
        if is_active in ('true', 'false'):
            qs = qs.filter(is_active=(is_active == 'true'))
        search = self.request.query_params.get('search', '').strip()
        if search:
            qs = qs.filter(Q(name__icontains=search) | Q(code__icontains=search))
        return qs


class ExternalSiteViewSet(_OrgStructureAccessMixin, viewsets.ModelViewSet):
    """إدارة المواقع الجغرافية وحدود Geofence /api/v1/org/sites/"""
    queryset = ExternalSite.objects.prefetch_related('work_lines')
    serializer_class = ExternalSiteSerializer

    def get_queryset(self):
        qs = super().get_queryset()
        user = self.request.user
        role = normalize_role(user.role)
        if role == User.Role.SUPERVISOR:
            qs = qs.filter(
                Q(work_lines__supervisor=user)
                | Q(primary_employees__user=user)
            ).distinct()
        elif role == User.Role.SENIOR:
            qs = qs.filter(
                Q(work_lines__senior=user)
                | Q(primary_employees__user=user)
            ).distinct()

        site_type = self.request.query_params.get('site_type')
        if site_type:
            qs = qs.filter(site_type=site_type)
        is_active = self.request.query_params.get('is_active')
        if is_active in ('true', 'false'):
            qs = qs.filter(is_active=(is_active == 'true'))
        return qs


class WorkLineViewSet(_OrgStructureAccessMixin, viewsets.ModelViewSet):
    """إدارة خطوط العمل /api/v1/org/work-lines/"""
    queryset = WorkLine.objects.select_related('site', 'supervisor', 'senior')
    serializer_class = WorkLineSerializer

    def get_queryset(self):
        qs = super().get_queryset()
        user = self.request.user
        role = normalize_role(user.role)
        if role == User.Role.SUPERVISOR:
            qs = qs.filter(Q(supervisor=user) | Q(site__work_lines__supervisor=user)).distinct()
        elif role == User.Role.SENIOR:
            qs = qs.filter(Q(senior=user) | Q(primary_employees__user=user)).distinct()

        site_id = self.request.query_params.get('site')
        if site_id:
            qs = qs.filter(site_id=site_id)
        is_active = self.request.query_params.get('is_active')
        if is_active in ('true', 'false'):
            qs = qs.filter(is_active=(is_active == 'true'))
        return qs
