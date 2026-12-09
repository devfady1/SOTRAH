from django.db.models import Q, Sum
from django.utils import timezone
from rest_framework import generics, status, views
from rest_framework.response import Response

from apps.accounts.models import User
from apps.accounts.permissions import IsTenantUser, normalize_role
from apps.attendance.models import AttendanceLog
from apps.attendance.serializers import AttendanceLogSerializer, ClockActionSerializer
from apps.attendance.services import perform_clock_in, perform_clock_out
from apps.core.tenant_mixins import TenantScopedViewMixin


class ClockInView(views.APIView):
    """POST /api/v1/attendance/clock-in/"""
    permission_classes = [IsTenantUser]

    def post(self, request):
        serializer = ClockActionSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        log = perform_clock_in(
            request.user,
            lat=serializer.validated_data['lat'],
            lng=serializer.validated_data['lng'],
        )
        return Response(
            {
                'success': True,
                'message': 'تم تسجيل الحضور بنجاح.',
                'attendance': AttendanceLogSerializer(log).data,
            },
            status=status.HTTP_201_CREATED,
        )


class ClockOutView(views.APIView):
    """POST /api/v1/attendance/clock-out/"""
    permission_classes = [IsTenantUser]

    def post(self, request):
        serializer = ClockActionSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        log = perform_clock_out(
            request.user,
            lat=serializer.validated_data['lat'],
            lng=serializer.validated_data['lng'],
        )
        return Response(
            {
                'success': True,
                'message': 'تم تسجيل الانصراف بنجاح.',
                'attendance': AttendanceLogSerializer(log).data,
            },
            status=status.HTTP_200_OK,
        )


class AttendanceLogListView(TenantScopedViewMixin, generics.ListAPIView):
    """GET /api/v1/attendance/logs/"""
    permission_classes = [IsTenantUser]
    queryset = AttendanceLog.objects.select_related(
        'worker',
        'worker__employee_profile',
        'schedule__site',
        'schedule__shift_template',
    )
    serializer_class = AttendanceLogSerializer

    def get_queryset(self):
        qs = super().get_queryset()
        user = self.request.user
        role = normalize_role(user.role)
        if role == User.Role.WORKER:
            qs = qs.filter(worker=user)
        elif role == User.Role.SUPERVISOR:
            qs = qs.filter(
                Q(worker=user) | Q(schedule__site__work_lines__supervisor=user)
            ).distinct()
        elif role == User.Role.SENIOR:
            qs = qs.filter(
                Q(worker=user) | Q(schedule__work_line__senior=user)
            ).distinct()

        params = self.request.query_params
        if params.get('date_from'):
            qs = qs.filter(date__gte=params['date_from'])
        if params.get('date_to'):
            qs = qs.filter(date__lte=params['date_to'])
        if params.get('site'):
            qs = qs.filter(schedule__site_id=params['site'])
        if params.get('department'):
            qs = qs.filter(worker__employee_profile__department_id=params['department'])
        if params.get('worker'):
            qs = qs.filter(worker_id=params['worker'])
        if params.get('status'):
            qs = qs.filter(status=params['status'])
        return qs


class MyAttendanceSummaryView(views.APIView):
    """GET /api/v1/attendance/my-summary/?month=&year="""
    permission_classes = [IsTenantUser]

    def get(self, request):
        today = timezone.localdate()
        try:
            month = int(request.query_params.get('month', today.month))
            year = int(request.query_params.get('year', today.year))
        except ValueError:
            return Response({'success': False, 'message': 'قيم الشهر والسنة غير صالحة.'}, status=400)

        logs = AttendanceLog.objects.filter(
            organization=request.user.organization,
            worker=request.user,
            date__month=month,
            date__year=year,
        )
        agg = logs.aggregate(
            active_hours=Sum('active_hours'),
            rest_hours=Sum('rest_hours'),
            late_minutes=Sum('late_minutes'),
            overtime_minutes=Sum('overtime_minutes'),
        )
        return Response({
            'success': True,
            'month': month,
            'year': year,
            'total_days': logs.count(),
            'on_time_days': logs.filter(status=AttendanceLog.Status.ON_TIME).count(),
            'late_days': logs.filter(status=AttendanceLog.Status.LATE).count(),
            'absent_days': logs.filter(status=AttendanceLog.Status.ABSENT).count(),
            'early_out_days': logs.filter(status=AttendanceLog.Status.EARLY_OUT).count(),
            'active_hours': float(agg['active_hours'] or 0),
            'rest_hours': float(agg['rest_hours'] or 0),
            'late_minutes': int(agg['late_minutes'] or 0),
            'overtime_minutes': int(agg['overtime_minutes'] or 0),
            'logs': AttendanceLogSerializer(logs, many=True).data,
        })
