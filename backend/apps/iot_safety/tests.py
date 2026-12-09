from datetime import timedelta
from decimal import Decimal

from asgiref.sync import sync_to_async
from channels.testing import WebsocketCommunicator
from django.test import TransactionTestCase
from django.urls import reverse
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase
from rest_framework_simplejwt.tokens import AccessToken

from apps.accounts.models import User
from apps.comms.models import Announcement
from apps.core.models import Organization
from apps.iot_safety.models import SafetyAlert, VestAssignment
from apps.iot_safety.mqtt_service import process_mqtt_message
from apps.iot_safety.tasks import monitor_gateways_and_batteries
from apps.owner_fleet.models import EdgeGateway, SmartVest
from apps.tenant_audit.models import TenantAuditLog
from sotrah_backend.asgi import application


class IoTSafetyAPITests(APITestCase):
    def setUp(self):
        self.org_a = Organization.objects.create(name='IoT Org A')
        self.org_b = Organization.objects.create(name='IoT Org B')

        self.safety_a = User.objects.create_user(
            email='safety_iot@sotrah.com', password='Password123!', organization=self.org_a, role=User.Role.SAFETY_MEDICAL
        )
        self.worker_a = User.objects.create_user(
            email='worker_iot@sotrah.com', password='Password123!', organization=self.org_a, role=User.Role.WORKER
        )
        self.owner_b = User.objects.create_user(
            email='owner_b_iot@sotrah.com', password='Password123!', organization=self.org_b, role=User.Role.FACTORY_OWNER
        )

        self.gw_a = EdgeGateway.objects.create(
            gateway_uid='GW-IOT-A', organization=self.org_a, status=EdgeGateway.Status.ONLINE, last_heartbeat_at=timezone.now()
        )
        self.vest_a = SmartVest.objects.create(
            serial_number='VEST-IOT-A', mac_address='AA:11:22:33:44:01', organization=self.org_a, status=SmartVest.Status.ASSIGNED
        )

    def test_bind_telemetry_sos_resolve_and_emergency_broadcast(self):
        # 1. Bind vest via QR
        self.client.force_authenticate(user=self.worker_a)
        bind_res = self.client.post(
            reverse('iot_safety:vest_bind_qr'),
            {'serial_number': 'VEST-IOT-A'},
            format='json',
        )
        self.assertEqual(bind_res.status_code, status.HTTP_200_OK)
        self.assertTrue(VestAssignment.objects.filter(vest=self.vest_a, worker=self.worker_a, is_active=True).exists())

        # 2. Telemetry ingestion with high HR & low battery -> creates alerts + updates vest
        tel_res = self.client.post(
            reverse('iot_safety:telemetry_ingest'),
            {
                'serial_number': 'VEST-IOT-A',
                'gateway_uid': 'GW-IOT-A',
                'lat': 27.185,
                'lng': 31.185,
                'heart_rate': 148,
                'respiration_rate': 18,
                'temp': '36.8',
                'activity_state': 'ACTIVE',
                'is_fall': False,
                'battery': 15,
            },
            format='json',
        )
        self.assertEqual(tel_res.status_code, status.HTTP_201_CREATED)
        self.assertEqual(tel_res.data['alerts_triggered'], 2)
        self.vest_a.refresh_from_db()
        self.assertEqual(self.vest_a.battery_health_pct, 15)

        # 3. SOS trigger -> acknowledge -> resolve
        sos_res = self.client.post(
            reverse('iot_safety:sos_ingest'),
            {'serial_number': 'VEST-IOT-A', 'event_type': 'MANUAL_SOS', 'lat': 27.185, 'lng': 31.185},
            format='json',
        )
        self.assertEqual(sos_res.status_code, status.HTTP_201_CREATED)
        alert_id = sos_res.data['alert']['id']

        self.client.force_authenticate(user=self.safety_a)
        ack_res = self.client.post(reverse('iot_safety:alert_acknowledge', args=[alert_id]))
        self.assertEqual(ack_res.status_code, status.HTTP_200_OK)
        self.assertEqual(ack_res.data['alert']['status'], SafetyAlert.Status.ACKNOWLEDGED)

        res_res = self.client.post(
            reverse('iot_safety:alert_resolve', args=[alert_id]),
            {'resolution_notes': 'Worker assisted safely'},
            format='json',
        )
        self.assertEqual(res_res.status_code, status.HTTP_200_OK)
        self.assertEqual(res_res.data['alert']['status'], SafetyAlert.Status.RESOLVED)
        self.assertIsNotNone(res_res.data['alert']['response_time_sec'])

        # 4. Emergency broadcast -> creates emergency announcement + audit log
        bc_res = self.client.post(
            reverse('iot_safety:emergency_broadcast'),
            {'title': 'Evacuate Zone 1', 'message': 'Proceed to assembly point.'},
            format='json',
        )
        self.assertEqual(bc_res.status_code, status.HTTP_201_CREATED)
        self.assertTrue(Announcement.objects.filter(organization=self.org_a, is_emergency=True).exists())
        self.assertTrue(TenantAuditLog.objects.filter(organization=self.org_a, action='EMERGENCY_BROADCAST_SENT').exists())

        # 5. Cross-tenant Org B cannot view Org A alerts
        self.client.force_authenticate(user=self.owner_b)
        b_alerts = self.client.get(reverse('iot_safety:alerts_list'))
        self.assertEqual(len(b_alerts.data['results']), 0)

    def test_mqtt_ingestion_and_watchdog_task(self):
        # MQTT ingestion
        process_mqtt_message(
            f"sotrah/org/{self.org_a.id}/vest/VEST-IOT-A/telemetry",
            '{"heart_rate": 85, "respiration_rate": 16, "temp": 36.7, "battery": 12, "lat": 27.18, "lng": 31.18}',
        )
        self.vest_a.refresh_from_db()
        self.assertEqual(self.vest_a.battery_health_pct, 12)

        # Watchdog detects offline gateway
        self.gw_a.last_heartbeat_at = timezone.now() - timedelta(minutes=20)
        self.gw_a.save(update_fields=['last_heartbeat_at'])
        res = monitor_gateways_and_batteries()
        self.assertGreaterEqual(res['alerts_created'], 1)
        self.gw_a.refresh_from_db()
        self.assertEqual(self.gw_a.status, EdgeGateway.Status.OFFLINE)

    def test_iot_ingestion_requires_device_key_or_jwt(self):
        self.client.force_authenticate(user=None)
        payload = {
            'serial_number': 'VEST-IOT-A',
            'heart_rate': 80,
            'respiration_rate': 16,
            'temp': '36.7',
            'battery': 90,
        }
        # No auth / no device key -> denied
        res_unauth = self.client.post(reverse('iot_safety:telemetry_ingest'), payload, format='json')
        self.assertIn(res_unauth.status_code, (status.HTTP_401_UNAUTHORIZED, status.HTTP_403_FORBIDDEN))

        res_sos_unauth = self.client.post(
            reverse('iot_safety:sos_ingest'), {'serial_number': 'VEST-IOT-A'}, format='json'
        )
        self.assertIn(res_sos_unauth.status_code, (status.HTTP_401_UNAUTHORIZED, status.HTTP_403_FORBIDDEN))

        # Wrong device key -> denied
        res_bad_key = self.client.post(
            reverse('iot_safety:telemetry_ingest'),
            payload,
            format='json',
            HTTP_X_DEVICE_KEY='wrong-key',
        )
        self.assertIn(res_bad_key.status_code, (status.HTTP_401_UNAUTHORIZED, status.HTTP_403_FORBIDDEN))

        # Valid X-Device-Key -> accepted
        res_ok = self.client.post(
            reverse('iot_safety:telemetry_ingest'),
            payload,
            format='json',
            HTTP_X_DEVICE_KEY='sotrah-dev-device-key',
        )
        self.assertEqual(res_ok.status_code, status.HTTP_201_CREATED)


