import logging
from django.conf import settings
from django.core.management.base import BaseCommand

from apps.iot_safety.mqtt_service import process_mqtt_message

logger = logging.getLogger(__name__)


class Command(BaseCommand):
    help = 'تشغيل عامل MQTT لاستقبال قراءات السترات الذكية والـ SOS لحظياً'

    def handle(self, *args, **options):
        import paho.mqtt.client as mqtt

        host = getattr(settings, 'MQTT_BROKER_HOST', 'localhost')
        port = int(getattr(settings, 'MQTT_BROKER_PORT', 1883))

        def on_connect(client, userdata, flags, reason_code, properties=None):
            self.stdout.write(self.style.SUCCESS(f'Connected to MQTT broker {host}:{port}'))
            client.subscribe('sotrah/org/+/vest/+/telemetry', qos=1)
            client.subscribe('sotrah/org/+/vest/+/sos', qos=1)

        def on_message(client, userdata, msg):
            try:
                process_mqtt_message(msg.topic, msg.payload.decode('utf-8'))
            except Exception as exc:
                logger.exception("Error processing MQTT message on %s: %s", msg.topic, exc)

        client = mqtt.Client(mqtt.CallbackAPIVersion.VERSION2)
        client.on_connect = on_connect
        client.on_message = on_message
        client.connect(host, port, 60)
        client.loop_forever()
