from decimal import Decimal
from django.urls import reverse
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase

from apps.accounts.models import User
from apps.core.models import Organization
from apps.payroll.models import FinancialAdjustment, MonthlyPayroll
from apps.requests_tasks.models import EmployeeRequest
from apps.workforce.models import EmployeeProfile


class PayrollTests(APITestCase):
    def setUp(self):
        self.org = Organization.objects.create(name='Payroll Org')
        self.hr = User.objects.create_user(
            email='hr_pay@sotrah.com', password='Password123!', organization=self.org, role=User.Role.HR_MANAGER
        )
        self.sup = User.objects.create_user(
            email='sup_pay@sotrah.com', password='Password123!', organization=self.org, role=User.Role.SUPERVISOR
        )
        self.worker = User.objects.create_user(
            email='w_pay@sotrah.com', password='Password123!', organization=self.org, role=User.Role.WORKER
        )
        EmployeeProfile.objects.create(
            organization=self.org, user=self.worker, employee_code='PAY-1', base_salary=Decimal('5000.00')
        )

    def test_loan_signal_payroll_formula_and_closing_lock(self):
        today = timezone.localdate()

        # 1. Supervisor recommends penalty -> automatically forced is_approved=False
        self.client.force_authenticate(user=self.sup)
        res_sup = self.client.post(
            reverse('payroll:adjustment-list'),
            {
                'worker': str(self.worker.id),
                'adjustment_type': 'PENALTY',
                'amount': '200.00',
                'date': str(today),
                'reason': 'Safety helmet missing',
                'is_approved': True,
            },
            format='json',
        )
        self.assertEqual(res_sup.status_code, status.HTTP_201_CREATED)
        self.assertFalse(res_sup.data['is_approved'])

        # 2. HR approves the penalty + adds a bonus
        self.client.force_authenticate(user=self.hr)
        adj_id = res_sup.data['id']
        self.client.patch(reverse('payroll:adjustment-detail', args=[adj_id]), {'is_approved': True}, format='json')
        self.client.post(
            reverse('payroll:adjustment-list'),
            {'worker': str(self.worker.id), 'adjustment_type': 'BONUS', 'amount': '600.00', 'date': str(today), 'reason': 'Bonus'},
            format='json',
        )

        # 3. Worker requests LOAN -> HR final approves -> signal creates LOAN FinancialAdjustment
        self.client.force_authenticate(user=self.worker)
        req_res = self.client.post(
            reverse('requests_tasks:employee_request-list'),
            {'request_type': 'LOAN', 'start_date': str(today), 'amount': '400.00', 'reason': 'Medical loan'},
            format='json',
        )
        self.assertEqual(req_res.status_code, status.HTTP_201_CREATED)
        req_id = req_res.data['id']

        self.client.force_authenticate(user=self.hr)
        approve_res = self.client.post(reverse('requests_tasks:employee_request-final-approve', args=[req_id]))
        self.assertEqual(approve_res.status_code, status.HTTP_200_OK)
        self.assertTrue(FinancialAdjustment.objects.filter(organization=self.org, worker=self.worker, adjustment_type='LOAN').exists())

        # 4. Generate monthly payroll: 5000 + 600 - (200 + 400) = 5000.00
        gen_res = self.client.post(
            reverse('payroll:monthly_generate'),
            {'month': today.month, 'year': today.year},
            format='json',
        )
        self.assertEqual(gen_res.status_code, status.HTTP_200_OK)
        payroll = MonthlyPayroll.objects.get(organization=self.org, worker=self.worker, month=today.month, year=today.year)
        self.assertEqual(payroll.net_salary, Decimal('5000.00'))

        # 5. Close month -> blocks new adjustments in that month
        close_res = self.client.post(
            reverse('payroll:monthly_close'),
            {'month': today.month, 'year': today.year},
            format='json',
        )
        self.assertEqual(close_res.status_code, status.HTTP_200_OK)
        blocked_res = self.client.post(
            reverse('payroll:adjustment-list'),
            {'worker': str(self.worker.id), 'adjustment_type': 'BONUS', 'amount': '100.00', 'date': str(today), 'reason': 'Late'},
            format='json',
        )
        self.assertEqual(blocked_res.status_code, status.HTTP_400_BAD_REQUEST)

        # Invalid month query param returns 400 instead of 500
        bad_q = self.client.get(f"{reverse('payroll:monthly_list')}?month=abc")
        self.assertEqual(bad_q.status_code, status.HTTP_400_BAD_REQUEST)
        bad_range = self.client.get(f"{reverse('payroll:closing_preview')}?month=15")
        self.assertEqual(bad_range.status_code, status.HTTP_400_BAD_REQUEST)
