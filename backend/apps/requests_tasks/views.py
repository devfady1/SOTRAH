from django.apps import apps
from django.db.models import Q
from django.utils import timezone
from rest_framework import permissions, status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.response import Response

from apps.accounts.models import User
from apps.accounts.permissions import (
    IsManagementOrHR,
    IsSupervisorOrAbove,
    IsTenantUser,
    normalize_role,
)
from apps.core.signals import employee_request_approved
from apps.core.tenant_mixins import TenantScopedViewMixin
from apps.requests_tasks.models import EmployeeRequest, Task
from apps.requests_tasks.serializers import (
    EmployeeRequestSerializer,
    RejectRequestSerializer,
    TaskProgressSerializer,
    TaskSerializer,
)


def _create_notification(organization, user, title, message, category='REQUEST', payload=None):
    if apps.is_installed('apps.comms'):
        from apps.comms.models import Notification

        Notification.objects.create(
            organization=organization,
            user=user,
            title=title,
            message=message,
            category=category,
            payload=payload or {},
        )


def _audit(organization, actor, action_name, target_type, target_id, target_label, metadata=None, request=None):
    if apps.is_installed('apps.tenant_audit'):
        from apps.tenant_audit.services import log_tenant_action

        log_tenant_action(
            organization=organization,
            actor=actor,
            action=action_name,
            module='requests_tasks',
            target_type=target_type,
            target_id=target_id,
            target_label=target_label,
            metadata=metadata,
            request=request,
        )


class EmployeeRequestViewSet(TenantScopedViewMixin, viewsets.ModelViewSet):
    """
    إدارة طلبات الموظفين والموافقات المتدرجة.
    /api/v1/requests/
    """
    permission_classes = [IsTenantUser]
    queryset = EmployeeRequest.objects.select_related(
        'worker', 'swap_with', 'supervisor_approved_by', 'final_approved_by'
    )
    serializer_class = EmployeeRequestSerializer

    def get_queryset(self):
        qs = super().get_queryset()
        user = self.request.user
        role = normalize_role(user.role)
        params = self.request.query_params

        if params.get('mine') == 'true' or role in {User.Role.WORKER, User.Role.SENIOR}:
            qs = qs.filter(worker=user)
        elif role == User.Role.SUPERVISOR:
            qs = qs.filter(
                Q(worker=user)
                | Q(worker__employee_profile__primary_work_line__supervisor=user)
                | Q(worker__employee_profile__primary_site__work_lines__supervisor=user)
                | Q(worker__employee_profile__isnull=True)
                | Q(worker__employee_profile__primary_site__isnull=True)
            ).distinct()

        if params.get('status'):
            qs = qs.filter(status=params['status'])
        if params.get('request_type'):
            qs = qs.filter(request_type=params['request_type'])
        return qs

    def perform_create(self, serializer):
        org = self.get_tenant_organization()
        serializer.save(organization=org, worker=self.request.user)

    def perform_update(self, serializer):
        instance = serializer.instance
        if instance.status != EmployeeRequest.Status.PENDING:
            raise ValidationError("لا يمكن تعديل الطلب بعد اعتماده أو رفضه أو إلغائه.")
        role = normalize_role(self.request.user.role)
        if instance.worker_id != self.request.user.id and role not in {
            User.Role.FACTORY_OWNER,
            User.Role.MANAGER,
            User.Role.HR_MANAGER,
        }:
            raise PermissionDenied("ليست لديك صلاحية تعديل هذا الطلب.")
        serializer.save()

    def perform_destroy(self, instance):
        if instance.status != EmployeeRequest.Status.PENDING:
            raise ValidationError("لا يمكن حذف الطلب بعد اعتماده أو رفضه أو إلغائه.")
        role = normalize_role(self.request.user.role)
        if instance.worker_id != self.request.user.id and role not in {
            User.Role.FACTORY_OWNER,
            User.Role.HR_MANAGER,
        }:
            raise PermissionDenied("ليست لديك صلاحية حذف هذا الطلب.")
        super().perform_destroy(instance)

    @action(detail=True, methods=['post'], url_path='supervisor-approve')
    def supervisor_approve(self, request, pk=None):
        """POST /api/v1/requests/{id}/supervisor-approve/"""
        role = normalize_role(request.user.role)
        if role not in {
            User.Role.SUPERVISOR,
            User.Role.HR_MANAGER,
            User.Role.MANAGER,
            User.Role.FACTORY_OWNER,
        }:
            raise PermissionDenied("صلاحية الموافقة المبدئية للمشرف أو الإدارة فقط.")

        req_obj = self.get_object()
        if req_obj.status != EmployeeRequest.Status.PENDING:
            raise ValidationError("لا يمكن اعتماد هذا الطلب مبدئياً في حالته الحالية.")

        req_obj.status = EmployeeRequest.Status.SUPERVISOR_APPROVED
        req_obj.supervisor_approved_by = request.user
        req_obj.supervisor_approved_at = timezone.now()
        req_obj.save(update_fields=['status', 'supervisor_approved_by', 'supervisor_approved_at', 'updated_at'])

        _create_notification(
            req_obj.organization,
            req_obj.worker,
            title="موافقة مبدئية على طلبك",
            message=f"وافق المشرف مبدئياً على طلب ({req_obj.get_request_type_display()}).",
            payload={'request_id': str(req_obj.id)},
        )
        return Response({'success': True, 'request': EmployeeRequestSerializer(req_obj).data})

    @action(detail=True, methods=['post'], url_path='final-approve')
    def final_approve(self, request, pk=None):
        """POST /api/v1/requests/{id}/final-approve/"""
        role = normalize_role(request.user.role)
        if role not in {User.Role.HR_MANAGER, User.Role.MANAGER, User.Role.FACTORY_OWNER}:
            raise PermissionDenied("الاعتماد النهائي مقصور على الإدارة والموارد البشرية.")

        req_obj = self.get_object()
        if req_obj.status not in {EmployeeRequest.Status.PENDING, EmployeeRequest.Status.SUPERVISOR_APPROVED}:
            raise ValidationError("الطلب غير قابل للاعتماد النهائي في حالته الحالية.")

        req_obj.status = EmployeeRequest.Status.APPROVED
        req_obj.final_approved_by = request.user
        req_obj.approved_at = timezone.now()
        req_obj.save(update_fields=['status', 'final_approved_by', 'approved_at', 'updated_at'])

        employee_request_approved.send(
            sender=EmployeeRequestViewSet,
            employee_request=req_obj,
        )

        _create_notification(
            req_obj.organization,
            req_obj.worker,
            title="تم اعتماد طلبك نهائياً",
            message=f"تم اعتماد طلب ({req_obj.get_request_type_display()}) نهائياً.",
            payload={'request_id': str(req_obj.id), 'status': req_obj.status},
        )
        _audit(
            req_obj.organization,
            request.user,
            'REQUEST_FINAL_APPROVED',
            'EmployeeRequest',
            req_obj.id,
            f"{req_obj.request_type} - {req_obj.worker.email}",
            metadata={'request_type': req_obj.request_type},
            request=request,
        )
        return Response({'success': True, 'request': EmployeeRequestSerializer(req_obj).data})

    @action(detail=True, methods=['post'], url_path='reject')
    def reject(self, request, pk=None):
        """POST /api/v1/requests/{id}/reject/"""
        role = normalize_role(request.user.role)
        if role not in {
            User.Role.SUPERVISOR,
            User.Role.HR_MANAGER,
            User.Role.MANAGER,
            User.Role.FACTORY_OWNER,
        }:
            raise PermissionDenied("ليست لديك صلاحية رفض الطلبات.")

        req_obj = self.get_object()
        if req_obj.status in {EmployeeRequest.Status.APPROVED, EmployeeRequest.Status.REJECTED, EmployeeRequest.Status.CANCELLED}:
            raise ValidationError("لا يمكن رفض الطلب في حالته الحالية.")

        serializer = RejectRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        req_obj.status = EmployeeRequest.Status.REJECTED
        req_obj.rejection_reason = serializer.validated_data.get('rejection_reason', '')
        req_obj.save(update_fields=['status', 'rejection_reason', 'updated_at'])

        _create_notification(
            req_obj.organization,
            req_obj.worker,
            title="تم رفض طلبك",
            message=f"تم رفض طلب ({req_obj.get_request_type_display()}). {req_obj.rejection_reason}",
            payload={'request_id': str(req_obj.id), 'status': req_obj.status},
        )
        _audit(
            req_obj.organization,
            request.user,
            'REQUEST_REJECTED',
            'EmployeeRequest',
            req_obj.id,
            f"{req_obj.request_type} - {req_obj.worker.email}",
            metadata={'reason': req_obj.rejection_reason},
            request=request,
        )
        return Response({'success': True, 'request': EmployeeRequestSerializer(req_obj).data})


