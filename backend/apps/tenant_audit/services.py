from typing import Optional
from apps.tenant_audit.models import TenantAuditLog


def _extract_ip(request) -> Optional[str]:
    if not request:
        return None
    xff = request.META.get('HTTP_X_FORWARDED_FOR')
    if xff:
        return xff.split(',')[0].strip()
    return request.META.get('REMOTE_ADDR')


def log_tenant_action(
    *,
    organization,
    actor=None,
    action: str,
    module: str,
    target_type: str,
    target_id='',
    target_label: str = '',
    metadata: Optional[dict] = None,
    request=None,
):
    """دالة موحدة لتسجيل العمليات الحساسة داخل المنشأة."""
    if not organization:
        return None
    return TenantAuditLog.objects.create(
        organization=organization,
        actor=actor if getattr(actor, 'is_authenticated', False) else None,
        action=action,
        module=module,
        target_type=target_type,
        target_id=str(target_id) if target_id else '',
        target_label=(target_label or '')[:200],
        metadata=metadata or {},
        ip_address=_extract_ip(request),
    )
