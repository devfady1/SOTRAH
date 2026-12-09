from datetime import date, time, timedelta
from decimal import Decimal
from django.urls import reverse
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase

from apps.accounts.models import User
from apps.core.models import Organization
from apps.core.signals import employee_request_approved
from apps.org_structure.models import ExternalSite, WorkLine
from apps.requests_tasks.models import EmployeeRequest
from apps.shifts.models import ShiftTemplate, WorkerSchedule

POLY = {
    'type': 'Polygon',
    'coordinates': [[[31.10, 27.10], [31.20, 27.10], [31.20, 27.20], [31.10, 27.20], [31.10, 27.10]]],
}


class ShiftsTests(APITestCase):
    def setUp(self):
        self.org = Organization.objects.create(name='Org Shifts')
        self.hr = User.objects.create_user(
            email='hr@sotrah.com', password='Password123!', organization=self.org, role=User.Role.HR_MANAGER
        )
        self.w1 = User.objects.create_user(
            email='w1@sotrah.com', password='Password123!', organization=self.org, role=User.Role.WORKER
        )
        self.w2 = User.objects.create_user(
            email='w2@sotrah.com', password='Password123!', organization=self.org, role=User.Role.WORKER
        )
        self.site = ExternalSite.objects.create(organization=self.org, name='Main Site', geofence_polygon=POLY)
        self.line1 = WorkLine.objects.create(organization=self.org, site=self.site, name='L1')
        self.line2 = WorkLine.objects.create(organization=self.org, site=self.site, name='L2')
        self.morning = ShiftTemplate.objects.create(
            organization=self.org, name='Morning', shift_type='MORNING', start_time=time(8, 0), end_time=time(16, 0)
        )
        self.night = ShiftTemplate.objects.create(
            organization=self.org, name='Night', shift_type='NIGHT', start_time=time(22, 0), end_time=time(6, 0)
        )

    def test_bulk_schedules_and_shift_swap_signal(self):
        today = timezone.localdate()
        self.client.force_authenticate(user=self.hr)
        res = self.client.post(
            reverse('shifts:worker_schedule-bulk-upsert'),
            {
                'schedules': [
                    {'worker': str(self.w1.id), 'site': str(self.site.id), 'work_line': str(self.line1.id), 'shift_template': str(self.morning.id), 'date': str(today), 'is_rest_day': False},
                    {'worker': str(self.w2.id), 'site': str(self.site.id), 'work_line': str(self.line2.id), 'shift_template': str(self.night.id), 'date': str(today), 'is_rest_day': False},
                ]
            },
            format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(res.data['created'], 2)

        # Trigger SHIFT_SWAP approved signal
        swap_req = EmployeeRequest.objects.create(
            organization=self.org,
            worker=self.w1,
            request_type=EmployeeRequest.RequestType.SHIFT_SWAP,
            start_date=today,
            swap_with=self.w2,
            status=EmployeeRequest.Status.APPROVED,
        )
        employee_request_approved.send(sender=self.__class__, employee_request=swap_req)

        s1 = WorkerSchedule.objects.get(organization=self.org, worker=self.w1, date=today)
        s2 = WorkerSchedule.objects.get(organization=self.org, worker=self.w2, date=today)
        self.assertEqual(s1.shift_template_id, self.night.id)
        self.assertEqual(s2.shift_template_id, self.morning.id)
