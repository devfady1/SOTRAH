from django.contrib import admin

from apps.iot_safety.models import SafetyAlert, VestAssignment, VestTelemetry, VitalThresholds


@admin.register(VitalThresholds)
class VitalThresholdsAdmin(admin.ModelAdmin):
    list_display = ('organization', 'hr_min', 'hr_max', 'temp_max', 'battery_low_pct')


@admin.register(VestAssignment)
class VestAssignmentAdmin(admin.ModelAdmin):
    list_display = ('vest', 'worker', 'organization', 'is_active', 'assigned_at')
    list_filter = ('organization', 'is_active')


@admin.register(VestTelemetry)
class VestTelemetryAdmin(admin.ModelAdmin):
    list_display = ('vest', 'worker', 'heart_rate', 'temp', 'battery', 'activity_state', 'timestamp')
    list_filter = ('organization', 'activity_state', 'is_fall')


@admin.register(SafetyAlert)
class SafetyAlertAdmin(admin.ModelAdmin):
    list_display = ('alert_type', 'severity', 'status', 'vest', 'worker', 'response_time_sec', 'created_at')
    list_filter = ('organization', 'alert_type', 'severity', 'status')
