import logging
from django.apps import apps
from django.conf import settings

logger = logging.getLogger(__name__)


def send_push_to_organization_safety(organization, title: str, body: str, data: dict = None) -> dict:
    """
    يرسل إشعار Push عبر Firebase Cloud Messaging لأجهزة المشرفين وفريق السلامة.
    يعمل بـ Mock Mode آمن عند عدم توفر مفتاح Firebase أو مكتبة firebase_admin في التطوير.
    """
    if not apps.is_installed('apps.comms'):
        return {'mode': 'skipped', 'sent': 0}

    from apps.accounts.models import User
    from apps.accounts.permissions import normalize_role
    from apps.comms.models import DeviceFCMToken

    target_user_ids = [
        u.id
        for u in User.objects.filter(organization=organization, is_active=True)
        if normalize_role(u.role) in {User.Role.FACTORY_OWNER, User.Role.SAFETY_MEDICAL, User.Role.SUPERVISOR}
    ]
    tokens = list(
        DeviceFCMToken.objects.filter(
            organization=organization,
            user_id__in=target_user_ids,
            is_active=True,
        ).values_list('token', flat=True)
    )
    if not tokens:
        return {'mode': 'mock', 'sent': 0, 'reason': 'no_registered_tokens'}

    creds_path = getattr(settings, 'FCM_CREDENTIALS_PATH', '')
    if not creds_path:
        logger.info("[FCM MOCK] title=%s tokens=%d", title, len(tokens))
        return {'mode': 'mock', 'sent': len(tokens), 'title': title, 'data': data or {}}

    try:
        import firebase_admin
        from firebase_admin import credentials, messaging

        if not firebase_admin._apps:
            cred = credentials.Certificate(creds_path)
            firebase_admin.initialize_app(cred)

        str_data = {str(k): str(v) for k, v in (data or {}).items()}
        message = messaging.MulticastMessage(
            notification=messaging.Notification(title=title, body=body),
            data=str_data,
            tokens=tokens,
        )
        batch_resp = messaging.send_each_for_multicast(message)
        return {'mode': 'fcm', 'sent': batch_resp.success_count, 'failed': batch_resp.failure_count}
    except Exception as exc:
        logger.warning("FCM fallback to mock mode due to error: %s", exc)
        return {'mode': 'mock_fallback', 'sent': len(tokens), 'error': str(exc)}
