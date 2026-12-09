from django.db.models import Q
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import generics, permissions, status, views, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied
from rest_framework.response import Response

from apps.accounts.models import User
from apps.accounts.permissions import (
    IsManagementOrHR,
    IsSupervisorOrAbove,
    IsTenantUser,
    normalize_role,
)
from apps.comms.models import Announcement, DeviceFCMToken, Notification, WorkerNote
from apps.comms.serializers import (
    AnnouncementSerializer,
    DeviceFCMTokenSerializer,
    NotificationSerializer,
    WorkerNoteSerializer,
)
from apps.core.tenant_mixins import TenantScopedViewMixin


class WorkerNoteViewSet(TenantScopedViewMixin, viewsets.ModelViewSet):
    """
    GET/POST/PATCH /api/v1/comms/notes/
    - FEEDBACK / COMPLAINT: يراها FACTORY_OWNER, MANAGER, HR_MANAGER فقط (وصاحبها العامل).
    - SUPERVISOR / SENIOR: يرون MALFUNCTION فقط ضمن نطاق موقعهم/خطهم.
    - WORKER: يرى ملاحظاته التي أرسلها بنفسه فقط.
    - عند is_anonymous=True يُحجب author تماماً عن الجميع.
    """
    permission_classes = [IsTenantUser]
    queryset = WorkerNote.objects.select_related('work_line', 'work_line__site', 'author')
    serializer_class = WorkerNoteSerializer
    http_method_names = ['get', 'post', 'patch', 'head', 'options']

    def get_queryset(self):
        qs = super().get_queryset()
        user = self.request.user
        role = normalize_role(user.role)

        if role in {User.Role.FACTORY_OWNER, User.Role.MANAGER, User.Role.HR_MANAGER}:
            pass
        elif role == User.Role.SUPERVISOR:
            qs = qs.filter(
                category=WorkerNote.Category.MALFUNCTION
            ).filter(
                Q(work_line__supervisor=user)
                | Q(work_line__site__work_lines__supervisor=user)
                | Q(work_line__isnull=True)
            ).distinct()
        elif role == User.Role.SENIOR:
            qs = qs.filter(
                category=WorkerNote.Category.MALFUNCTION
            ).filter(
                Q(work_line__senior=user) | Q(work_line__isnull=True)
            ).distinct()
        elif role == User.Role.SAFETY_MEDICAL:
            qs = qs.filter(category=WorkerNote.Category.MALFUNCTION)
        else:
            qs = qs.filter(author=user)

        if self.request.query_params.get('category'):
            qs = qs.filter(category=self.request.query_params['category'])
        if self.request.query_params.get('status'):
            qs = qs.filter(status=self.request.query_params['status'])
        return qs

    def perform_create(self, serializer):
        org = self.get_tenant_organization()
        serializer.save(organization=org, author=self.request.user)

    def perform_update(self, serializer):
        role = normalize_role(self.request.user.role)
        if role not in {
            User.Role.FACTORY_OWNER,
            User.Role.MANAGER,
            User.Role.HR_MANAGER,
            User.Role.SUPERVISOR,
        }:
            raise PermissionDenied("ليست لديك صلاحية تحديث حالة البلاغ.")
        new_status = serializer.validated_data.get('status', serializer.instance.status)
        serializer.save(
            status=new_status,
            is_anonymous=serializer.instance.is_anonymous,
            category=serializer.instance.category,
            content=serializer.instance.content,
            work_line=serializer.instance.work_line,
            image=serializer.instance.image,
        )


class AnnouncementViewSet(TenantScopedViewMixin, viewsets.ModelViewSet):
    """GET/POST /api/v1/comms/announcements/"""
    queryset = Announcement.objects.select_related('target_department', 'created_by')
    serializer_class = AnnouncementSerializer
    http_method_names = ['get', 'post', 'head', 'options']

    def get_permissions(self):
        if self.request.method in permissions.SAFE_METHODS:
            return [IsTenantUser()]
        return [IsSupervisorOrAbove()]

    def get_queryset(self):
        qs = super().get_queryset()
        user = self.request.user
        role = normalize_role(user.role)
        if role in {User.Role.WORKER, User.Role.SENIOR}:
            profile = getattr(user, 'employee_profile', None)
            dept_id = profile.department_id if profile else None
            if dept_id:
                qs = qs.filter(Q(target_department__isnull=True) | Q(target_department_id=dept_id))
            else:
                qs = qs.filter(target_department__isnull=True)
        return qs

    def perform_create(self, serializer):
        org = self.get_tenant_organization()
        serializer.save(organization=org, created_by=self.request.user)


class NotificationListView(TenantScopedViewMixin, generics.ListAPIView):
    """GET /api/v1/comms/notifications/"""
    permission_classes = [IsTenantUser]
    queryset = Notification.objects.all()
    serializer_class = NotificationSerializer

    def get_queryset(self):
        qs = super().get_queryset().filter(user=self.request.user)
        if self.request.query_params.get('unread_only') == 'true':
            qs = qs.filter(is_read=False)
        return qs


class NotificationMarkReadView(TenantScopedViewMixin, views.APIView):
    """POST /api/v1/comms/notifications/{id}/read/"""
    permission_classes = [IsTenantUser]

    def post(self, request, pk):
        org = self.get_tenant_organization()
        notif = get_object_or_404(Notification, id=pk, organization=org, user=request.user)
        if not notif.is_read:
            notif.is_read = True
            notif.read_at = timezone.now()
            notif.save(update_fields=['is_read', 'read_at', 'updated_at'])
        return Response({'success': True, 'notification': NotificationSerializer(notif).data})


class NotificationMarkAllReadView(TenantScopedViewMixin, views.APIView):
    """POST /api/v1/comms/notifications/read-all/"""
    permission_classes = [IsTenantUser]

    def post(self, request):
        org = self.get_tenant_organization()
        updated = Notification.objects.filter(
            organization=org,
            user=request.user,
            is_read=False,
        ).update(is_read=True, read_at=timezone.now())
        return Response({'success': True, 'marked_read': updated})


class RegisterFCMDeviceView(TenantScopedViewMixin, views.APIView):
    """POST /api/v1/comms/devices/register-fcm/"""
    permission_classes = [IsTenantUser]

    def post(self, request):
        org = self.get_tenant_organization()
        serializer = DeviceFCMTokenSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        token_obj, _ = DeviceFCMToken.objects.update_or_create(
            organization=org,
            user=request.user,
            token=serializer.validated_data['token'],
            defaults={
                'platform': serializer.validated_data.get('platform', DeviceFCMToken.Platform.ANDROID),
                'is_active': True,
            },
        )
        return Response(
            {'success': True, 'device': DeviceFCMTokenSerializer(token_obj).data},
            status=status.HTTP_201_CREATED,
        )
