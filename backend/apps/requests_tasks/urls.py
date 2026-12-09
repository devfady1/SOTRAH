from django.urls import include, path
from rest_framework.routers import DefaultRouter

from apps.requests_tasks.views import EmployeeRequestViewSet, TaskViewSet

app_name = 'requests_tasks'

router = DefaultRouter()
router.register(r'requests', EmployeeRequestViewSet, basename='employee_request')
router.register(r'tasks', TaskViewSet, basename='task')

urlpatterns = [
    path('', include(router.urls)),
]
