from rest_framework import serializers

from apps.attendance.models import AttendanceLog


class ClockActionSerializer(serializers.Serializer):
    lat = serializers.FloatField(min_value=-90.0, max_value=90.0)
    lng = serializers.FloatField(min_value=-180.0, max_value=180.0)


class AttendanceLogSerializer(serializers.ModelSerializer):
    worker_name = serializers.SerializerMethodField()
    site_name = serializers.CharField(source='schedule.site.name', read_only=True)
    shift_name = serializers.CharField(source='schedule.shift_template.name', read_only=True)
    status_display = serializers.CharField(source='get_status_display', read_only=True)

    class Meta:
        model = AttendanceLog
        fields = [
            'id',
            'organization',
            'worker',
            'worker_name',
            'schedule',
            'site_name',
            'shift_name',
            'date',
            'clock_in',
            'clock_out',
            'clock_in_location',
            'clock_out_location',
            'active_hours',
            'rest_hours',
            'late_minutes',
            'overtime_minutes',
            'status',
            'status_display',
            'vest_verified',
            'created_at',
            'updated_at',
        ]
        read_only_fields = ['id', 'organization', 'created_at', 'updated_at']

    def get_worker_name(self, obj):
        return obj.worker.get_full_name() or obj.worker.email
