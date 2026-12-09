from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase

from apps.accounts.models import User
from apps.comms.models import Notification
from apps.core.models import Organization
from apps.org_structure.models import ExternalSite, WorkLine

POLY = {
    'type': 'Polygon',
    'coordinates': [[[31.10, 27.10], [31.20, 27.10], [31.20, 27.20], [31.10, 27.20], [31.10, 27.10]]],
}


class CommsSecurityTests(APITestCase):
    def setUp(self):
        self.org = Organization.objects.create(name='Comms Org')
        self.owner = User.objects.create_user(
            email='owner_c@sotrah.com', password='Password123!', organization=self.org, role=User.Role.FACTORY_OWNER
        )
        self.hr = User.objects.create_user(
            email='hr_c@sotrah.com', password='Password123!', organization=self.org, role=User.Role.HR_MANAGER
        )
        self.sup = User.objects.create_user(
            email='sup_c@sotrah.com', password='Password123!', organization=self.org, role=User.Role.SUPERVISOR
        )
        self.senior = User.objects.create_user(
            email='senior_c@sotrah.com', password='Password123!', organization=self.org, role=User.Role.SENIOR
        )
        self.worker = User.objects.create_user(
            email='w_c@sotrah.com', password='Password123!', organization=self.org, role=User.Role.WORKER
        )

        self.site = ExternalSite.objects.create(organization=self.org, name='S1', geofence_polygon=POLY)
        self.line = WorkLine.objects.create(
            organization=self.org, site=self.site, name='L1', supervisor=self.sup, senior=self.senior
        )

    def test_anonymous_note_hides_author_even_for_factory_owner_and_isolates_complaints(self):
        self.client.force_authenticate(user=self.worker)
        # Anonymous complaint
        res_comp = self.client.post(
            reverse('comms:worker_note-list'),
            {
                'category': 'COMPLAINT',
                'work_line': str(self.line.id),
                'content': 'Supervisor shouted at workers',
                'is_anonymous': True,
            },
            format='json',
        )
        self.assertEqual(res_comp.status_code, status.HTTP_201_CREATED)
        self.assertIsNone(res_comp.data['author'])
        self.assertIsNone(res_comp.data['author_id'])
        self.assertIsNone(res_comp.data['author_name'])

        # Technical malfunction
        res_malf = self.client.post(
            reverse('comms:worker_note-list'),
            {
                'category': 'MALFUNCTION',
                'work_line': str(self.line.id),
                'content': 'Conveyor belt motor overheating',
                'is_anonymous': False,
            },
            format='json',
        )
        self.assertEqual(res_malf.status_code, status.HTTP_201_CREATED)

        # FACTORY_OWNER sees COMPLAINT, but author MUST STILL BE NULL when is_anonymous=True
        self.client.force_authenticate(user=self.owner)
        owner_list = self.client.get(reverse('comms:worker_note-list'))
        comp_rows = [r for r in owner_list.data['results'] if r['category'] == 'COMPLAINT']
        self.assertEqual(len(comp_rows), 1)
        self.assertIsNone(comp_rows[0]['author'])
        self.assertIsNone(comp_rows[0]['author_id'])
        self.assertIsNone(comp_rows[0]['author_name'])

        # SUPERVISOR & SENIOR must NEVER see COMPLAINT/FEEDBACK — only MALFUNCTION
        for role_user in (self.sup, self.senior):
            self.client.force_authenticate(user=role_user)
            res_list = self.client.get(reverse('comms:worker_note-list'))
            categories = {r['category'] for r in res_list.data['results']}
            self.assertEqual(categories, {'MALFUNCTION'})

    def test_anonymous_note_cannot_be_deanonymized_via_patch(self):
        self.client.force_authenticate(user=self.worker)
        res = self.client.post(
            reverse('comms:worker_note-list'),
            {'category': 'COMPLAINT', 'content': 'Secret complaint', 'is_anonymous': True},
            format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_201_CREATED)
        note_id = res.data['id']

        # FACTORY_OWNER attempts to flip is_anonymous=False or tamper content -> 400
        self.client.force_authenticate(user=self.owner)
        bad_patch = self.client.patch(
            reverse('comms:worker_note-detail', args=[note_id]),
            {'is_anonymous': False},
            format='json',
        )
        self.assertEqual(bad_patch.status_code, status.HTTP_400_BAD_REQUEST)

        bad_content = self.client.patch(
            reverse('comms:worker_note-detail', args=[note_id]),
            {'content': 'Tampered'},
            format='json',
        )
        self.assertEqual(bad_content.status_code, status.HTTP_400_BAD_REQUEST)

        # Updating status only succeeds and keeps author strictly hidden
        ok_patch = self.client.patch(
            reverse('comms:worker_note-detail', args=[note_id]),
            {'status': 'RESOLVED'},
            format='json',
        )
        self.assertEqual(ok_patch.status_code, status.HTTP_200_OK)
        self.assertTrue(ok_patch.data['is_anonymous'])
        self.assertIsNone(ok_patch.data['author'])
        self.assertIsNone(ok_patch.data['author_id'])
        self.assertIsNone(ok_patch.data['author_name'])

    def test_notifications_and_fcm_registration(self):
        Notification.objects.create(organization=self.org, user=self.worker, title='T1', message='M1')
        self.client.force_authenticate(user=self.worker)
        res_fcm = self.client.post(
            reverse('comms:register_fcm'),
            {'token': 'fcm_device_token_12345', 'platform': 'ANDROID'},
            format='json',
        )
        self.assertEqual(res_fcm.status_code, status.HTTP_201_CREATED)

        res_read_all = self.client.post(reverse('comms:notifications_read_all'))
        self.assertEqual(res_read_all.status_code, status.HTTP_200_OK)
        self.assertEqual(res_read_all.data['marked_read'], 1)
