from datetime import time, timedelta
from decimal import Decimal
from django.urls import reverse
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase

from apps.accounts.models import User
from apps.attendance.models import AttendanceLog
from apps.attendance.tasks import detect_late_and_absent_workers
from apps.comms.models import Notification
from apps.core.models import Organization
from apps.iot_safety.models import VestAssignment, VestTelemetry
from apps.org_structure.models import ExternalSite, WorkLine
from apps.owner_fleet.models import SmartVest
from apps.payroll.models import FinancialAdjustment
from apps.shifts.models import ShiftTemplate, TemporaryTransfer, WorkerSchedule

POLY_A = {
    'type': 'Polygon',
    'coordinates': [[[31.10, 27.10], [31.20, 27.10], [31.20, 27.20], [31.10, 27.20], [31.10, 27.10]]],
}
POLY_B = {
    'type': 'Polygon',
    'coordinates': [[[31.50, 27.50], [31.60, 27.50], [31.60, 27.60], [31.50, 27.60], [31.50, 27.50]]],
}


class AttendanceGeofenceTests(APITestCase):
    def setUp(self):
        self.org = Organization.objects.create(name='Geo Org')
        self.worker = User.objects.create_user(
            email='geo_w@sotrah.com', password='Password123!', organization=self.org, role=User.Role.WORKER
        )
        self.worker2 = User.objects.create_user(
            email='geo_w2@sotrah.com', password='Password123!', organization=self.org, role=User.Role.WORKER
        )
        self.site_a = ExternalSite.objects.create(organization=self.org, name='Site A', geofence_polygon=POLY_A)
        self.site_b = ExternalSite.objects.create(organization=self.org, name='Site B', geofence_polygon=POLY_B)
        self.line_a = WorkLine.objects.create(organization=self.org, site=self.site_a, name='Line A')
        self.line_b = WorkLine.objects.create(organization=self.org, site=self.site_b, name='Line B')
        self.shift = ShiftTemplate.objects.create(
            organization=self.org, name='Shift', shift_type='MORNING', start_time=time(0, 0), end_time=time(23, 59)
        )
        today = timezone.localdate()
        self.sched = WorkerSchedule.objects.create(
            organization=self.org, worker=self.worker, site=self.site_a, work_line=self.line_a, shift_template=self.shift, date=today
        )

        self.vest = SmartVest.objects.create(
            serial_number='VEST-ATT-1', mac_address='11:22:33:44:55:01', organization=self.org, status=SmartVest.Status.ACTIVE
        )
        VestAssignment.objects.create(organization=self.org, vest=self.vest, worker=self.worker, is_active=True)

    def test_clock_in_outside_fails_and_inside_with_transfer_succeeds(self):
        self.client.force_authenticate(user=self.worker)
        # Outside both polygons -> 400
        res_out = self.client.post(reverse('attendance:clock_in'), {'lat': 27.99, 'lng': 31.99}, format='json')
        self.assertEqual(res_out.status_code, status.HTTP_400_BAD_REQUEST)

        # At Site B without transfer -> 400
        res_b = self.client.post(reverse('attendance:clock_in'), {'lat': 27.55, 'lng': 31.55}, format='json')
        self.assertEqual(res_b.status_code, status.HTTP_400_BAD_REQUEST)

        # Add active TemporaryTransfer to Line B (Site B) -> succeeds + vest_verified=True
        now = timezone.now()
        TemporaryTransfer.objects.create(
            organization=self.org,
            worker=self.worker,
            from_line=self.line_a,
            to_line=self.line_b,
            start_dt=now - timedelta(hours=1),
            end_dt=now + timedelta(hours=4),
            reason='Support Site B',
        )
        res_ok = self.client.post(reverse('attendance:clock_in'), {'lat': 27.55, 'lng': 31.55}, format='json')
        self.assertEqual(res_ok.status_code, status.HTTP_201_CREATED)
        self.assertTrue(res_ok.data['attendance']['vest_verified'])

        # Telemetry + clock out
        VestTelemetry.objects.create(
            organization=self.org,
            vest=self.vest,
            worker=self.worker,
            heart_rate=80,
            respiration_rate=16,
            temp=Decimal('36.7'),
            activity_state='RESTING',
            battery=90,
            timestamp=timezone.now(),
        )
        res_co = self.client.post(reverse('attendance:clock_out'), {'lat': 27.55, 'lng': 31.55}, format='json')
        self.assertEqual(res_co.status_code, status.HTTP_200_OK)
        self.assertIsNotNone(res_co.data['attendance']['clock_out'])

    def test_detect_late_absent_task_creates_adjustment_and_notification(self):
        today = timezone.localdate()
        past_shift = ShiftTemplate.objects.create(
            organization=self.org, name='Early', shift_type='MORNING', start_time=time(0, 1), end_time=time(0, 5)
        )
        WorkerSchedule.objects.create(
            organization=self.org, worker=self.worker2, site=self.site_a, work_line=self.line_a, shift_template=past_shift, date=today
        )
        future_now = timezone.make_aware(
            timezone.datetime.combine(today, time(4, 0)),
            timezone.get_current_timezone(),
        )
        result = detect_late_and_absent_workers(now=future_now)
        self.assertGreaterEqual(result['flagged'], 1)
        self.assertTrue(AttendanceLog.objects.filter(organization=self.org, worker=self.worker2, date=today, status='ABSENT').exists())
        self.assertTrue(FinancialAdjustment.objects.filter(organization=self.org, worker=self.worker2, adjustment_type='ABSENCE').exists())
        self.assertTrue(Notification.objects.filter(organization=self.org, user=self.worker2, category='ATTENDANCE').exists())

    def test_require_vest_for_clock_in_blocks_unbound_worker(self):
        today = timezone.localdate()
        self.site_a.require_vest_for_clock_in = True
        self.site_a.save(update_fields=['require_vest_for_clock_in'])
        WorkerSchedule.objects.create(
            organization=self.org, worker=self.worker2, site=self.site_a, work_line=self.line_a, shift_template=self.shift, date=today
        )
        self.client.force_authenticate(user=self.worker2)
        res_fail = self.client.post(reverse('attendance:clock_in'), {'lat': 27.15, 'lng': 31.15}, format='json')
        self.assertEqual(res_fail.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('vest', res_fail.data)

        vest2 = SmartVest.objects.create(
            serial_number='VEST-ATT-2', mac_address='11:22:33:44:55:02', organization=self.org, status=SmartVest.Status.ACTIVE
        )
        VestAssignment.objects.create(organization=self.org, vest=vest2, worker=self.worker2, is_active=True)
        res_ok = self.client.post(reverse('attendance:clock_in'), {'lat': 27.15, 'lng': 31.15}, format='json')
        self.assertEqual(res_ok.status_code, status.HTTP_201_CREATED)
        self.assertTrue(res_ok.data['attendance']['vest_verified'])
