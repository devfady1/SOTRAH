from decimal import Decimal
from django.urls import reverse
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase

from apps.accounts.models import User
from apps.core.models import Organization
from apps.owner_fleet.models import SmartVest
from apps.workforce.models import EmployeeProfile


class ReportsExportsTests(APITestCase):
    def setUp(self):
        self.org = Organization.objects.create(name='Reports Org')
        self.hr = User.objects.create_user(
            email='hr_rep@sotrah.com', password='Password123!', organization=self.org, role=User.Role.HR_MANAGER
        )
        self.worker = User.objects.create_user(
            email='w_rep@sotrah.com', password='Password123!', organization=self.org, role=User.Role.WORKER
        )
        EmployeeProfile.objects.create(
            organization=self.org, user=self.worker, employee_code='REP-1', base_salary=Decimal('4500.00')
        )
        SmartVest.objects.create(
            serial_number='VEST-REP-1', mac_address='22:33:44:55:66:01', organization=self.org, status=SmartVest.Status.ACTIVE
        )

    def test_hr_overview_and_json_xlsx_pdf_exports(self):
        self.client.force_authenticate(user=self.hr)

        hr_res = self.client.get(reverse('reports_exports:hr_overview'))
        self.assertEqual(hr_res.status_code, status.HTTP_200_OK)
        self.assertEqual(hr_res.data['kpis']['total_employees'], 1)

        for route_name in (
            'reports_exports:attendance_report',
            'reports_exports:payroll_report',
            'reports_exports:safety_report',
            'reports_exports:requests_tasks_report',
            'reports_exports:vest_readiness_report',
        ):
            url = reverse(route_name)
            j_res = self.client.get(f"{url}?format=json")
            self.assertEqual(j_res.status_code, status.HTTP_200_OK)

            x_res = self.client.get(f"{url}?format=xlsx")
            self.assertEqual(x_res.status_code, status.HTTP_200_OK)
            self.assertTrue(x_res.content.startswith(b'PK'))

            p_res = self.client.get(f"{url}?format=pdf")
            self.assertEqual(p_res.status_code, status.HTTP_200_OK)
            self.assertTrue(p_res.content.startswith(b'%PDF'))

        # Arabic PDF font registered & invalid month returns 400
        from reportlab.pdfbase import pdfmetrics
        self.assertIn('SotrahArabic', pdfmetrics.getRegisteredFontNames())

        bad_month = self.client.get(f"{reverse('reports_exports:payroll_report')}?month=abc")
        self.assertEqual(bad_month.status_code, status.HTTP_400_BAD_REQUEST)
