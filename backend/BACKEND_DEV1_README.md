# 🏗️ دليل مطور الباك إند الأول (BE-1) — نواة الشركات، الموارد البشرية، الحضور، والرواتب
> **المسار (Track 1):** `Tenant HR-ERP, Spatial Geofencing & Payroll Core`  
> **المرجع المعماري:** خطة التطوير الشاملة لمنظومة «سُترة» (`Master Plan — sotrah.com`)  
> **الفرع المرجعي:** `dev`  
> **زميل المسار الموازي:** مطور الباك إند الثاني (`BE-2`) — راجع [BACKEND_DEV2_README.md](./BACKEND_DEV2_README.md)

---

## 🎯 ملخص مسؤوليتك في المشروع

أنت المسؤول بالكامل عن **العمود الفقري الإداري والمكاني والمالي للمنشآت (Multi-Tenant HR-ERP Core)** داخل `backend/`:
1. الهيكلة التنظيمية والمواقع الجغرافية ورسم حدود الـ **Geofencing** (`org_structure`).
2. ملف العامل الشامل **360°** والملف الطبي (`workforce`).
3. قوالب وجداول الشيفتات وأيام الراحة والانتقال المؤقت (`shifts`).
4. محرك الحضور والانصراف الجغرافي بـ **PostGIS (`ST_Contains`)** وحساب ساعات العمل الفعلية مقابل الراحة والتأخير (`attendance`).
5. محرك الخصومات والحوافز والرواتب وشاشة الإغلاق الشهري (`payroll`).
6. محرك التقارير والتصدير **PDF / Excel** ومؤشرات لوحة الإدارة (`reports_exports`).

---

## 🔒 خريطة ملكية الملفات (Zero-Conflict File Ownership)

> [!CAUTION]
> **القاعدة الذهبية لمنع تعارض GitHub بنسبة 100%:**  
> لا تعدّل أي ملف في قائمة "ممنوع التعديل" بعد دمج `Phase 0`. لو احتجت تعديلاً مشتركاً، يتم التنسيق أولاً مع `BE-2` عبر PR مستقل صغير على `dev`.

### ✅ ملفات ومجلدات ملكك حصرياً (تعدّل وتضيف فيها بحرية كاملة)
```text
backend/
├── requirements-be1.txt                     # حزمك الإضافية (openpyxl, weasyprint/reportlab, ...)
├── sotrah_backend/
│   ├── apps_be1.py                          # تسجيل تطبيقاتك في INSTALLED_APPS
│   ├── urls_be1.py                          # ربط مسارات URL لتطبيقاتك فقط
│   └── celery_be1.py                        # جدول المهام الدورية (Celery Beat) الخاصة بك
└── apps/
    ├── org_structure/                       # Department, ExternalSite, WorkLine
    ├── workforce/                           # EmployeeProfile, MedicalRecord, 360° Profile
    ├── shifts/                              # ShiftTemplate, WorkerSchedule, TemporaryTransfer
    ├── attendance/                          # AttendanceLog + PostGIS ST_Contains + Celery Late/Absent
    ├── payroll/                             # FinancialAdjustment, MonthlyPayroll, Monthly Closing
    └── reports_exports/                     # Excel / PDF Reports + HR Overview KPIs
```

### 🚫 ملفات ممنوع تعديلها إطلاقاً (ملك `BE-2` أو مجمدة بعد Phase 0)
* `backend/sotrah_backend/settings.py` *(مجمّد — يستورد `BE1_APPS` و`CELERY_BEAT_BE1` تلقائياً)*
* `backend/sotrah_backend/urls.py` *(مجمّد — يستورد `urls_be1.py` و`urls_be2.py` تلقائياً)*
* `backend/requirements.txt` *(مجمّد — يستورد `-r requirements-be1.txt` و`-r requirements-be2.txt`)*
* `backend/sotrah_backend/asgi.py` و `celery.py` *(ملك `BE-2`)*
* `backend/sotrah_backend/apps_be2.py`، `urls_be2.py`، `celery_be2.py`، `requirements-be2.txt` *(ملك `BE-2`)*
* `backend/apps/owner_tenants/` و `backend/apps/owner_fleet/` *(مكتملة للـ Owner Dashboard — اقرأ منها فقط ولا تعدل موديلاتها)*
* `backend/apps/iot_safety/`، `comms/`، `requests_tasks/`، `tenant_audit/` *(ملك `BE-2`)*
* `backend/apps/core/management/commands/seed_demo_data.py` *(مجمّد — أنشئ أمرك الخاص `seed_be1_data` داخل `apps/org_structure/management/commands/`)*
* `docker-compose.yml` و `backend/Dockerfile` *(ملك `BE-2` مع مراجعتك)*

