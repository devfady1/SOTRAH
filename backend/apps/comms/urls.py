from django.urls import include, path
from rest_framework.routers import DefaultRouter

from apps.comms.views import (
    AnnouncementViewSet,
    NotificationListView,
    NotificationMarkAllReadView,
    NotificationMarkReadView,
    RegisterFCMDeviceView,
    WorkerNoteViewSet,
)

app_name = 'comms'

router = DefaultRouter()
router.register(r'notes', WorkerNoteViewSet, basename='worker_note')
router.register(r'announcements', AnnouncementViewSet, basename='announcement')

urlpatterns = [
    path('notifications/', NotificationListView.as_view(), name='notifications_list'),
    path('notifications/read-all/', NotificationMarkAllReadView.as_view(), name='notifications_read_all'),
    path('notifications/<uuid:pk>/read/', NotificationMarkReadView.as_view(), name='notification_read'),
    path('devices/register-fcm/', RegisterFCMDeviceView.as_view(), name='register_fcm'),
    path('', include(router.urls)),
]
