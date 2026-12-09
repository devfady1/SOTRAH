from datetime import time, timedelta
from decimal import Decimal

from django.core.management.base import BaseCommand
from django.utils import timezone

from apps.accounts.models import User
from apps.attendance.models import AttendanceLog
from apps.core.geo import make_point_geojson
from apps.core.models import Organization
from apps.org_structure.models import Department, ExternalSite, WorkLine
from apps.payroll.models import FinancialAdjustment
from apps.payroll.services import generate_monthly_payroll
from apps.shifts.models import ShiftTemplate, TemporaryTransfer, WorkerSchedule
from apps.workforce.models import EmployeeProfile, MedicalRecord


class Command(BaseCommand):
    help = 'تهيئة البيانات التجريبية لمسار BE-1 (الهيكلة، المواقع، الموظفين، الشيفتات، الحضور، الرواتب)'

    def handle(self, *args, **options):
        self.stdout.write(self.style.NOTICE('بدء تهيئة بيانات BE-1 التجريبية...'))

        org = Organization.objects.first()
        if not org:
            org = Organization.objects.create(
                name='شركة أسيوط الوطنية للبتروكيماويات',
                industry=Organization.IndustryType.OIL_AND_GAS,
                max_vests=50,
                max_users=100,
            )

        owner, _ = User.objects.get_or_create(
            email='factory.owner@sotrah.com',
            defaults={
                'username': 'factory.owner@sotrah.com',
                'first_name': 'أحمد',
                'last_name': 'المنشاوي',
                'organization': org,
                'role': User.Role.FACTORY_OWNER,
            },
        )
        if not owner.has_usable_password():
            owner.set_password('Sotrah@2026!')
            owner.save()

        supervisor, _ = User.objects.get_or_create(
            email='supervisor.be1@sotrah.com',
            defaults={
                'username': 'supervisor.be1@sotrah.com',
                'first_name': 'كريم',
                'last_name': 'محمود',
                'organization': org,
                'role': User.Role.SUPERVISOR,
            },
        )
        if not supervisor.has_usable_password():
            supervisor.set_password('Sotrah@2026!')
            supervisor.save()

        worker, _ = User.objects.get_or_create(
            email='worker.be1@sotrah.com',
            defaults={
                'username': 'worker.be1@sotrah.com',
                'first_name': 'محمود',
                'last_name': 'سعيد',
                'organization': org,
                'role': User.Role.WORKER,
                'blood_type': User.BloodType.O_POS,
            },
        )
        if not worker.has_usable_password():
            worker.set_password('Sotrah@2026!')
            worker.save()

        dept, _ = Department.objects.get_or_create(
            organization=org,
            code='OPS-01',
            defaults={'name': 'العمليات والإنتاج الميداني', 'head_manager': owner},
        )

        site_a, _ = ExternalSite.objects.get_or_create(
            organization=org,
            name='موقع أسيوط الرئيسي - قطاع التكرير',
            defaults={
                'site_type': ExternalSite.SiteType.OIL_FIELD,
                'geofence_polygon': {
                    'type': 'Polygon',
                    'coordinates': [[[31.1700, 27.1700], [31.2000, 27.1700], [31.2000, 27.2000], [31.1700, 27.2000], [31.1700, 27.1700]]],
                },
                'grace_period_minutes': 15,
                'address': 'المنطقة البترولية - أسيوط',
            },
        )

        site_b, _ = ExternalSite.objects.get_or_create(
            organization=org,
            name='مستودع التخزين اللوجستي',
            defaults={
                'site_type': ExternalSite.SiteType.WAREHOUSE,
                'geofence_polygon': {
                    'type': 'Polygon',
                    'coordinates': [[[31.2100, 27.2100], [31.2300, 27.2100], [31.2300, 27.2300], [31.2100, 27.2300], [31.2100, 27.2100]]],
                },
                'grace_period_minutes': 10,
                'address': 'طريق أسيوط الصحراوي',
            },
        )

        line_a, _ = WorkLine.objects.get_or_create(
            organization=org,
            site=site_a,
            name='خط التكرير (أ)',
            defaults={'supervisor': supervisor},
        )
        line_b, _ = WorkLine.objects.get_or_create(
            organization=org,
            site=site_b,
            name='خط الشحن (ب)',
            defaults={'supervisor': supervisor},
        )

        profile, _ = EmployeeProfile.objects.get_or_create(
            organization=org,
            user=worker,
            defaults={
                'employee_code': 'EMP-1001',
                'department': dept,
                'direct_manager': supervisor,
                'primary_site': site_a,
                'primary_work_line': line_a,
                'job_title': 'فني تشغيل ميداني',
                'base_salary': Decimal('7500.00'),
                'hire_date': timezone.localdate() - timedelta(days=180),
            },
        )
        MedicalRecord.objects.get_or_create(
            employee=profile,
            defaults={
                'organization': org,
                'blood_type': User.BloodType.O_POS,
                'chronic_conditions': [],
                'baseline_vitals': {'hr_min': 55, 'hr_max': 115, 'rr_normal': 16, 'temp_normal': 36.8},
            },
        )

        morning_shift, _ = ShiftTemplate.objects.get_or_create(
            organization=org,
            name='الوردية الصباحية',
            defaults={
                'shift_type': ShiftTemplate.ShiftType.MORNING,
                'start_time': time(8, 0),
                'end_time': time(16, 0),
                'max_hours': Decimal('8.00'),
                'overtime_rate': Decimal('1.50'),
            },
        )

        today = timezone.localdate()
        sched, _ = WorkerSchedule.objects.get_or_create(
            organization=org,
            worker=worker,
            date=today,
            defaults={
                'site': site_a,
                'work_line': line_a,
                'shift_template': morning_shift,
                'is_rest_day': False,
            },
        )

        AttendanceLog.objects.get_or_create(
            organization=org,
            worker=worker,
            date=today,
            defaults={
                'schedule': sched,
                'clock_in': timezone.now() - timedelta(hours=4),
                'clock_in_location': make_point_geojson(27.185, 31.185),
                'status': AttendanceLog.Status.ON_TIME,
                'active_hours': Decimal('4.00'),
                'vest_verified': True,
            },
        )

        FinancialAdjustment.objects.get_or_create(
            organization=org,
            worker=worker,
            source_reference=f'SEED-BONUS-{today.year}-{today.month}',
            defaults={
                'adjustment_type': FinancialAdjustment.AdjustmentType.BONUS,
                'amount': Decimal('500.00'),
                'date': today,
                'reason': 'حافز التزام بالسلامة المهنية',
                'created_by': owner,
                'is_approved': True,
            },
        )

        generate_monthly_payroll(org, today.month, today.year)
        self.stdout.write(self.style.SUCCESS('تمت تهيئة بيانات BE-1 بنجاح!'))