---

## ⚡ المرحلة التحضيرية (Phase 0 — تُنفَّذ مرة واحدة قبل الانطلاق المتوازي)

قبل أن يتفرع المطوران في Sprint 1، يتم دمج PR واحد سريع على `dev` بعنوان `feat/backend-parallel-foundation` (بالتنسيق بين BE-1 وBE-2 خلال أول ساعتين) لتجميد البنية المشتركة:

1. **توحيد الأدوار الـ 7 + الحفاظ على توافق `owner-dashboard` والاختبارات الحالية:**
   * إضافة الأدوار الموحدة في `apps/accounts/models.py`:
     `SUPER_ADMIN` (منصة سُترة فقط)، و7 أدوار داخل المنشأة: `FACTORY_OWNER`، `MANAGER`، `HR_MANAGER`، `SAFETY_MEDICAL`، `SUPERVISOR`، `SENIOR`، `WORKER`.
   * الإبقاء على توافق عكسي (Aliases/Mapping) في `apps/accounts/permissions.py` للأدوار القديمة (`COMPANY_ADMIN` ↦ `FACTORY_OWNER`، `SAFETY_OFFICER`/`MEDICAL_STAFF` ↦ `SAFETY_MEDICAL`، `FIELD_SUPERVISOR` ↦ `SUPERVISOR`) حتى لا تتعطل اختبارات `accounts` و`owner_tenants` و`owner_fleet`.
2. **إنشاء `apps/core/tenant_mixins.py`:**
   * `TenantModel` (Abstract Base Model يضيف `organization = models.ForeignKey(Organization, on_delete=models.CASCADE, db_index=True)` مع `TimeStampedModel`).
   * `TenantScopedViewMixin` يفلتر `get_queryset()` تلقائياً بـ `organization=self.request.user.organization` ويمنع أي تسريب بيانات بين الشركات (**Multi-Tenant Isolation**)، كما يمنع `SUPER_ADMIN` من خلط بياناته بالخطأ إلا عبر مسارات `/api/v1/owner/`.
3. **إنشاء `apps/core/signals.py` (عقد التواصل غير المباشر بين BE-1 وBE-2):**
   ```python
   from django.dispatch import Signal

   # يطلقها BE-2 عند الاعتماد النهائي لطلب موظف (سلفة / تبديل شيفت / إجازة)
   employee_request_approved = Signal()

   # يطلقها BE-1 عند رصد تأخير أو غياب لإرسال إشعار عبر BE-2
   attendance_violation_detected = Signal()

   # يطلقها BE-2 عند تسجيل بلاغ طوارئ SOS أو تجاوز مؤشر حيوي
   safety_alert_created = Signal()
   ```
4. **تجهيز ملفات الفصل التلقائي (Hook Files):**
   * `sotrah_backend/apps_be1.py` (`BE1_APPS = []`) و `apps_be2.py` (`BE2_APPS = []`) مستوردان داخل `settings.py`.
   * `sotrah_backend/urls_be1.py` و `urls_be2.py` مربوطان داخل `sotrah_backend/urls.py` تحت `api/v1/`.
   * `sotrah_backend/celery_be1.py` و `celery_be2.py` مدمجان داخل `CELERY_BEAT_SCHEDULE` في `settings.py`.
   * `backend/requirements-be1.txt` و `backend/requirements-be2.txt` مربوطان داخل `backend/requirements.txt`.
5. **تهيئة PostGIS بمرونة لبيئة Docker وGitHub CI:**
   * في `settings.py`: تفعيل `django.contrib.gis.db.backends.postgis` عند وجود `USE_POSTGIS=True` في `.env` (بيئة Docker/Production)، مع دعم `spatialite` أو fallback آمن للاختبارات المحلية حتى يظل `django-ci.yml` أخضر دائماً.

---

## 🌿 قواعد Git & GitHub الخاصة بك (BE-1)

