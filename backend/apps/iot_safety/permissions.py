import hmac
from django.conf import settings
from rest_framework import permissions

from apps.accounts.permissions import is_tenant_member


class IsAuthenticatedUserOrIoTDevice(permissions.BasePermission):
    """
    يسمح باستقبال بيانات الـ IoT والـ SOS إما من:
    1) مستخدم منشأة موثق بـ JWT (مثل تطبيق Flutter للموبايل)
    2) جهاز سترة / بوابة حافة تحمل X-Device-Key أو X-Gateway-Token مطابقاً للمفتاح السري
    3) أو في وضع التجربة فقط عند تفعيل IOT_ALLOW_UNAUTHENTICATED_INGEST=True
    """
    message = "يتطلب مصادقة JWT صالحة أو مفتاح جهاز موثوق (X-Device-Key)."

    def has_permission(self, request, view):
        if getattr(settings, 'IOT_ALLOW_UNAUTHENTICATED_INGEST', False):
            return True

        if is_tenant_member(request.user):
            return True

        expected_key = getattr(settings, 'IOT_DEVICE_API_KEY', '') or ''
        provided_key = (
            request.headers.get('X-Device-Key')
            or request.headers.get('X-Gateway-Token')
            or ''
        )
        if expected_key and provided_key and hmac.compare_digest(provided_key, expected_key):
            return True

        return False
