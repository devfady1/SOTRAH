import json
import logging
from django.conf import settings

logger = logging.getLogger(__name__)


def publish_emergency_broadcast(org_id, site_id, payload: dict) -> dict:
    """
    ينشر أمر الطوارئ العكسي عبر وسيط MQTT على الموضوع:
    sotrah/org/{org_id}/site/{site_id}/broadcast
    لتفعيل الاهتزاز والصوت (Vibration/Buzzer) في السترات الميدانية.
    يعمل بأمان مع fallback في حال عدم تشغيل Mosquitto محلياً أثناء الاختبارات.
    """
    topic = f"sotrah/org/{org_id}/site/{site_id}/broadcast"
    message = json.dumps(payload, ensure_ascii=False)
    host = getattr(settings, 'MQTT_BROKER_HOST', 'localhost')
    port = int(getattr(settings, 'MQTT_BROKER_PORT', 1883))

    try:
        import paho.mqtt.publish as publish

        publish.single(topic, payload=message, hostname=host, port=port, qos=1)
        return {'mode': 'mqtt', 'topic': topic, 'published': True}
    except Exception as exc:
        logger.info("[MQTT MOCK BROADCAST] topic=%s payload=%s (%s)", topic, message, exc)
        return {'mode': 'mock', 'topic': topic, 'published': False, 'detail': str(exc)}


def process_mqtt_message(topic: str, raw_payload: str):
    """
    يوجّه رسائل MQTT الواردة من ESP32 / RPi4 إلى نفس منطق services.py:
    - sotrah/org/{org_id}/vest/{serial}/telemetry
    - sotrah/org/{org_id}/vest/{serial}/sos
    """
    from apps.core.models import Organization
    from apps.iot_safety.services import ingest_telemetry, trigger_sos

    parts = topic.strip('/').split('/')
    if len(parts) < 6 or parts[0] != 'sotrah' or parts[1] != 'org' or parts[3] != 'vest':
        raise ValueError(f"Unsupported MQTT topic format: {topic}")

    org_id = parts[2]
    serial = parts[4]
    channel = parts[5]
    org = Organization.objects.filter(id=org_id).first()

    data = json.loads(raw_payload)
    data.setdefault('serial_number', serial)

    if channel == 'telemetry':
        return ingest_telemetry(data, organization=org)
    if channel == 'sos':
        return trigger_sos(data)
    raise ValueError(f"Unsupported MQTT channel: {channel}")
