from datetime import datetime, timedelta
from decimal import Decimal, ROUND_HALF_UP

from django.apps import apps
from django.conf import settings
from django.db import transaction
from django.utils import timezone
from rest_framework.exceptions import ValidationError

from apps.attendance.models import AttendanceLog
from apps.core.geo import make_point_geojson, site_contains_point
from apps.shifts.models import TemporaryTransfer, WorkerSchedule


def _shift_bounds(schedule: WorkerSchedule):
    """يحسب بداية ونهاية الوردية بتوقيت النظام المحلي مع دعم الورديات الليلية."""
    tz = timezone.get_current_timezone()
    shift = schedule.shift_template
    start_naive = datetime.combine(schedule.date, shift.start_time)
    end_naive = datetime.combine(schedule.date, shift.end_time)
    if shift.end_time <= shift.start_time:
        end_naive += timedelta(days=1)
    return timezone.make_aware(start_naive, tz), timezone.make_aware(end_naive, tz)


def _check_vest_binding(organization, worker) -> bool:
    """يفحص وجود سترة ذكية نشطة ومرتبطة بالعامل من تطبيق iot_safety بأمان."""
    if not apps.is_installed('apps.iot_safety'):
        return False
    from apps.iot_safety.models import VestAssignment

    return VestAssignment.objects.filter(
        organization=organization,
        worker=worker,
        is_active=True,
    ).exists()


def _validate_geofence_for_worker(organization, worker, site, lat: float, lng: float, now):
    """يتحقق من موقع العامل داخل حدود الموقع أو موقع النقل المؤقت النشط."""
    if site_contains_point(site, lat, lng):
        return site, False

    active_transfers = (
        TemporaryTransfer.objects.select_related('to_line__site')
        .filter(
            organization=organization,
            worker=worker,
            is_active=True,
            start_dt__lte=now,
            end_dt__gte=now,
        )
    )
    for transfer in active_transfers:
        dest_site = transfer.to_line.site
        if site_contains_point(dest_site, lat, lng):
            return dest_site, True

    raise ValidationError({
        'location': f"أنت خارج النطاق الجغرافي المسموح لموقع '{site.name}'."
    })


def perform_clock_in(worker, lat: float, lng: float, now=None) -> AttendanceLog:
    """تسجيل حضور العامل مع التحقق الجغرافي بـ Geofence وربط السترة."""
    org = worker.organization
    if not org:
        raise ValidationError("المستخدم غير مرتبط بمنشأة.")

    now = now or timezone.now()
    local_now = timezone.localtime(now)
    today = local_now.date()

    schedule = (
        WorkerSchedule.objects.select_related('site', 'shift_template')
        .filter(organization=org, worker=worker, date=today)
        .first()
    )
    if not schedule:
        raise ValidationError("لا يوجد جدول وردية مسجل لك اليوم.")
    if schedule.is_rest_day or not schedule.shift_template:
        raise ValidationError("اليوم مسجل كـ يوم راحة أسبوعية.")

    existing = AttendanceLog.objects.filter(organization=org, worker=worker, date=today).first()
    if existing and existing.clock_in is not None:
        raise ValidationError("تم تسجيل حضورك بالفعل لهذا اليوم.")

    matched_site, _ = _validate_geofence_for_worker(org, worker, schedule.site, lat, lng, now)
    vest_verified = _check_vest_binding(org, worker)
    require_vest = bool(
        getattr(matched_site, 'require_vest_for_clock_in', False)
        or getattr(settings, 'ATTENDANCE_REQUIRE_VEST', False)
    )
    if require_vest and not vest_verified:
        raise ValidationError({
            'vest': "لا يمكن تسجيل الحضور قبل ربط السترة الذكية الخاصة بك لهذا الموقع."
        })

    shift_start, _ = _shift_bounds(schedule)
    grace_minutes = getattr(matched_site, 'grace_period_minutes', 15)
    deadline = shift_start + timedelta(minutes=grace_minutes)

    if local_now > deadline:
        late_minutes = int((local_now - shift_start).total_seconds() // 60)
        log_status = AttendanceLog.Status.LATE
    else:
        late_minutes = 0
        log_status = AttendanceLog.Status.ON_TIME

    point = make_point_geojson(lat, lng)

    with transaction.atomic():
        if existing:
            existing.schedule = schedule
            existing.clock_in = now
            existing.clock_in_location = point
            existing.late_minutes = late_minutes
            existing.status = log_status
            existing.vest_verified = vest_verified
            existing.save()
            return existing

        return AttendanceLog.objects.create(
            organization=org,
            worker=worker,
            schedule=schedule,
            date=today,
            clock_in=now,
            clock_in_location=point,
            late_minutes=late_minutes,
            status=log_status,
            vest_verified=vest_verified,
        )


def perform_clock_out(worker, lat: float, lng: float, now=None) -> AttendanceLog:
    """تسجيل انصراف العامل وحساب ساعات العمل الفعلية vs الراحة والإضافي."""
    org = worker.organization
    if not org:
        raise ValidationError("المستخدم غير مرتبط بمنشأة.")

    now = now or timezone.now()
    local_now = timezone.localtime(now)
    today = local_now.date()

    log = (
        AttendanceLog.objects.select_related('schedule__site', 'schedule__shift_template')
        .filter(organization=org, worker=worker, clock_in__isnull=False, clock_out__isnull=True)
        .order_by('-date')
        .first()
    )
    if not log:
        raise ValidationError("لا يوجد سجل حضور مفتوح لتسجيل الانصراف عليه.")

    if log.schedule and log.schedule.site:
        _validate_geofence_for_worker(org, worker, log.schedule.site, lat, lng, now)

    total_seconds = max(0.0, (now - log.clock_in).total_seconds())
    total_hours = Decimal(str(total_seconds / 3600.0)).quantize(Decimal('0.01'), rounding=ROUND_HALF_UP)

    rest_hours = Decimal('0.00')
    active_hours = total_hours

    if apps.is_installed('apps.iot_safety'):
        from apps.iot_safety.models import VestTelemetry

        telemetry_qs = VestTelemetry.objects.filter(
            organization=org,
            worker=worker,
            timestamp__gte=log.clock_in,
            timestamp__lte=now,
        )
        total_readings = telemetry_qs.count()
        if total_readings > 0:
            rest_readings = telemetry_qs.filter(activity_state__in=['RESTING', 'IDLE']).count()
            rest_ratio = Decimal(rest_readings) / Decimal(total_readings)
            rest_hours = (total_hours * rest_ratio).quantize(Decimal('0.01'), rounding=ROUND_HALF_UP)
            active_hours = max(Decimal('0.00'), total_hours - rest_hours)

    overtime_minutes = 0
    new_status = log.status
    if log.schedule and log.schedule.shift_template:
        _, shift_end = _shift_bounds(log.schedule)
        if local_now > shift_end:
            overtime_minutes = int((local_now - shift_end).total_seconds() // 60)
        elif local_now < shift_end - timedelta(minutes=5):
            new_status = AttendanceLog.Status.EARLY_OUT

    log.clock_out = now
    log.clock_out_location = make_point_geojson(lat, lng)
    log.active_hours = active_hours
    log.rest_hours = rest_hours
    log.overtime_minutes = overtime_minutes
    log.status = new_status
    log.save()
    return log
