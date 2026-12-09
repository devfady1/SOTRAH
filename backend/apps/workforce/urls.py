from django.urls import include, path
from rest_framework.routers import DefaultRouter

from apps.workforce.views import EmployeeProfileViewSet, MyEmployeeProfileView

app_name = 'workforce'

router = DefaultRouter()
router.register(r'employees', EmployeeProfileViewSet, basename='employee')

urlpatterns = [
    path('me/', MyEmployeeProfileView.as_view(), name='my_profile'),
    path('', include(router.urls)),
]
