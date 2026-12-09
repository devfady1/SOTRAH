from django.urls import include, path
from rest_framework.routers import DefaultRouter

from apps.org_structure.views import DepartmentViewSet, ExternalSiteViewSet, WorkLineViewSet

app_name = 'org_structure'

router = DefaultRouter()
router.register(r'departments', DepartmentViewSet, basename='department')
router.register(r'sites', ExternalSiteViewSet, basename='site')
router.register(r'work-lines', WorkLineViewSet, basename='work_line')

urlpatterns = [
    path('', include(router.urls)),
]