class IoTWebSocketIsolationTests(TransactionTestCase):
    async def test_websocket_jwt_auth_and_tenant_isolation(self):
        org_a = await sync_to_async(Organization.objects.create)(name='WS Org A')
        org_b = await sync_to_async(Organization.objects.create)(name='WS Org B')
        user_a = await sync_to_async(User.objects.create_user)(
            email='ws_a@sotrah.com', password='Password123!', organization=org_a, role=User.Role.SAFETY_MEDICAL
        )
        user_b = await sync_to_async(User.objects.create_user)(
            email='ws_b@sotrah.com', password='Password123!', organization=org_b, role=User.Role.FACTORY_OWNER
        )
        vest_a = await sync_to_async(SmartVest.objects.create)(
            serial_number='VEST-WS-1', mac_address='BB:11:22:33:44:01', organization=org_a, status=SmartVest.Status.ACTIVE
        )

        token_a = str(AccessToken.for_user(user_a))
        token_b = str(AccessToken.for_user(user_b))

        # Org B user trying to spy on Org A live-map -> rejected
        bad_comm = WebsocketCommunicator(application, f"/ws/org/{org_a.id}/live-map/?token={token_b}")
        connected, _ = await bad_comm.connect()
        self.assertFalse(connected)

        # Org A user connects to Org A alerts & live-map -> accepted and receives real-time SOS
        alerts_comm = WebsocketCommunicator(application, f"/ws/org/{org_a.id}/alerts/?token={token_a}")
        ok, _ = await alerts_comm.connect()
        self.assertTrue(ok)

        from apps.iot_safety.services import trigger_sos

        await sync_to_async(trigger_sos)({'serial_number': vest_a.serial_number, 'lat': 27.18, 'lng': 31.18})
        msg = await alerts_comm.receive_json_from(timeout=3)
        self.assertEqual(msg['event'], 'safety_alert')
        self.assertEqual(msg['data']['alert_type'], 'MANUAL_SOS')
        await alerts_comm.disconnect()
