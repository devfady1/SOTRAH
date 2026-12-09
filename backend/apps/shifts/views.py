from collections import defaultdict
from datetime import timedelta

from django.db import transaction
from django.db.models import Q
from django.utils import timezone
from rest_framework import permissions, status, views, viewsets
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
from apps.core.tenant_mixins import TenantScopedViewMixin
from apps.org_structure.models import ExternalSite, WorkLine
from apps.shifts.models import ShiftTemplate, TemporaryTransfer, WorkerSchedule
from apps.shifts.serializers import (
    BulkScheduleItemSerializer,
    ShiftTemplateSerializer,
    TemporaryTransferSerializer,
    WorkerScheduleSerializer,
)


class ShiftTemplateViewSet(TenantScopedViewMixin, viewsets.ModelViewSet):
    """إدارة قوالب الورديات /api/v1/shifts/templates/"""
    queryset = ShiftTemplate.objects.all()
    serializer_class = ShiftTemplateSerializer

    def get_permissions(self):
        if self.request.method in permissions.SAFE_METHODS:
            return [IsTenantUser()]
        return [IsManagementOrHR()]


class WorkerScheduleViewSet(TenantScopedViewMixin, viewsets.ModelViewSet):
    """إدارة جداول ورديات العمال + Bulk Builder /api/v1/shifts/schedules/"""
    queryset = WorkerSchedule.objects.select_related('worker', 'site', 'work_line', 'shift_template')
    serializer_class = WorkerScheduleSerializer

    def get_permissions(self):
        if self.request.method in permissions.SAFE_METHODS:
            return [IsTenantUser()]
        return [IsManagementOrHR()]

    def get_queryset(self):
        qs = super().get_queryset()
        user = self.request.user
        role = normalize_role(user.role)
        if role == User.Role.WORKER:
            qs = qs.filter(worker=user)
        elif role == User.Role.SUPERVISOR:
            qs = qs.filter(Q(site__work_lines__supervisor=user) | Q(worker=user)).distinct()
        elif role == User.Role.SENIOR:
            qs = qs.filter(Q(work_line__senior=user) | Q(worker=user)).distinct()

        params = self.request.query_params
        if params.get('date_from'):
            qs = qs.filter(date__gte=params['date_from'])
        if params.get('date_to'):
            qs = qs.filter(date__lte=params['date_to'])
        if params.get('site'):
            qs = qs.filter(site_id=params['site'])
        if params.get('worker'):
            qs = qs.filter(worker_id=params['worker'])
        return qs

    def list(self, request, *args, **kwargs):
        view_mode = request.query_params.get('view')
        if view_mode in ('employee', 'shift'):
            qs = self.filter_queryset(self.get_queryset())
            serialized = self.get_serializer(qs, many=True).data
            grouped = defaultdict(list)
            for row in serialized:
                key = row['worker'] if view_mode == 'employee' else (row['shift_template'] or 'REST_DAY')
                grouped[str(key)].append(row)
            return Response({
                'success': True,
                'view': view_mode,
                'groups': dict(grouped),
            })
        return super().list(request, *args, **kwargs)

    @action(detail=False, methods=['post'], url_path='bulk')
    def bulk_upsert(self, request):
        """
        POST /api/v1/shifts/schedules/bulk/
        يدعم إنشاء/تحديث دفعة كاملة من جداول الورديات في شاشة Schedule Builder.
        """
        org = self.get_tenant_organization()
        items = request.data.get('schedules') if isinstance(request.data, dict) else request.data
        if not isinstance(items, list) or not items:
            raise ValidationError({'schedules': 'يرجى إرسال قائمة غير فارغة من الجداول.'})

        serializer = BulkScheduleItemSerializer(data=items, many=True, context={'request': request})
        serializer.is_valid(raise_exception=True)

        created_count = 0
        updated_count = 0
        result_ids = []

        with transaction.atomic():
            for item in serializer.validated_data:
                worker = User.objects.filter(id=item['worker'], organization=org).first()
                site = ExternalSite.objects.filter(id=item['site'], organization=org).first()
                if not worker or not site:
                    raise ValidationError('العامل أو الموقع غير موجود ضمن منشأتك.')

                work_line = None
                if item.get('work_line'):
                    work_line = WorkLine.objects.filter(id=item['work_line'], organization=org).first()
                    if not work_line:
                        raise ValidationError('خط العمل غير موجود ضمن منشأتك.')

                shift_template = None
                if item.get('shift_template'):
                    shift_template = ShiftTemplate.objects.filter(id=item['shift_template'], organization=org).first()
                    if not shift_template:
                        raise ValidationError('قالب الوردية غير موجود ضمن منشأتك.')

                if not item['is_rest_day'] and not shift_template:
                    raise ValidationError('يجب تحديد shift_template لأيام العمل.')

                obj, created = WorkerSchedule.objects.update_or_create(
                    organization=org,
                    worker=worker,
                    date=item['date'],
                    defaults={
                        'site': site,
                        'work_line': work_line,
                        'shift_template': shift_template,
                        'is_rest_day': item['is_rest_day'],
                    },
                )
                result_ids.append(obj.id)
                if created:
                    created_count += 1
                else:
                    updated_count += 1

        saved = WorkerSchedule.objects.filter(id__in=result_ids).select_related(
            'worker', 'site', 'work_line', 'shift_template'
        )
        return Response(
            {
                'success': True,
                'created': created_count,
                'updated': updated_count,
                'results': WorkerScheduleSerializer(saved, many=True).data,
            },
            status=status.HTTP_200_OK,
        )


