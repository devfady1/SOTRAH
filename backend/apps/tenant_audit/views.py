from rest_framework import generics, viewsets
from rest_framework.exceptions import ValidationError

from apps.accounts.models import User
from apps.accounts.permissions import IsFactoryOwner
from apps.core.tenant_mixins import TenantScopedViewMixin
from apps.tenant_audit.models import TenantAuditLog
from apps.tenant_audit.serializers import TenantAuditLogSerializer, TenantManagerSerializer
from apps.tenant_audit.services import log_tenant_action


class TenantAuditLogListView(TenantScopedViewMixin, generics.ListAPIView):
    """
    GET /api/v1/tenant-admin/audit-logs/
    فلاتر: action, actor, module, date_from, date_to — لـ FACTORY_OWNER فقط.
    """
    permission_classes = [IsFactoryOwner]
    queryset = TenantAuditLog.objects.select_related('actor')
    serializer_class = TenantAuditLogSerializer

    def get_queryset(self):
        qs = super().get_queryset()
        params = self.request.query_params
        if params.get('action'):
            qs = qs.filter(action=params['action'])
        if params.get('actor'):
            qs = qs.filter(actor_id=params['actor'])
        if params.get('module'):
            qs = qs.filter(module=params['module'])
        if params.get('date_from'):
            qs = qs.filter(created_at__date__gte=params['date_from'])
        if params.get('date_to'):
            qs = qs.filter(created_at__date__lte=params['date_to'])
        return qs


class TenantManagerViewSet(TenantScopedViewMixin, viewsets.ModelViewSet):
    """
    GET/POST/PATCH /api/v1/tenant-admin/managers/
    إدارة المديرين وتعديل أدوار RBAC داخل المنشأة لـ FACTORY_OWNER فقط.
    """
    permission_classes = [IsFactoryOwner]
    queryset = User.objects.all().order_by('-created_at')
    serializer_class = TenantManagerSerializer
    http_method_names = ['get', 'post', 'patch', 'head', 'options']

    def perform_create(self, serializer):
        org = self.get_tenant_organization()
        user = serializer.save(organization=org)
        log_tenant_action(
            organization=org,
            actor=self.request.user,
            action='MANAGER_CREATED',
            module='tenant_audit',
            target_type='User',
            target_id=user.id,
            target_label=user.email,
            metadata={'role': user.role},
            request=self.request,
        )

    def perform_update(self, serializer):
        target = serializer.instance
        if target.id == self.request.user.id:
            if serializer.validated_data.get('is_active') is False:
                raise ValidationError({'is_active': 'لا يمكنك تعطيل حسابك الشخصي كمالك للمنشأة.'})
            if 'role' in serializer.validated_data and serializer.validated_data['role'] != target.role:
                raise ValidationError({'role': 'لا يمكنك تغيير دورك الشخصي كمالك للمنشأة.'})

        old_role = target.role
        old_active = target.is_active
        user = serializer.save()
        log_tenant_action(
            organization=self.get_tenant_organization(),
            actor=self.request.user,
            action='MANAGER_UPDATED',
            module='tenant_audit',
            target_type='User',
            target_id=user.id,
            target_label=user.email,
            metadata={
                'old_role': old_role,
                'new_role': user.role,
                'old_is_active': old_active,
                'new_is_active': user.is_active,
            },
            request=self.request,
        )