* **بادئة فروعك دائماً `be1/`:**
  * Sprint 1: `be1/sprint1-org-workforce-shifts`
  * Sprint 2: `be1/sprint2-attendance-payroll`
  * Sprint 3: `be1/sprint3-profile360-hr-kpis`
  * Sprint 4: `be1/sprint4-reports-exports`
* **دورة العمل اليومية:**
  ```bash
  git checkout dev
  git pull origin dev
  git checkout -b be1/sprint1-org-workforce-shifts
  # ... اكتب كودك واختباراتك ...
  python manage.py check
  python manage.py test apps.org_structure apps.workforce apps.shifts
  git push -u origin be1/sprint1-org-workforce-shifts
  ```
* **قواعد الـ Migrations:** كل Migrations تنشئها تكون حصراً داخل تطبيقاتك الستة (`org_structure`, `workforce`, `shifts`, `attendance`, `payroll`, `reports_exports`). لا تقم أبداً بعمل `makemigrations accounts` أو `core` بدون تنسيق مسبق.
* **دمج سريع في نهاية كل Sprint:** افتح PR إلى `dev` — يجب أن ينجح `Sotrah Backend CI` بالكامل قبل الدمج.

---

## 📅 خطة التنفيذ التفصيلية (Sprints 1 – 5)

### 🟢 Sprint 1: الهيكلة التنظيمية، الملف 360°، والشيفتات
> **الأولوية القصوى في الأسبوع الأول:** إنهاء ودمج `org_structure` مبكراً لأن `BE-2` سيستورد `Department` و`WorkLine` في **Sprint 2** داخل تطبيق `comms`.

#### 1. تطبيق `apps/org_structure`
* **الموديلات (ترث من `TenantModel`):**
  * `Department`: `id (UUID)`, `organization`, `name`, `code`, `head_manager (FK -> User, null=True)`, `is_active`.
  * `ExternalSite`: `id (UUID)`, `organization`, `name`, `site_type (FACTORY/CONSTRUCTION/OIL_FIELD/WAREHOUSE/REMOTE)`, `geofence_polygon (PolygonField, srid=4326)`, `grace_period_minutes (PositiveIntegerField, default=15)`, `address`, `is_active`.
  * `WorkLine`: `id (UUID)`, `organization`, `site (FK -> ExternalSite)`, `name`, `zone_polygon (PolygonField, srid=4326, null=True, blank=True)`, `supervisor (FK -> User, null=True)`, `senior (FK -> User, null=True)`, `is_active`.
* **أهم الـ Endpoints (في `urls_be1.py` تحت `org/`):**
  * `GET/POST /api/v1/org/departments/` & `GET/PATCH/DELETE /api/v1/org/departments/{id}/`
  * `GET/POST /api/v1/org/sites/` & `GET/PATCH/DELETE /api/v1/org/sites/{id}/` *(يدعم GeoJSON لرسم Leaflet Draw)*
  * `GET/POST /api/v1/org/work-lines/` & `GET/PATCH/DELETE /api/v1/org/work-lines/{id}/`
* **الصلاحيات (RBAC):** الإنشاء والتعديل لـ `FACTORY_OWNER` و`MANAGER` (والقراءة لباقي أدوار المنشأة حسب النطاق: `SUPERVISOR` يرى موقعه فقط، `SENIOR` يرى خطه فقط).

#### 2. تطبيق `apps/workforce`
* **الموديلات (ترث من `TenantModel`):**
  * `EmployeeProfile`: `user (OneToOne -> User)`, `organization`, `employee_code (unique per org)`, `department (FK -> Department)`, `direct_manager (FK -> User, null=True)`, `primary_site (FK -> ExternalSite, null=True)`, `primary_work_line (FK -> WorkLine, null=True)`, `job_title`, `base_salary (DecimalField)`, `hire_date`, `status (ACTIVE/ON_LEAVE/SUSPENDED/TERMINATED)`, `emergency_contact_name`, `emergency_contact_phone`.
  * `MedicalRecord`: `employee (OneToOne -> EmployeeProfile)`, `organization`, `blood_type`, `chronic_conditions (JSONField / TextField)`, `allergies`, `medications`, `baseline_vitals (JSONField: hr_min, hr_max, rr_normal, temp_normal)`, `notes`, `last_checkup_date`.
