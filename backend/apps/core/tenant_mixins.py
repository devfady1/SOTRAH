import uuid
from django.db import models
from rest_framework import serializers
from rest_framework.exceptions import PermissionDenied

from apps.accounts.models import User
from apps.core.models import Organization, TimeStampedModel


class TenantModel(TimeStampedModel):
    """
    نموذج أساسي مجرد لكل كيانات المنشآت (Multi-Tenant Base Model).
    يفرض وجود UUID ومعرّف المنشأة المفهرس لعزل البيانات بين الشركات.
    """
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    organization = models.ForeignKey(
        Organization,
        on_delete=models.CASCADE,
        db_index=True,
        verbose_name="المنشأة / الشركة",
    )

    class Meta:
        abstract = True


class TenantScopedViewMixin:
    """
    ميكسن عزل المستأجرين للـ Views/ViewSets:
    - يمنع SUPER_ADMIN أو أي مستخدم بلا منشأة من الوصول المباشر لمسارات التشغيل الداخلي.
    - يفلتر كل Queryset بـ organization=request.user.organization تلقائياً.
    - يحقن organization تلقائياً عند الإنشاء.
    """

    def get_tenant_organization(self):
        user = getattr(self.request, 'user', None)
        if not user or not user.is_authenticated:
            raise PermissionDenied("يجب تسجيل الدخول أولاً.")
        if user.role == User.Role.SUPER_ADMIN:
            raise PermissionDenied("حساب مالك المنصة (SUPER_ADMIN) لا يدخل مسارات التشغيل الداخلي للمنشآت.")
        if not getattr(user, 'organization_id', None):
            raise PermissionDenied("الحساب غير مرتبط بأي منشأة.")
        return user.organization

    def get_queryset(self):
        org = self.get_tenant_organization()
        qs = super().get_queryset()
        return qs.filter(organization=org)

    def perform_create(self, serializer):
        org = self.get_tenant_organization()
        serializer.save(organization=org)


class TenantOwnedFieldValidationMixin:
    """
    أدوات مساعدة للـ Serializers للتحقق من أن العلاقات الخارجية تنتمي لنفس المنشأة.
    """

    def get_request_organization(self):
        request = self.context.get('request') if hasattr(self, 'context') else None
        user = getattr(request, 'user', None) if request else None
        if user and getattr(user, 'organization_id', None):
            return user.organization
        return None

    def assert_same_org(self, obj, field_name: str):
        if obj is None:
            return
        org = self.get_request_organization()
        if org is None:
            return
        obj_org_id = getattr(obj, 'organization_id', None)
        if obj_org_id != org.id:
            raise serializers.ValidationError({
                field_name: "العنصر المحدد لا ينتمي لنفس المنشأة."
            })
