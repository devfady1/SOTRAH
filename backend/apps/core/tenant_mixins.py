import uuid
from django.db import models
from django.utils import timezone
from rest_framework import serializers
from rest_framework.exceptions import PermissionDenied, ValidationError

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


def parse_month_year_params(request):
    """يقرأ معاملات month و year من query_params بأمان مع التحقق من صحتها (400 عند الخطأ)."""
    today = timezone.localdate()
    raw_month = request.query_params.get('month')
    raw_year = request.query_params.get('year')

    try:
        month = int(raw_month) if raw_month not in (None, '') else today.month
        year = int(raw_year) if raw_year not in (None, '') else today.year
    except (TypeError, ValueError):
        raise ValidationError({'detail': 'قيم month و year يجب أن تكون أرقاماً صحيحة.'})

    if not (1 <= month <= 12):
        raise ValidationError({'month': 'قيمة الشهر يجب أن تكون بين 1 و 12.'})
    if not (2000 <= year <= 2100):
        raise ValidationError({'year': 'قيمة السنة غير صالحة.'})
    return month, year