* **أهم الـ Endpoints (تحت `workforce/`):**
  * `GET/POST /api/v1/workforce/employees/` (مع بحث وفلاتر: `department`, `site`, `status`, `role`).
  * `GET/PATCH /api/v1/workforce/employees/{id}/`
  * `GET/PUT/PATCH /api/v1/workforce/employees/{id}/medical-record/` *(الكتابة مقصورة على `SAFETY_MEDICAL` و`FACTORY_OWNER`)*.
  * `GET /api/v1/workforce/me/` *(لتطبيق Flutter: بيانات العامل الحالية)*.

#### 3. تطبيق `apps/shifts`
* **الموديلات (ترث من `TenantModel`):**
  * `ShiftTemplate`: `organization`, `name`, `shift_type (MORNING/EVENING/NIGHT)`, `start_time`, `end_time`, `max_hours (DecimalField)`, `overtime_rate (DecimalField, default=1.5)`, `is_active`.
  * `WorkerSchedule`: `organization`, `worker (FK -> User)`, `site (FK -> ExternalSite)`, `work_line (FK -> WorkLine, null=True)`, `shift_template (FK -> ShiftTemplate, null=True)`, `date (DateField)`, `is_rest_day (BooleanField, default=False)` — مع قيد `UniqueConstraint(fields=['organization', 'worker', 'date'])`.
  * `TemporaryTransfer`: `organization`, `worker (FK -> User)`, `from_line (FK -> WorkLine)`, `to_line (FK -> WorkLine)`, `start_dt (DateTimeField)`, `end_dt (DateTimeField)`, `reason`, `assigned_by (FK -> User)`, `is_active`.
* **أهم الـ Endpoints (تحت `shifts/`):**
  * `CRUD /api/v1/shifts/templates/`
  * `GET/POST /api/v1/shifts/schedules/` + `POST /api/v1/shifts/schedules/bulk/` *(لشاشة Schedule Builder بعرض Employee View وShift View)*
  * `GET /api/v1/shifts/my-schedule/` *(لتطبيق Flutter: جدول الأسبوع والشهر)*
  * `GET/POST/PATCH /api/v1/shifts/transfers/` *(النقل المؤقت — متاح لـ `FACTORY_OWNER`, `MANAGER`, `HR_MANAGER`, و`SUPERVISOR` داخل موقعه فقط)*.

#### 4. أمر البيانات التجريبية واختبارات Sprint 1
* أنشئ أمر `python manage.py seed_be1_data` داخل `apps/org_structure/management/commands/seed_be1_data.py`.
* اكتب اختبارات **Multi-Tenant Isolation Tests** تثبت أن مستخدم الشركة (أ) لا يستطيع أبداً رؤية أو تعديل أقسام/مواقع/موظفي الشركة (ب).

---

### 🟡 Sprint 2: الحضور الجغرافي (Geofencing) + محرك الرواتب والإغلاق الشهري

#### 1. تطبيق `apps/attendance`
* **الموديل (`AttendanceLog` يرث من `TenantModel`):**
  * `organization`, `worker (FK -> User)`, `schedule (OneToOne/FK -> WorkerSchedule, null=True)`, `date`, `clock_in (DateTimeField, null=True)`, `clock_out (DateTimeField, null=True)`, `clock_in_location (PointField, srid=4326, null=True)`, `clock_out_location (PointField, srid=4326, null=True)`, `active_hours (DecimalField, default=0)`, `rest_hours (DecimalField, default=0)`, `late_minutes (PositiveIntegerField, default=0)`, `overtime_minutes (PositiveIntegerField, default=0)`, `status (ON_TIME/LATE/ABSENT/EARLY_OUT/NO_CLOCK_OUT)`, `vest_verified (BooleanField, default=False)`.
* **المنطق الجغرافي (`apps/attendance/services.py`):**
  * عند `POST /api/v1/attendance/clock-in/`:
    1. استلم `{ "lat": ..., "lng": ... }` وشيّك عبر PostGIS **`ST_Contains`** أن النقطة داخل `ExternalSite.geofence_polygon` لموقع شيفت اليوم.
    2. **توسيع النطاق تلقائياً أثناء النقل المؤقت:** افحص وجود `TemporaryTransfer` نشط حالياً للعامل (`start_dt <= now <= end_dt`) — إن وجد، اسمح بالتحقق داخل موقع `to_line.site` أيضاً!
    3. **التحقق من ارتباط السترة (Vest Binding Check):** استدعِ helper آمن يفحص وجود سترة مخصصة ونشطة للعامل (عند توفر `iot_safety` من `BE-2`، مع fallback قابل للاختبار).
    4. احسب `late_minutes` مقارنة بـ `ShiftTemplate.start_time + ExternalSite.grace_period_minutes`.
  * عند `POST /api/v1/attendance/clock-out/`: احسب `active_hours`، `rest_hours`، `overtime_minutes`، وحالة `EARLY_OUT`.
