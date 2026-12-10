from decimal import Decimal
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase

from apps.accounts.models import User
from apps.core.models import Organization
from apps.org_structure.models import Department
from apps.workforce.models import EmployeeProfile


class WorkforceTests(APITestCase):
    def setUp(self):
        self.org_a = Organization.objects.create(name='Org A', max_users=20)
        self.org_b = Organization.objects.create(name='Org B', max_users=20)

        self.owner_a = User.objects.create_user(
            email='owner_a@sotrah.com', password='Password123!', organization=self.org_a, role=User.Role.FACTORY_OWNER
        )
        self.hr_a = User.objects.create_user(
            email='hr_a@sotrah.com', password='Password123!', organization=self.org_a, role=User.Role.HR_MANAGER
        )
        self.safety_a = User.objects.create_user(
            email='safety_a@sotrah.com', password='Password123!', organization=self.org_a, role=User.Role.SAFETY_MEDICAL
        )
        self.worker_a = User.objects.create_user(
            email='worker_a@sotrah.com', password='Password123!', organization=self.org_a, role=User.Role.WORKER
        )
        self.owner_b = User.objects.create_user(
            email='owner_b@sotrah.com', password='Password123!', organization=self.org_b, role=User.Role.FACTORY_OWNER
        )

        self.dept_a = Department.objects.create(organization=self.org_a, name='Ops', code='OPS')
        self.emp_a = EmployeeProfile.objects.create(
            organization=self.org_a,
            user=self.worker_a,
            employee_code='EMP-001',
            department=self.dept_a,
            base_salary=Decimal('6000.00'),
        )

    def test_medical_record_write_rbac_and_profile_360(self):
        url = reverse('workforce:employee-medical-record', args=[self.emp_a.id])

        # HR cannot edit MedicalRecord
        self.client.force_authenticate(user=self.hr_a)
        res_hr = self.client.patch(url, {'blood_type': 'A+'}, format='json')
        self.assertEqual(res_hr.status_code, status.HTTP_403_FORBIDDEN)

        # SAFETY_MEDICAL can update MedicalRecord
        self.client.force_authenticate(user=self.safety_a)
        res_safety = self.client.patch(
            url,
            {'blood_type': 'O+', 'chronic_conditions': ['Asthma'], 'allergies': 'Penicillin'},
            format='json',
        )
        self.assertEqual(res_safety.status_code, status.HTTP_200_OK)
        self.assertEqual(res_safety.data['blood_type'], 'O+')

        # Profile 360 aggregates profile + medical record + attendance + payroll + iot
        res_360 = self.client.get(reverse('workforce:employee-profile-360', args=[self.emp_a.id]))
        self.assertEqual(res_360.status_code, status.HTTP_200_OK)
        self.assertIn('profile_360', res_360.data)
        self.assertEqual(res_360.data['profile_360']['medical_record']['blood_type'], 'O+')

        # Worker self endpoint /workforce/me/
        self.client.force_authenticate(user=self.worker_a)
        res_me = self.client.get(reverse('workforce:my_profile'))
        self.assertEqual(res_me.status_code, status.HTTP_200_OK)
        self.assertEqual(res_me.data['employee']['employee_code'], 'EMP-001')

        # Cross-tenant Org B cannot read Org A employee
        self.client.force_authenticate(user=self.owner_b)
        res_cross = self.client.get(reverse('workforce:employee-detail', args=[self.emp_a.id]))
        self.assertEqual(res_cross.status_code, status.HTTP_404_NOT_FOUND)

    def test_update_employee_user_name_and_phone(self):
        self.client.force_authenticate(user=self.hr_a)
        url = reverse('workforce:employee-detail', args=[self.emp_a.id])
        res = self.client.patch(
            url,
            {
                'first_name': 'محمود',
                'last_name': 'عبدالله',
                'phone_number': '+201000000001',
                'job_title': 'فني أول',
            },
            format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(res.data['user_details']['first_name'], 'محمود')
        self.assertEqual(res.data['user_details']['last_name'], 'عبدالله')
        self.assertEqual(res.data['user_details']['phone_number'], '+201000000001')
        self.assertEqual(res.data['job_title'], 'فني أول')
