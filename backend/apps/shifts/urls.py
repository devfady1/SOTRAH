from django.urls import include, path
from rest_framework.routers import DefaultRouter

from apps.shifts.views import (
    MyScheduleView,
    ShiftTemplateViewSet,
    TemporaryTransferViewSet,
    WorkerScheduleViewSet,
)

app_name = 'shifts'

router = DefaultRouter()
router.register(r'templates', ShiftTemplateViewSet, basename='shift_template')
router.register(r'schedules', WorkerScheduleViewSet, basename='worker_schedule')
router.register(r'transfers', TemporaryTransferViewSet, basename='temporary_transfer')

urlpatterns = [
    path('my-schedule/', MyScheduleView.as_view(), name='my_schedule'),
    path('', include(router.urls)),
]