class MyScheduleView(views.APIView):
    """GET /api/v1/shifts/my-schedule/?period=week|month"""
    permission_classes = [IsTenantUser]

    def get(self, request):
        today = timezone.localdate()
        period = request.query_params.get('period', 'week')
        days = 30 if period == 'month' else 7
        date_from = request.query_params.get('date_from') or today
        date_to = request.query_params.get('date_to') or (today + timedelta(days=days - 1))

        schedules = (
            WorkerSchedule.objects.select_related('site', 'work_line', 'shift_template')
            .filter(
                organization=request.user.organization,
                worker=request.user,
                date__gte=date_from,
                date__lte=date_to,
            )
            .order_by('date')
        )
        return Response({
            'success': True,
            'period': period,
            'schedules': WorkerScheduleSerializer(schedules, many=True).data,
        })


class TemporaryTransferViewSet(TenantScopedViewMixin, viewsets.ModelViewSet):
    """
    إدارة التنقلات المؤقتة بين خطوط العمل والمواقع.
    /api/v1/shifts/transfers/
    متاح لـ FACTORY_OWNER, MANAGER, HR_MANAGER, و SUPERVISOR داخل موقعه فقط.
    """
    queryset = TemporaryTransfer.objects.select_related(
        'worker', 'from_line__site', 'to_line__site', 'assigned_by'
    )
    serializer_class = TemporaryTransferSerializer

    def get_permissions(self):
        if self.request.method in permissions.SAFE_METHODS:
            return [IsTenantUser()]
        return [IsSupervisorOrAbove()]

    def get_queryset(self):
        qs = super().get_queryset()
        user = self.request.user
        role = normalize_role(user.role)
        if role == User.Role.WORKER:
            qs = qs.filter(worker=user)
        elif role == User.Role.SUPERVISOR:
            qs = qs.filter(
                Q(from_line__supervisor=user)
                | Q(from_line__site__work_lines__supervisor=user)
                | Q(to_line__supervisor=user)
            ).distinct()
        return qs

    def perform_create(self, serializer):
        org = self.get_tenant_organization()
        user = self.request.user
        role = normalize_role(user.role)
        if role == User.Role.SAFETY_MEDICAL:
            raise PermissionDenied("مسؤول السلامة لا يصدر قرارات نقل إدارية.")
        if role == User.Role.SUPERVISOR:
            from_line = serializer.validated_data.get('from_line')
            is_his_site = WorkLine.objects.filter(
                site=from_line.site,
                supervisor=user,
            ).exists()
            if not is_his_site and from_line.supervisor_id != user.id:
                raise PermissionDenied("المشرف يمكنه إصدار نقل مؤقت من موقعه فقط.")
        serializer.save(organization=org, assigned_by=user)