* **المهمة الخلفية (`apps/attendance/tasks.py` — مسجلة في `celery_be1.py`):**
  * `detect_late_and_absent_workers`: تعمل دورياً كل 15 دقيقة وتفحص الشيفتات التي تجاوزت `grace_period_minutes` بدون `clock_in`، فتسجّل `LATE` أو `ABSENT`، وتنشئ خصماً تلقائياً في `FinancialAdjustment`، وتطلق إشارة `attendance_violation_detected.send(...)` ليرسل `BE-2` إشعاراً فورياً.
* **الـ Endpoints (تحت `attendance/`):**
  * `POST /api/v1/attendance/clock-in/` & `POST /api/v1/attendance/clock-out/` *(لـ Flutter)*
  * `GET /api/v1/attendance/logs/` *(فلاتر: `date_from`, `date_to`, `site`, `department`, `worker`, `status`)*
  * `GET /api/v1/attendance/my-summary/?month=&year=` *(ملخص الشهر لتطبيق Flutter)*

#### 2. تطبيق `apps/payroll`
* **الموديلات (ترث من `TenantModel`):**
  * `FinancialAdjustment`: `organization`, `worker (FK -> User)`, `adjustment_type (LATE/ABSENCE/LOAN/PENALTY/BONUS/OVERTIME)`, `amount (DecimalField)`, `date (DateField)`, `reason (TextField)`, `source_reference (CharField, blank=True)`, `created_by (FK -> User, null=True)`, `is_approved (BooleanField, default=True)`.
  * `MonthlyPayroll`: `organization`, `worker (FK -> User)`, `month (1-12)`, `year`, `base_salary`, `total_overtime`, `total_incentives`, `total_additions`, `total_lateness`, `total_absence`, `total_loans`, `total_penalties`, `total_deductions`, `net_salary`, `is_closed (BooleanField, default=False)`, `closed_by (FK -> User, null=True)`, `closed_at (DateTimeField, null=True)` — مع قيد `UniqueConstraint(fields=['organization', 'worker', 'month', 'year'])`.
* **المعادلة الحاكمة:**
  ```text
  Net Salary = Base Salary + Overtime + Incentives - (Lateness + Absence + Loans + Penalties)
  ```
* **استقبال إشارات `BE-2` (`apps/payroll/signals.py` و `apps/shifts/signals.py`):**
  * عند إطلاق `employee_request_approved`:
    * لو `request_type == 'LOAN'` ← أنشئ `FinancialAdjustment(adjustment_type='LOAN', amount=...)` تلقائياً.
    * لو `request_type == 'SHIFT_SWAP'` ← نفّذ تبديل `WorkerSchedule` بين العاملين تلقائياً.
* **الـ Endpoints (تحت `payroll/`):**
  * `GET/POST/PATCH /api/v1/payroll/adjustments/` *(مع دعم توصية `SUPERVISOR` بجزاء/حافز `is_approved=False` واعتماد `HR_MANAGER`/`FACTORY_OWNER`)*
  * `GET /api/v1/payroll/monthly/?month=&year=`
  * `POST /api/v1/payroll/monthly/generate/` *(حساب رواتب الشهر)*
  * `GET /api/v1/payroll/closing-preview/?month=&year=` *(شاشة تصفية المعلقات Closing Screen)*
  * `POST /api/v1/payroll/monthly/close/` *(قفل الشهر ومنع تعديل خصوماته — `HR_MANAGER` / `FACTORY_OWNER` فقط)*
  * `GET /api/v1/payroll/my-payslip/?month=&year=` *(كشف الراتب والخصومات التفصيلي لـ Flutter)*

---

### 🟠 Sprint 3: الملف الموحد 360° ومؤشرات لوحة الإدارة (HR Overview)