class TaskViewSet(TenantScopedViewMixin, viewsets.ModelViewSet):
    """إدارة المهام الميدانية /api/v1/tasks/"""
    queryset = Task.objects.select_related('assigned_to', 'created_by')
    serializer_class = TaskSerializer

    def get_permissions(self):
        if self.action in ('create', 'update', 'partial_update', 'destroy'):
            return [IsSupervisorOrAbove()]
        return [IsTenantUser()]

    def get_queryset(self):
        qs = super().get_queryset()
        user = self.request.user
        role = normalize_role(user.role)
        if role in {User.Role.WORKER, User.Role.SENIOR}:
            qs = qs.filter(assigned_to=user)
        elif self.request.query_params.get('mine') == 'true':
            qs = qs.filter(assigned_to=user)
        if self.request.query_params.get('status'):
            qs = qs.filter(status=self.request.query_params['status'])
        if self.request.query_params.get('priority'):
            qs = qs.filter(priority=self.request.query_params['priority'])
        return qs

    def perform_create(self, serializer):
        org = self.get_tenant_organization()
        task = serializer.save(organization=org, created_by=self.request.user)
        _create_notification(
            org,
            task.assigned_to,
            title=f"مهمة جديدة: {task.title}",
            message=f"تم إسناد مهمة جديدة لك (الأولوية: {task.get_priority_display()}).",
            category='TASK',
            payload={'task_id': str(task.id)},
        )

    @action(detail=True, methods=['patch'], url_path='progress')
    def update_progress(self, request, pk=None):
        """PATCH /api/v1/tasks/{id}/progress/"""
        task = self.get_object()
        role = normalize_role(request.user.role)
        if task.assigned_to_id != request.user.id and role not in {
            User.Role.FACTORY_OWNER,
            User.Role.MANAGER,
            User.Role.SUPERVISOR,
            User.Role.HR_MANAGER,
        }:
            raise PermissionDenied("ليست لديك صلاحية تحديث تقدم هذه المهمة.")

        serializer = TaskProgressSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        pct = serializer.validated_data['progress_pct']
        new_status = serializer.validated_data.get('status')

        task.progress_pct = pct
        if new_status:
            task.status = new_status
        elif pct == 100:
            task.status = Task.Status.DONE
        elif pct > 0 and task.status == Task.Status.TODO:
            task.status = Task.Status.IN_PROGRESS
        task.save(update_fields=['progress_pct', 'status', 'updated_at'])

        return Response({'success': True, 'task': TaskSerializer(task).data})
