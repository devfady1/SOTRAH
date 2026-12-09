from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase

from apps.accounts.models import User
from apps.core.models import Organization
from apps.org_structure.models import Department, ExternalSite, WorkLine

POLY_A = {
    'type': 'Polygon',
    'coordinates': [[[31.10, 27.10], [31.20, 27.10], [31.20, 27.20], [31.10, 27.20], [31.10, 27.10]]],
}


class OrgStructureTests(APITestCase):
    def setUp(self):
        self.org_a = Organization.objects.create(name='Org A')
        self.org_b = Organization.objects.create(name='Org B')

        self.owner_a = User.objects.create_user(
            email='owner_a@sotrah.com', password='Password123!', organization=self.org_a, role=User.Role.FACTORY_OWNER
        )
        self.worker_a = User.objects.create_user(
            email='worker_a@sotrah.com', password='Password123!', organization=self.org_a, role=User.Role.WORKER
        )
        self.sup_a = User.objects.create_user(
            email='sup_a@sotrah.com', password='Password123!', organization=self.org_a, role=User.Role.SUPERVISOR
        )
        self.owner_b = User.objects.create_user(
            email='owner_b@sotrah.com', password='Password123!', organization=self.org_b, role=User.Role.FACTORY_OWNER
        )
        self.super_admin = User.objects.create_user(
            email='super@sotrah.com', password='Password123!', role=User.Role.SUPER_ADMIN
        )

        self.dept_b = Department.objects.create(organization=self.org_b, name='Dept B', code='DB-1')
        self.site_b = ExternalSite.objects.create(organization=self.org_b, name='Site B', geofence_polygon=POLY_A)

    def test_multi_tenant_isolation_and_rbac(self):
        # SuperAdmin blocked from tenant endpoints
        self.client.force_authenticate(user=self.super_admin)
        res = self.client.get(reverse('org_structure:department-list'))
        self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN)

        # Worker cannot create department
        self.client.force_authenticate(user=self.worker_a)
        res = self.client.post(reverse('org_structure:department-list'), {'name': 'Ops', 'code': 'OP-1'}, format='json')
        self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN)

        # Owner A creates department & site
        self.client.force_authenticate(user=self.owner_a)
        res_dept = self.client.post(reverse('org_structure:department-list'), {'name': 'Ops A', 'code': 'OP-A'}, format='json')
        self.assertEqual(res_dept.status_code, status.HTTP_201_CREATED)

        res_site = self.client.post(
            reverse('org_structure:site-list'),
            {'name': 'Site A', 'site_type': 'FACTORY', 'geofence_polygon': POLY_A, 'grace_period_minutes': 15},
            format='json',
        )
        self.assertEqual(res_site.status_code, status.HTTP_201_CREATED)

        # Owner A cannot see Org B departments or sites
        list_res = self.client.get(reverse('org_structure:department-list'))
        ids = [item['id'] for item in list_res.data['results']]
        self.assertNotIn(str(self.dept_b.id), ids)

        detail_b = self.client.get(reverse('org_structure:site-detail', args=[self.site_b.id]))
        self.assertEqual(detail_b.status_code, status.HTTP_404_NOT_FOUND)

    def test_supervisor_sees_only_supervised_work_lines(self):
        site1 = ExternalSite.objects.create(organization=self.org_a, name='S1', geofence_polygon=POLY_A)
        site2 = ExternalSite.objects.create(organization=self.org_a, name='S2', geofence_polygon=POLY_A)
        line1 = WorkLine.objects.create(organization=self.org_a, site=site1, name='Line 1', supervisor=self.sup_a)
        line2 = WorkLine.objects.create(organization=self.org_a, site=site2, name='Line 2')

        self.client.force_authenticate(user=self.sup_a)
        res = self.client.get(reverse('org_structure:work_line-list'))
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        ids = [item['id'] for item in res.data['results']]
        self.assertIn(str(line1.id), ids)
        self.assertNotIn(str(line2.id), ids)
