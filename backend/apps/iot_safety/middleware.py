from urllib.parse import parse_qs

from channels.db import database_sync_to_async
from channels.middleware import BaseMiddleware
from django.contrib.auth.models import AnonymousUser
from rest_framework_simplejwt.tokens import AccessToken

from apps.accounts.models import User


@database_sync_to_async
def _get_user_from_token(raw_token: str):
    try:
        token = AccessToken(raw_token)
        user_id = token.get('user_id')
        if not user_id:
            return AnonymousUser()
        user = User.objects.select_related('organization').filter(id=user_id, is_active=True).first()
        return user if user else AnonymousUser()
    except Exception:
        return AnonymousUser()


class JWTAuthMiddleware(BaseMiddleware):
    """مصادقة JWT لاتصالات WebSocket عبر ?token=... أو ترويسة Authorization."""

    async def __call__(self, scope, receive, send):
        raw_token = None
        query_string = scope.get('query_string', b'').decode('utf-8')
        params = parse_qs(query_string)
        if 'token' in params and params['token']:
            raw_token = params['token'][0]

        if not raw_token:
            for header_name, header_val in scope.get('headers', []):
                if header_name == b'authorization':
                    val = header_val.decode('utf-8')
                    if val.lower().startswith('bearer ') or val.lower().startswith('jwt '):
                        raw_token = val.split(' ', 1)[1].strip()
                    break

        scope['user'] = await _get_user_from_token(raw_token) if raw_token else AnonymousUser()
        return await super().__call__(scope, receive, send)
