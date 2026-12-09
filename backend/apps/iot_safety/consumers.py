import json
from channels.generic.websocket import AsyncWebsocketConsumer

from apps.accounts.models import User


class _TenantOrgWebSocketConsumer(AsyncWebsocketConsumer):
    group_prefix = ''

    async def connect(self):
        user = self.scope.get('user')
        self.org_id = str(self.scope['url_route']['kwargs']['org_id'])

        if (
            not user
            or not user.is_authenticated
            or not user.is_active
            or user.role == User.Role.SUPER_ADMIN
            or not getattr(user, 'organization_id', None)
            or str(user.organization_id) != self.org_id
        ):
            await self.close(code=4403)
            return

        self.group_name = f"{self.group_prefix}_{self.org_id}"
        await self.channel_layer.group_add(self.group_name, self.channel_name)
        await self.accept()

    async def disconnect(self, close_code):
        if hasattr(self, 'group_name'):
            await self.channel_layer.group_discard(self.group_name, self.channel_name)


class LiveMapConsumer(_TenantOrgWebSocketConsumer):
    """قناة الخريطة الحية: ws/org/{org_id}/live-map/"""
    group_prefix = 'live_map'

    async def live_map_update(self, event):
        await self.send(text_data=json.dumps({
            'event': 'live_map_update',
            'data': event['payload'],
        }, ensure_ascii=False))


class SafetyAlertsConsumer(_TenantOrgWebSocketConsumer):
    """قناة تنبيهات الطوارئ والحدود الحيوية: ws/org/{org_id}/alerts/"""
    group_prefix = 'alerts'

    async def safety_alert_event(self, event):
        await self.send(text_data=json.dumps({
            'event': 'safety_alert',
            'data': event['payload'],
        }, ensure_ascii=False))
