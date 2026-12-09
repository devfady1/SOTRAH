from django.contrib import admin

from apps.comms.models import Announcement, DeviceFCMToken, Notification, WorkerNote


@admin.register(WorkerNote)
class WorkerNoteAdmin(admin.ModelAdmin):
    list_display = ('category', 'status', 'is_anonymous', 'work_line', 'organization', 'created_at')
    list_filter = ('organization', 'category', 'status', 'is_anonymous')


@admin.register(Announcement)
class AnnouncementAdmin(admin.ModelAdmin):
    list_display = ('title', 'is_emergency', 'target_department', 'organization', 'created_at')
    list_filter = ('organization', 'is_emergency')


@admin.register(Notification)
class NotificationAdmin(admin.ModelAdmin):
    list_display = ('title', 'user', 'priority', 'category', 'is_read', 'organization')
    list_filter = ('organization', 'priority', 'is_read')


@admin.register(DeviceFCMToken)
class DeviceFCMTokenAdmin(admin.ModelAdmin):
    list_display = ('user', 'platform', 'is_active', 'organization')
    list_filter = ('organization', 'platform', 'is_active')