1. **Endpoint ملف العامل الشامل (`GET /api/v1/workforce/employees/{id}/profile-360/`):**
   * يجمّع في استجابة منظمة: البيانات الشخصية والوظيفية، القسم والموقع وخط العمل، السجل الطبي (`MedicalRecord`)، شيفت اليوم والنقل المؤقت، ملخص الحضور الشهري، وكشف الخصومات والراتب — مع تضمين ملخص السترة وآخر القراءات والطلبات (بقراءة آمنة من تطبيقات `BE-2` المدمجة في `dev`).
2. **Endpoint مؤشرات الإدارة والموارد البشرية (`GET /api/v1/reports/overview/hr/`):**
   * عدادات الحضور/الغياب/التأخير اليومية، ساعات العمل الفعلية مقابل الراحة، نسبة التغطية في المواقع، وحالة الإغلاق الشهري.
3. **تحسين الأداء (Query Optimization):**
   * إضافة `select_related` / `prefetch_related` و`Database Indexes` على `(organization, date)` في `WorkerSchedule` و`AttendanceLog` و`FinancialAdjustment`.

---

### 🔵 Sprint 4: التقارير والتصدير (PDF / Excel) + اختبارات التكامل

#### تطبيق `apps/reports_exports`
* أضف مكتبات التصدير في `backend/requirements-be1.txt` (مثل `openpyxl` لتصدير Excel و`reportlab` أو `weasyprint` مع دعم العربية لتصدير PDF).
* **الـ Endpoints (تحت `reports/`):**
  * `GET /api/v1/reports/attendance/?format=json|xlsx|pdf&date_from=&date_to=&site=`
  * `GET /api/v1/reports/payroll/?format=json|xlsx|pdf&month=&year=`
  * `GET /api/v1/reports/safety/?format=json|xlsx|pdf&date_from=&date_to=` *(يقرأ من `iot_safety.SafetyAlert` بعد دمج BE-2)*
  * `GET /api/v1/reports/requests-tasks/?format=json|xlsx|pdf` *(يقرأ من `requests_tasks` بعد دمج BE-2)*
  * `GET /api/v1/reports/vest-readiness/?format=json|xlsx|pdf` *(يقرأ من `owner_fleet.SmartVest` & `EdgeGateway`)*
* **Integration Tests الشاملة:**
  * سيناريو كامل: إنشاء منشأة ← قسم وموقع بـ Polygon ← موظف بملف طبي ← شيفت ← نقل مؤقت ← Clock-in جغرافي ← غياب/تأخير ← موافقة سلفة (Signal) ← إغلاق شهري ← تصدير Excel/PDF.

---

### 🟣 Sprint 5: التحقق الميداني والتشغيل الإنتاجي (مشترك مع BE-2)

* مراجعة وتجربة `docker-compose.yml` على PostgreSQL + PostGIS الحقيقي.
* اختبار دقة الـ Geofence ميدانياً (`ST_Contains`) مع GPS حقيقي من الموبايل والسترة، والتأكد من عمل `TemporaryTransfer` بدون أخطاء.
* التأكد من اجتياز كافة اختبارات المشروع بالكامل (`python manage.py test`).

---

## 🛠️ أوامر سريعة لتشغيل بيئتك واختبار كودك

```bash
# 1. تشغيل خدمات البنية التحتية (بعد ما BE-2 يرفع docker-compose.yml في Sprint 1)
docker compose up -d postgres redis

# 2. تثبيت الاعتماديات
cd backend
pip install -r requirements.txt

# 3. تطبيق الـ Migrations والبيانات التجريبية
python manage.py migrate
python manage.py seed_demo_data
python manage.py seed_be1_data

# 4. تشغيل الاختبارات الخاصة بك فقط أثناء التطوير
python manage.py test apps.org_structure apps.workforce apps.shifts apps.attendance apps.payroll apps.reports_exports

# 5. تشغيل كل الاختبارات قبل فتح PR على dev
python manage.py check
python manage.py test
```

---

## ✅ قائمة التحقق قبل كل Pull Request (PR Checklist)
- [ ] لم أعدّل أي ملف خارج قائمتي الحصرية (`apps_be1.py`, `urls_be1.py`, `celery_be1.py`, `requirements-be1.txt` وتطبيقاتي الستة).
- [ ] كل Model جديد يرث من `TenantModel` ويحقق عزل `organization_id`.
- [ ] كل View محمي بصلاحيات الـ RBAC الموحدة ولا يسمح بتسريب بيانات بين الشركات.
- [ ] عملت `git pull --rebase origin dev` وتأكدت من نجاح `python manage.py check` و`python manage.py test`.
