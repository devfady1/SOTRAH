#!/usr/bin/env python
"""
Sotrah Smart Vest Telemetry & SOS Simulator
يحاكي إرسال قراءات حيوية ومكانية (Telemetry) أو إنذارات SOS/Fall
عبر HTTP أو MQTT لاختبار الضغط والبث اللحظي بدون عتاد فعلي.
"""
import argparse
import json
import os
import random
import time
from datetime import datetime, timezone

import requests


def generate_payload(serial_number: str, gateway_uid: str, trigger_fall: bool = False) -> dict:
    return {
        'serial_number': serial_number,
        'gateway_uid': gateway_uid,
        'lat': round(27.180 + random.uniform(-0.005, 0.005), 6),
        'lng': round(31.180 + random.uniform(-0.005, 0.005), 6),
        'heart_rate': random.randint(68, 108) if not trigger_fall else random.randint(135, 160),
        'respiration_rate': random.randint(14, 22),
        'bp_est': '120/80',
        'temp': round(random.uniform(36.4, 37.3), 1),
        'activity_state': 'FALL' if trigger_fall else random.choice(['ACTIVE', 'ACTIVE', 'RESTING']),
        'is_fall': trigger_fall,
        'battery': random.randint(45, 98),
        'timestamp': datetime.now(timezone.utc).isoformat(),
    }


def send_http(base_url: str, endpoint: str, payload: dict, device_key: str):
    url = f"{base_url.rstrip('/')}/api/v1/iot/{endpoint}/"
    headers = {'X-Device-Key': device_key} if device_key else {}
    resp = requests.post(url, json=payload, headers=headers, timeout=5)
    print(f"[HTTP {resp.status_code}] {endpoint} {payload.get('serial_number')} -> {resp.text[:160]}")


def send_mqtt(host: str, port: int, org_id: str, serial: str, channel: str, payload: dict):
    import paho.mqtt.publish as publish

    topic = f"sotrah/org/{org_id}/vest/{serial}/{channel}"
    publish.single(topic, payload=json.dumps(payload), hostname=host, port=port, qos=1)
    print(f"[MQTT] {topic} -> {payload}")


def main():
    parser = argparse.ArgumentParser(description='Sotrah Smart Vest Telemetry Simulator')
    parser.add_argument('--vests', type=int, default=3, help='Number of simulated vests')
    parser.add_argument('--interval', type=float, default=5.0, help='Interval in seconds between batches')
    parser.add_argument('--iterations', type=int, default=3, help='Number of iterations (0 for infinite)')
    parser.add_argument('--mode', choices=['http', 'mqtt', 'dry-run'], default='http')
    parser.add_argument('--base-url', default='http://127.0.0.1:8000', help='Backend HTTP base URL')
    parser.add_argument(
        '--device-key',
        default=os.environ.get('IOT_DEVICE_API_KEY', 'sotrah-dev-device-key'),
        help='X-Device-Key header for HTTP IoT ingestion',
    )
    parser.add_argument('--mqtt-host', default='127.0.0.1', help='MQTT broker host')
    parser.add_argument('--mqtt-port', type=int, default=1883, help='MQTT broker port')
    parser.add_argument('--org-id', default='00000000-0000-0000-0000-000000000000', help='Organization UUID for MQTT')
    parser.add_argument('--gateway', default='RPI4-ASIUT-01', help='Gateway UID')
    parser.add_argument('--sos', action='store_true', help='Trigger an SOS packet on first iteration')
    parser.add_argument('--fall', action='store_true', help='Trigger a Fall telemetry packet')
    args = parser.parse_args()

    serials = [f"VEST-BE2-{i:03d}" for i in range(1, args.vests + 1)]
    step = 0
    while args.iterations == 0 or step < args.iterations:
        step += 1
        for idx, serial in enumerate(serials):
            payload = generate_payload(serial, args.gateway, trigger_fall=(args.fall and idx == 0))
            if args.mode == 'dry-run':
                print(f"[DRY-RUN] telemetry {serial}: {json.dumps(payload)}")
            elif args.mode == 'http':
                send_http(args.base_url, 'telemetry', payload, args.device_key)
            else:
                send_mqtt(args.mqtt_host, args.mqtt_port, args.org_id, serial, 'telemetry', payload)

            if args.sos and step == 1 and idx == 0:
                sos_payload = {
                    'serial_number': serial,
                    'gateway_uid': args.gateway,
                    'event_type': 'MANUAL_SOS',
                    'lat': payload['lat'],
                    'lng': payload['lng'],
                }
                if args.mode == 'dry-run':
                    print(f"[DRY-RUN] sos {serial}: {json.dumps(sos_payload)}")
                elif args.mode == 'http':
                    send_http(args.base_url, 'sos', sos_payload, args.device_key)
                else:
                    send_mqtt(args.mqtt_host, args.mqtt_port, args.org_id, serial, 'sos', sos_payload)

        if args.iterations == 0 or step < args.iterations:
            time.sleep(args.interval)


if __name__ == '__main__':
    main()
