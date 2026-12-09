from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase

from apps.accounts.models import User
from apps.core.models import Organization
from apps.tenant_audit.models import TenantAuditLog


class TenantAuditTests(APITestCase):
    def setUp(self):
        self.org_a = Organization.objects.create(name='Audit Org A', max_users=10)
        self.org_b = Organization.objects.create(name='Audit Org B', max_users=10)

        self.owner_a = User.objects.create_user(
            email='owner_aud@sotrah.com', password='Password123!', organization=self.org_a, role=User.Role.FACTORY_OWNER
        )
        self.manager_a = User.objects.create_user(
            email='mgr_aud@sotrah.com', password='Password123!', organization=self.org_a, role=User.Role.MANAGER
        )
        self.owner_b = User.objects.create_user(
            email='owner_b_aud@sotrah.com', password='Password123!', organization=self.org_b, role=User.Role.FACTORY_OWNER
        )

    def test_only_factory_owner_can_manage_roles_and_read_audit_logs(self):
        # Manager cannot access tenant-admin endpoints
        self.client.force_authenticate(user=self.manager_a)
        res_forbid = self.client.get(reverse('tenant_audit:audit_logs'))
        self.assertEqual(res_forbid.status_code, status.HTTP_403_FORBIDDEN)

        # Factory owner creates a new HR manager -> audit log recorded
        self.client.force_authenticate(user=self.owner_a)
        create_res = self.client.post(
            reverse('tenant_audit:manager-list'),
            {
                'email': 'new_hr@sotrah.com',
                'first_name': 'Hana',
                'last_name': 'Ali',
                'role': User.Role.HR_MANAGER,
                'password': 'StrongPassword123!',
            },
            format='json',
        )
        self.assertEqual(create_res.status_code, status.HTTP_201_CREATED)

        # Cannot assign SUPER_ADMIN
        bad_role = self.client.post(
            reverse('tenant_audit:manager-list'),
            {
                'email': 'bad_super@sotrah.com',
                'first_name': 'Bad',
                'last_name': 'User',
                'role': User.Role.SUPER_ADMIN,
                'password': 'StrongPassword123!',
            },
            format='json',
        )
        self.assertEqual(bad_role.status_code, status.HTTP_400_BAD_REQUEST)

        # Audit logs filtered by action
        logs_res = self.client.get(f"{reverse('tenant_audit:audit_logs')}?action=MANAGER_CREATED")
        self.assertEqual(logs_res.status_code, status.HTTP_200_OK)
        self.assertEqual(len(logs_res.data['results']), 1)

        # Org B cannot see Org A logs
        self.client.force_authenticate(user=self.owner_b)
        b_logs = self.client.get(reverse('tenant_audit:audit_logs'))
        self.assertEqual(len(b_logs.data['results']), 0)

    def test_factory_owner_cannot_lock_out_self_and_password_required(self):
        self.client.force_authenticate(user=self.owner_a)
        # Missing password on create -> 400
        no_pw = self.client.post(
            reverse('tenant_audit:manager-list'),
            {'email': 'nopw@sotrah.com', 'first_name': 'No', 'last_name': 'Pw', 'role': User.Role.MANAGER},
            format='json',
        )
        self.assertEqual(no_pw.status_code, status.HTTP_400_BAD_REQUEST)

        # Deactivating self -> 400
        self_disable = self.client.patch(
            reverse('tenant_audit:manager-detail', args=[self.owner_a.id]),
            {'is_active': False},
            format='json',
        )
        self.assertEqual(self_disable.status_code, status.HTTP_400_BAD_REQUEST)

        # Downgrading own role -> 400
        self_role = self.client.patch(
            reverse('tenant_audit:manager-detail', args=[self.owner_a.id]),
            {'role': User.Role.WORKER},
            format='json',
        )
        self.assertEqual(self_role.status_code, status.HTTP_400_BAD_REQUEST)
