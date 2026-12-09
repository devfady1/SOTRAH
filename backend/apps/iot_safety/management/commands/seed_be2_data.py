from datetime import timedelta
from decimal import Decimal

from django.core.management.base import BaseCommand
from django.utils import timezone

from apps.accounts.models import User
from apps.comms.models import Announcement, Notification, WorkerNote
from apps.core.models import Organization
from apps.iot_safety.models import SafetyAlert, VitalThresholds
from apps.iot_safety.services import assign_vest_to_worker, ingest_telemetry
from apps.owner_fleet.models import EdgeGateway, SmartVest
from apps.requests_tasks.models import EmployeeRequest, Task


class Command(BaseCommand):
    help = 'تهيئة البيانات التجريبية لمسار BE-2 (IoT, Telemetry, Requests, Tasks, Comms)'

    def handle(self, *args, **options):
        self.stdout.write(self.style.NOTICE('بدء تهيئة بيانات BE-2 التجريبية...'))

        org = Organization.objects.first()
        if not org:
            org = Organization.objects.create(
                name='شركة أسيوط الوطنية للبتروكيماويات',
                industry=Organization.IndustryType.OIL_AND_GAS,
                max_vests=50,
                max_users=100,
            )

        safety_user, _ = User.objects.get_or_create(
            email='safety.be2@sotrah.com',
            defaults={
                'username': 'safety.be2@sotrah.com',
                'first_name': 'سارة',
                'last_name': 'النجار',
                'organization': org,
                'role': User.Role.SAFETY_MEDICAL,
            },
        )
        if not safety_user.has_usable_password():
            safety_user.set_password('Sotrah@2026!')
            safety_user.save()

        worker, _ = User.objects.get_or_create(
            email='worker.be1@sotrah.com',
            defaults={
                'username': 'worker.be1@sotrah.com',
                'first_name': 'محمود',
                'last_name': 'سعيد',
                'organization': org,
                'role': User.Role.WORKER,
            },
        )
        if not worker.has_usable_password():
            worker.set_password('Sotrah@2026!')
            worker.save()

        VitalThresholds.objects.get_or_create(organization=org)

        gw, _ = EdgeGateway.objects.get_or_create(
            gateway_uid='RPI4-ASIUT-01',
            defaults={
                'organization': org,
                'status': EdgeGateway.Status.ONLINE,
                'last_heartbeat_at': timezone.now(),
            },
        )
        if gw.organization_id is None:
            gw.organization = org
            gw.status = EdgeGateway.Status.ONLINE
            gw.save()

        vest, _ = SmartVest.objects.get_or_create(
            serial_number='VEST-BE2-001',
            defaults={
                'mac_address': 'AA:BB:CC:DD:EE:01',
                'organization': org,
                'status': SmartVest.Status.ACTIVE,
                'battery_health_pct': 92,
                'assigned_at': timezone.now(),
            },
        )
        if vest.organization_id is None:
            vest.organization = org
            vest.status = SmartVest.Status.ACTIVE
            vest.save()

        assign_vest_to_worker(organization=org, vest=vest, worker=worker, assigned_by=safety_user)

        ingest_telemetry({
            'serial_number': vest.serial_number,
            'gateway_uid': gw.gateway_uid,
            'lat': 27.185,
            'lng': 31.185,
            'heart_rate': 82,
            'respiration_rate': 16,
            'bp_est': '120/80',
            'temp': Decimal('36.7'),
            'activity_state': 'ACTIVE',
            'is_fall': False,
            'battery': 92,
        })

        EmployeeRequest.objects.get_or_create(
            organization=org,
            worker=worker,
            request_type=EmployeeRequest.RequestType.LEAVE,
            start_date=timezone.localdate() + timedelta(days=2),
            defaults={
                'end_date': timezone.localdate() + timedelta(days=3),
                'days_count': 2,
                'reason': 'إجازة عارضة تجريبية',
            },
        )

        Task.objects.get_or_create(
            organization=org,
            title='فحص صمامات خط التكرير (أ)',
            defaults={
                'description': 'فحص دوري لضغط الصمامات ومستشعرات الغاز.',
                'assigned_to': worker,
                'created_by': safety_user,
                'deadline': timezone.now() + timedelta(days=1),
                'priority': Task.Priority.HIGH,
            },
        )

        WorkerNote.objects.get_or_create(
            organization=org,
            category=WorkerNote.Category.FEEDBACK,
            content='اقتراح إضافة مظلة إضافية بجوار بوابة الدخول.',
            defaults={
                'is_anonymous': True,
                'author': worker,
            },
        )

        Announcement.objects.get_or_create(
            organization=org,
            title='تعميم التزام الخوذة والسترة الذكية',
            defaults={
                'content': 'يرجى التأكد من شحن السترة الذكية قبل بدء كل وردية.',
                'is_emergency': False,
                'created_by': safety_user,
            },
        )

        self.stdout.write(self.style.SUCCESS('تمت تهيئة بيانات BE-2 بنجاح!'))
