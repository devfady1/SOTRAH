from django.urls import re_path

from apps.iot_safety.consumers import LiveMapConsumer, SafetyAlertsConsumer

websocket_urlpatterns = [
    re_path(r'^ws/org/(?P<org_id>[0-9a-f-]+)/live-map/$', LiveMapConsumer.as_asgi()),
    re_path(r'^ws/org/(?P<org_id>[0-9a-f-]+)/alerts/$', SafetyAlertsConsumer.as_asgi()),
]
