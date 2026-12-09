from datetime import timedelta
from django.urls import reverse
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase

from apps.accounts.models import User
from apps.core.models import Organization
from apps.requests_tasks.models import EmployeeRequest


class RequestsTasksTests(APITestCase):
    def setUp(self):
        self.org_a = Organization.objects.create(name='Req Org A')
        self.org_b = Organization.objects.create(name='Req Org B')

        self.sup_a = User.objects.create_user(
            email='sup_req@sotrah.com', password='Password123!', organization=self.org_a, role=User.Role.SUPERVISOR
        )
        self.hr_a = User.objects.create_user(
            email='hr_req@sotrah.com', password='Password123!', organization=self.org_a, role=User.Role.HR_MANAGER
        )
        self.worker_a = User.objects.create_user(
            email='w_req@sotrah.com', password='Password123!', organization=self.org_a, role=User.Role.WORKER
        )
        self.owner_b = User.objects.create_user(
            email='owner_b_req@sotrah.com', password='Password123!', organization=self.org_b, role=User.Role.FACTORY_OWNER
        )

    def test_two_step_request_approval_and_task_progress(self):
        today = timezone.localdate()
        self.client.force_authenticate(user=self.worker_a)
        res = self.client.post(
            reverse('requests_tasks:employee_request-list'),
            {'request_type': 'LEAVE', 'start_date': str(today), 'days_count': 2, 'reason': 'Family'},
            format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_201_CREATED)
        req_id = res.data['id']

        # Worker cannot approve own request
        forbid = self.client.post(reverse('requests_tasks:employee_request-supervisor-approve', args=[req_id]))
        self.assertEqual(forbid.status_code, status.HTTP_403_FORBIDDEN)

        # Supervisor approves step 1
        self.client.force_authenticate(user=self.sup_a)
        step1 = self.client.post(reverse('requests_tasks:employee_request-supervisor-approve', args=[req_id]))
        self.assertEqual(step1.status_code, status.HTTP_200_OK)
        self.assertEqual(step1.data['request']['status'], EmployeeRequest.Status.SUPERVISOR_APPROVED)

        # Supervisor cannot do final approve
        forbid_final = self.client.post(reverse('requests_tasks:employee_request-final-approve', args=[req_id]))
        self.assertEqual(forbid_final.status_code, status.HTTP_403_FORBIDDEN)

        # HR final approves
        self.client.force_authenticate(user=self.hr_a)
        step2 = self.client.post(reverse('requests_tasks:employee_request-final-approve', args=[req_id]))
        self.assertEqual(step2.status_code, status.HTTP_200_OK)
        self.assertEqual(step2.data['request']['status'], EmployeeRequest.Status.APPROVED)

        # Task creation and worker progress update
        self.client.force_authenticate(user=self.sup_a)
        t_res = self.client.post(
            reverse('requests_tasks:task-list'),
            {
                'title': 'Check Fire Extinguishers',
                'assigned_to': str(self.worker_a.id),
                'deadline': (timezone.now() + timedelta(days=1)).isoformat(),
                'priority': 'HIGH',
            },
            format='json',
        )
        self.assertEqual(t_res.status_code, status.HTTP_201_CREATED)
        task_id = t_res.data['id']

        self.client.force_authenticate(user=self.worker_a)
        prog_res = self.client.patch(
            reverse('requests_tasks:task-update-progress', args=[task_id]),
            {'progress_pct': 100},
            format='json',
        )
        self.assertEqual(prog_res.status_code, status.HTTP_200_OK)
        self.assertEqual(prog_res.data['task']['status'], 'DONE')

        # Org B cannot access Org A task
        self.client.force_authenticate(user=self.owner_b)
        cross = self.client.get(reverse('requests_tasks:task-detail', args=[task_id]))
        self.assertEqual(cross.status_code, status.HTTP_404_NOT_FOUND)

    def test_partial_patch_on_pending_loan_and_lock_after_decision(self):
        today = timezone.localdate()
        self.client.force_authenticate(user=self.worker_a)
        loan_res = self.client.post(
            reverse('requests_tasks:employee_request-list'),
            {'request_type': 'LOAN', 'start_date': str(today), 'amount': '500.00', 'reason': 'Initial'},
            format='json',
        )
        self.assertEqual(loan_res.status_code, status.HTTP_201_CREATED)
        loan_id = loan_res.data['id']

        # Partial PATCH updating only reason on PENDING LOAN must succeed
        patch_ok = self.client.patch(
            reverse('requests_tasks:employee_request-detail', args=[loan_id]),
            {'reason': 'Updated reason'},
            format='json',
        )
        self.assertEqual(patch_ok.status_code, status.HTTP_200_OK)
        self.assertEqual(patch_ok.data['reason'], 'Updated reason')

        # Approve request
        self.client.force_authenticate(user=self.hr_a)
        self.client.post(reverse('requests_tasks:employee_request-final-approve', args=[loan_id]))

        # Worker cannot PATCH or DELETE an APPROVED request
        self.client.force_authenticate(user=self.worker_a)
        patch_locked = self.client.patch(
            reverse('requests_tasks:employee_request-detail', args=[loan_id]),
            {'amount': '9999.00'},
            format='json',
        )
        self.assertEqual(patch_locked.status_code, status.HTTP_400_BAD_REQUEST)

        del_locked = self.client.delete(reverse('requests_tasks:employee_request-detail', args=[loan_id]))
        self.assertEqual(del_locked.status_code, status.HTTP_400_BAD_REQUEST)
