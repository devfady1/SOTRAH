# 📡 دليل مطور الباك إند الثاني (BE-2) — الـ IoT، البث اللحظي، السلامة، التواصل، والطلبات
> **المسار (Track 2):** `IoT Telemetry, Realtime Safety Engine, Comms, Requests/Tasks & DevOps`  
> **المرجع المعماري:** خطة التطوير الشاملة لمنظومة «سُترة» (`Master Plan — sotrah.com`)  
> **الفرع المرجعي:** `dev`  
> **زميل المسار الموازي:** مطور الباك إند الأول (`BE-1`) — راجع [BACKEND_DEV1_README.md](./BACKEND_DEV1_README.md)

---

## 🎯 ملخص مسؤوليتك في المشروع

أنت المسؤول بالكامل عن **محرك الزمن الحقيقي (Realtime Engine) وبيانات السترات الذكية والتشغيل الميداني والتواصل والبنية التحتية** داخل `backend/`:
1. عقد بيانات الـ IoT (`docs/IOT_TELEMETRY_CONTRACT.md`) ومحاكاة السترات (`mock_vest_simulator.py`) وبيئة Docker المحلية (PostGIS + Redis + Mosquitto).
2. محرك السلامة والمراقبة الحيوية اللحظية (`iot_safety`): استقبال Telemetry والـ SOS، الحدود المرجعية `VitalThresholds`، ربط السترة بالعامل (QR)، البث اللحظي بـ **Django Channels + Redis (WebSockets)**، ربط **MQTT + بث الطوارئ العكسي**، إشعارات **FCM**، ومراقبة انقطاع البوابات والبطارية.
3. نظام الطلبات والموافقات المتدرجة وإدارة المهام (`requests_tasks`).
4. نظام التواصل والبلاغات والأعطال الفنية مع **حماية البلاغات المجهولة** والتعميمات والإشعارات (`comms`).
5. سجل التدقيق الداخلي للمنشأة وإعدادات المديرين (`tenant_audit`) وتجهيز **Docker / Daphne / Celery** للنشر الإنتاجي.

---

## 🔒 خريطة ملكية الملفات (Zero-Conflict File Ownership)

> [!CAUTION]
> **القاعدة الذهبية لمنع تعارض GitHub بنسبة 100%:**  
> لا تعدّل أي ملف في قائمة "ممنوع التعديل" بعد دمج `Phase 0`. لو احتجت تعديلاً مشتركاً، يتم التنسيق أولاً مع `BE-1` عبر PR مستقل صغير على `dev`.

### ✅ ملفات ومجلدات ملكك حصرياً (تعدّل وتضيف فيها بحرية كاملة)
```text
SOTRAH/
├── docker-compose.yml                       # PostgreSQL/PostGIS + Redis + Mosquitto + Daphne + Celery
├── docs/
│   └── IOT_TELEMETRY_CONTRACT.md            # عقد JSON الرسمي بين ESP32 / RPi4 والـ Backend
└── backend/
    ├── Dockerfile                           # صورة الإنتاج للـ Backend + Daphne + Celery
    ├── requirements-be2.txt                 # حزمك الإضافية (channels, daphne, channels-redis, celery, paho-mqtt, firebase-admin, ...)
    ├── scripts/
    │   └── mock_vest_simulator.py           # محاكي بايثون لضغط السترات وبث الـ SOS/Telemetry
    ├── sotrah_backend/
    │   ├── asgi.py                          # إعداد Django Channels + WebSocket JWT Auth
    │   ├── celery.py                        # تطبيق Celery الأساسي (autodiscover_tasks)
    │   ├── apps_be2.py                      # تسجيل تطبيقاتك في INSTALLED_APPS
    │   ├── urls_be2.py                      # ربط مسارات URL لتطبيقاتك فقط
    │   └── celery_be2.py                    # جدول المهام الدورية (Celery Beat) الخاصة بك
    └── apps/
        ├── iot_safety/                      # VitalThresholds, VestAssignment, VestTelemetry, SafetyAlert, WS, MQTT, FCM
        ├── requests_tasks/                  # EmployeeRequest (2-step approvals), Task
        ├── comms/                           # WorkerNote (Anonymous Guard), Announcement, Notification
        └── tenant_audit/                    # TenantAuditLog + Tenant Managers/RBAC & Settings APIs
```

### 🚫 ملفات ممنوع تعديلها إطلاقاً (ملك `BE-1` أو مجمدة بعد Phase 0)
* `backend/sotrah_backend/settings.py` *(مجمّد — يستورد `BE2_APPS` و`CELERY_BEAT_BE2` تلقائياً)*
* `backend/sotrah_backend/urls.py` *(مجمّد — يستورد `urls_be1.py` و`urls_be2.py` تلقائياً)*
* `backend/requirements.txt` *(مجمّد — يستورد `-r requirements-be1.txt` و`-r requirements-be2.txt`)*
* `backend/sotrah_backend/apps_be1.py`، `urls_be1.py`، `celery_be1.py`، `requirements-be1.txt` *(ملك `BE-1`)*
* `backend/apps/owner_tenants/` و `backend/apps/owner_fleet/` *(مكتملة للـ Owner Dashboard — **لا تعدّل `SmartVest` أو `EdgeGateway` مباشرة!** اربط معهما بـ `ForeignKey` داخل `iot_safety.VestAssignment` للحفاظ على كل اختبارات Owner Dashboard سليمة)*
* `backend/apps/org_structure/`، `workforce/`، `shifts/`، `attendance/`، `payroll/`، `reports_exports/` *(ملك `BE-1`)*
* `backend/apps/core/management/commands/seed_demo_data.py` *(مجمّد — أنشئ أمرك الخاص `seed_be2_data` داخل `apps/iot_safety/management/commands/`)*

---

## ⚡ المرحلة التحضيرية (Phase 0 — تُنفَّذ مرة واحدة قبل الانطلاق المتوازي)

قبل أن يتفرع المطوران في Sprint 1، يتم دمج PR واحد سريع على `dev` بعنوان `feat/backend-parallel-foundation` (بالتنسيق بين BE-1 وBE-2 خلال أول ساعتين) لتجميد البنية المشتركة:

1. **توحيد الأدوار الـ 7 + الحفاظ على توافق `owner-dashboard` والاختبارات الحالية:**
   * إضافة الأدوار الموحدة في `apps/accounts/models.py`: `SUPER_ADMIN` (منصة سُترة)، والـ 7 أدوار داخل المنشأة (`FACTORY_OWNER`, `MANAGER`, `HR_MANAGER`, `SAFETY_MEDICAL`, `SUPERVISOR`, `SENIOR`, `WORKER`) مع Aliases عكسية في `permissions.py` لحماية اختبارات `owner_tenants` و`owner_fleet`.
2. **إنشاء `apps/core/tenant_mixins.py`:**
   * `TenantModel` (يفرض `organization = ForeignKey(Organization)`).
   * `TenantScopedViewMixin` لعزل بيانات كل منشأة تلقائياً.
3. **إنشاء `apps/core/signals.py` (عقد التواصل غير المباشر مع `BE-1`):**
   * تطلق أنت `employee_request_approved.send(...)` عند الاعتماد النهائي للطلب ← ويستمع لها `BE-1` في `payroll` و`shifts` تلقائياً بدون أي استيراد متبادل!
   * وتستمع أنت في `comms/signals.py` لإشارة `attendance_violation_detected` التي يطلقها `BE-1` ← فترسل `Notification` للعامل والمشرف تلقائياً!
4. **تجهيز ملفات الفصل التلقائي (Hook Files):**
   * `apps_be1.py` / `apps_be2.py`، `urls_be1.py` / `urls_be2.py`، `celery_be1.py` / `celery_be2.py`، `requirements-be1.txt` / `requirements-be2.txt`.
   * إعداد `CHANNEL_LAYERS` (Redis مع `InMemoryChannelLayer` كـ fallback في الاختبارات وCI) و`CELERY_BROKER_URL` و`ASGI_APPLICATION = 'sotrah_backend.asgi.application'` في `settings.py`.

---

## 🌿 قواعد Git & GitHub الخاصة بك (BE-2)

* **بادئة فروعك دائماً `be2/`:**
  * Sprint 1: `be2/sprint1-docker-iot-contract-ingestion`
  * Sprint 2: `be2/sprint2-requests-tasks-comms`
  * Sprint 3: `be2/sprint3-realtime-ws-mqtt-fcm`
  * Sprint 4: `be2/sprint4-tenant-audit-settings`
  * Sprint 5: `be2/sprint5-production-devops`
* **نقطة المزامنة الذهبية (بداية Sprint 2):**
  * في Sprint 1 شغلك لا يعتمد نهائياً على `BE-1` (يعتمد فقط على `Organization` و`User` و`SmartVest` و`EdgeGateway` الموجودة بالفعل).
  * قبل بدء **Sprint 2** (`comms`), اعمل `git pull origin dev` للحصول على `org_structure.Department` و`org_structure.WorkLine` اللي خلّصهم `BE-1` في Sprint 1.
* **دورة العمل اليومية:**
  ```bash
  git checkout dev
  git pull origin dev
  git checkout -b be2/sprint1-docker-iot-contract-ingestion
  # ... اكتب كودك واختباراتك ...
  python manage.py check
  python manage.py test apps.iot_safety
  git push -u origin be2/sprint1-docker-iot-contract-ingestion
  ```

---

## 📅 خطة التنفيذ التفصيلية (Sprints 1 – 5)

### 🟢 Sprint 1: بنية Docker المحلية، عقد الـ IoT، ونواة `iot_safety`

#### 1. البنية المحلية (`docker-compose.yml` + `sotrah_backend/celery.py`)
* أنشئ `docker-compose.yml` في جذر المستودع لتشغيل:
  * `postgis/postgis:16-3.4` (قاعدة بيانات PostgreSQL + PostGIS)
  * `redis:7-alpine` (لـ Celery وDjango Channels)
  * `eclipse-mosquitto:2` (وسيط MQTT المحلي)
* فعّل `sotrah_backend/celery.py` مع `app.autodiscover_tasks()` ليكتشف مهامك ومهام `BE-1` تلقائياً.

#### 2. تثبيت عقد الـ IoT ومحاكاة السترة (لعدم تعطيل تيم الويب والموبايل والـ Embedded)
* أنشئ `docs/IOT_TELEMETRY_CONTRACT.md` يوثّق بدقة:
  * صيغة JSON لحزمة القياس الدوري (كل 15–30 ثانية): `serial_number`, `gateway_uid` (optional), `lat`, `lng`, `heart_rate`, `respiration_rate`, `bp_est`, `temp`, `activity_state`, `is_fall`, `battery`, `timestamp`.
  * صيغة حزمة الطوارئ الفورية `SOS_ALERT` (`event_type: "MANUAL_SOS" | "FALL_DETECTED"`).
  * Topics الـ MQTT:
    * استقبال: `sotrah/org/{org_id}/vest/{serial}/telemetry` و `sotrah/org/{org_id}/vest/{serial}/sos`
    * بث طوارئ عكسي: `sotrah/org/{org_id}/site/{site_id}/broadcast` (لتفعيل Buzzer/Vibration)
* أنشئ `backend/scripts/mock_vest_simulator.py`: سكربت بايثون يرسل قراءات وهمية واقعية لعدة سترات عبر HTTP/MQTT مع خيار إرسال `SOS` أو `Fall` لاختبار الضغط والبث اللحظي.

#### 3. نواة تطبيق `apps/iot_safety`
* **الموديلات (ترث من `TenantModel` وتربط مع `owner_fleet` بدون تعديله):**
  * `VitalThresholds`: `organization (OneToOne)`, `hr_min (default=50)`, `hr_max (default=130)`, `rr_min (default=10)`, `rr_max (default=28)`, `temp_max (default=38.5)`, `battery_low_pct (default=20)`, `gateway_offline_minutes (default=5)`.
  * `VestAssignment`: `organization`, `vest (FK -> owner_fleet.SmartVest)`, `worker (FK -> User)`, `assigned_by (FK -> User)`, `assigned_at`, `unassigned_at (null=True)`, `is_active (BooleanField, default=True)` — مع `UniqueConstraint` يضمن عدم ربط نفس السترة النشطة بعاملين في نفس اللحظة.
  * `VestTelemetry`: `organization`, `vest (FK -> owner_fleet.SmartVest)`, `worker (FK -> User, null=True)`, `location (PointField, srid=4326, null=True)`, `heart_rate`, `respiration_rate`, `bp_est (CharField, blank=True)`, `temp (DecimalField)`, `activity_state (ACTIVE/RESTING/IDLE/FALL)`, `is_fall (BooleanField, default=False)`, `battery (PositiveSmallIntegerField)`, `timestamp (DateTimeField, db_index=True)`.
  * `SafetyAlert`: `organization`, `vest (FK -> SmartVest)`, `worker (FK -> User, null=True)`, `alert_type (MANUAL_SOS/FALL_DETECTED/HIGH_HR/LOW_HR/HIGH_TEMP/HIGH_RR/LOW_BATTERY/GATEWAY_OFFLINE)`, `severity (WARNING/CRITICAL)`, `location (PointField, srid=4326, null=True)`, `status (OPEN/ACKNOWLEDGED/RESOLVED/FALSE_ALARM)`, `resolved_by (FK -> User, null=True)`, `resolved_at (null=True)`, `response_time_sec (PositiveIntegerField, null=True)`, `resolution_notes`.
* **أهم الـ Endpoints في Sprint 1 (في `urls_be2.py` تحت `iot/`):**
  * `POST /api/v1/iot/telemetry/` *(استقبال حزمة Telemetry عبر HTTP + تحديث `SmartVest.last_seen_at` و`battery_health_pct` + فحص `VitalThresholds` وتوليد `SafetyAlert` تلقائياً)*
  * `POST /api/v1/iot/sos/` *(طوارئ فورية بأولوية قصوى من السترة أو من تطبيق Flutter)*
  * `GET /api/v1/iot/vests/` & `POST /api/v1/iot/vests/{vest_id}/assign-worker/` & `POST /api/v1/iot/vests/bind-qr/` *(ربط السترة بالعامل أو مسح QR من Flutter)*
  * `GET /api/v1/iot/gateways/` *(مراقبة بوابات Raspberry Pi 4 الخاصة بالمنشأة)*
  * `GET/PUT/PATCH /api/v1/iot/thresholds/` *(ضبط الحدود الحيوية — `FACTORY_OWNER` و`SAFETY_MEDICAL`)*
  * `GET /api/v1/iot/alerts/` & `POST /api/v1/iot/alerts/{id}/acknowledge/` & `POST /api/v1/iot/alerts/{id}/resolve/` *(يحسب `response_time_sec` تلقائياً)*
  * `GET /api/v1/iot/workers/{worker_id}/telemetry-history/` *(تاريخ القراءات لـ Worker Drawer و360° Profile)*
* أنشئ أمر `python manage.py seed_be2_data` داخل `apps/iot_safety/management/commands/seed_be2_data.py`.

---

### 🟡 Sprint 2: الطلبات والمهام (`requests_tasks`) + التواصل والبلاغات المجهولة (`comms`)

> **تذكير قبل البدء:** اسحب آخر تحديث من `dev` (`git pull origin dev`) لتتوفر موديلات `org_structure.Department` و`org_structure.WorkLine` من `BE-1`.

#### 1. تطبيق `apps/requests_tasks`
* **الموديلات (ترث من `TenantModel`):**
  * `EmployeeRequest`: `organization`, `worker (FK -> User)`, `request_type (LEAVE/MISSION/LOAN/SHIFT_SWAP/EARLY_EXIT)`, `start_date`, `end_date (null=True)`, `days_count (PositiveIntegerField, default=1)`, `amount (DecimalField, null=True, blank=True)`, `swap_with (FK -> User, null=True, blank=True)`, `reason (TextField)`, `status (PENDING/SUPERVISOR_APPROVED/APPROVED/REJECTED/CANCELLED)`, `supervisor_approved_by (FK -> User, null=True)`, `supervisor_approved_at (null=True)`, `final_approved_by (FK -> User, null=True)`, `approved_at (null=True)`, `rejection_reason (TextField, blank=True)`.
  * `Task`: `organization`, `title`, `description`, `assigned_to (FK -> User)`, `created_by (FK -> User)`, `deadline (DateTimeField)`, `priority (LOW/MEDIUM/HIGH/URGENT)`, `progress_pct (0–100)`, `status (TODO/IN_PROGRESS/DONE/CANCELLED)`.
* **سير عمل الاعتمادات وإطلاق الإشارة:**
  * `SUPERVISOR` يعمل موافقة مبدئية (`POST /api/v1/requests/{id}/supervisor-approve/`).
  * `HR_MANAGER` / `MANAGER` / `FACTORY_OWNER` يعمل الاعتماد النهائي (`POST /api/v1/requests/{id}/final-approve/`) ← يوثّق `final_approved_by` و`approved_at` ← يطلق **`employee_request_approved.send(...)`** (لكي ينشئ `BE-1` خصم السلفة أو ينفذ تبديل الشيفت تلقائياً) ← وينشئ `Notification` للعامل.
* **الـ Endpoints (تحت `requests/` و`tasks/`):**
  * `GET/POST /api/v1/requests/` *(فلاتر: `status`, `request_type`, `mine=true` لتبويبات Flutter: `Pending/Approved/Rejected`)*
  * `POST /api/v1/requests/{id}/supervisor-approve/` & `POST /api/v1/requests/{id}/final-approve/` & `POST /api/v1/requests/{id}/reject/`
  * `GET/POST/PATCH/DELETE /api/v1/tasks/` & `PATCH /api/v1/tasks/{id}/progress/`

#### 2. تطبيق `apps/comms`
* **الموديلات (ترث من `TenantModel`):**
  * `WorkerNote`: `organization`, `category (MALFUNCTION/FEEDBACK/COMPLAINT)`, `work_line (FK -> org_structure.WorkLine, null=True)`, `content (TextField)`, `image (ImageField, upload_to='notes/', null=True, blank=True)`, `is_anonymous (BooleanField, default=False)`, `author (FK -> User, null=True, on_delete=SET_NULL)`, `status (OPEN/IN_REVIEW/RESOLVED)`.
  * `Announcement`: `organization`, `title`, `content`, `target_department (FK -> org_structure.Department, null=True, blank=True)`, `is_emergency (BooleanField, default=False)`, `created_by (FK -> User)`.
  * `Notification`: `organization`, `user (FK -> User)`, `title`, `message`, `priority (LOW/NORMAL/HIGH/CRITICAL)`, `category`, `payload (JSONField, default=dict)`, `is_read (BooleanField, default=False)`, `read_at (null=True)`.

> [!IMPORTANT]
> **الضابط الأمني الإلزامي للبلاغات المجهولة (`is_anonymous = True`) — إلزامي اختباره بـ Unit Tests:**
> 1. عند `is_anonymous=True`: يُحجب حقل `author` و`author_id` و`author_name` **نهائياً** من أي Serializer أو API Response (يرجع `null` دائماً ولا يُمرَّر حتى لـ `FACTORY_OWNER`).
> 2. **فصل الصلاحيات حسب الفئة:**
>    * بلاغات `FEEDBACK` و`COMPLAINT`: يراها حصراً `FACTORY_OWNER` و`MANAGER` و`HR_MANAGER`.
>    * `SUPERVISOR` و`SENIOR`: يرون بلاغات الأعطال الفنية (`MALFUNCTION`) فقط (ضمن نطاق موقعهم/خطهم) وممنوع تماماً ظهور `FEEDBACK`/`COMPLAINT` لهم.
>    * `WORKER`: يرى ملاحظاته التي أرسلها بنفسه فقط.

* **الـ Endpoints (تحت `comms/`):**
  * `GET/POST/PATCH /api/v1/comms/notes/`
  * `GET/POST /api/v1/comms/announcements/`
  * `GET /api/v1/comms/notifications/` & `POST /api/v1/comms/notifications/{id}/read/` & `POST /api/v1/comms/notifications/read-all/`
* **استقبال إشارات `BE-1` (`apps/comms/signals.py`):**
  * استمع لإشارة `attendance_violation_detected` لإنشاء `Notification` تلقائي عند تسجيل `LATE` أو `ABSENT`.

---

### 🟠 Sprint 3: محرك البث اللحظي (Django Channels + MQTT + FCM + Watchdog)

1. **Django Channels + Daphne + Redis (`sotrah_backend/asgi.py` + `apps/iot_safety/routing.py` & `consumers.py`):**
   * بناء JWT Authentication Middleware للـ WebSockets (يتحقق من التوكن ومن أن `user.organization_id == org_id` لمنع تجسس أي شركة على قناة شركة أخرى!).
   * قناة الخريطة الحية: `ws/org/{org_id}/live-map/` — تبث تحديثات الموقع والحالة الدلالية (`GREEN` آمن / `YELLOW` تحذير / `RED` طوارئ SOS) وبيانات Worker Live Drawer.
   * قناة التنبيهات: `ws/org/{org_id}/alerts/` — تبث تنبيهات الـ SOS والـ Fall والحدود الحيوية فوراً (بزمن استجابة أقل من ثانيتين).
2. **وسيط MQTT وبث الطوارئ العكسي (`apps/iot_safety/mqtt_service.py` + Management Command `run_mqtt_worker`):**
   * استقبال رسائل MQTT من بوابة Raspberry Pi 4 ومن شرائح `SIM7000G` وتمريرها لنفس دالة المعالجة في `services.py` (تجنب تكرار الكود).
   * **Emergency Broadcast (`POST /api/v1/iot/emergency-broadcast/`):** متاح لـ `FACTORY_OWNER` (و`SAFETY_MEDICAL`) — ينشئ `Announcement(is_emergency=True)` + ينشر أمر طوارئ عبر MQTT على `sotrah/org/{org_id}/site/{site_id}/broadcast` لتفعيل الاهتزاز والصوت (`Vibration/Buzzer`) في السترات فوراً.
3. **إشعارات الموبايل (`apps/iot_safety/fcm_service.py`):**
   * تسجيل Device Token (`POST /api/v1/comms/devices/register-fcm/`) وإرسال إشعارات Push فورية لموبايل المشرفين وفريق السلامة عند أي `SOS` أو `Fall` (مع Mock Mode آمن عند غياب مفتاح Firebase في التطوير).
4. **مهام المراقبة الخلفية (`apps/iot_safety/tasks.py` — مسجلة في `celery_be2.py`):**
   * `monitor_gateways_and_batteries`: تعمل كل 2–5 دقائق لفحص `EdgeGateway.last_heartbeat_at` و`SmartVest.last_seen_at` و`battery_health_pct < 20%` لتوليد `SafetyAlert` وبثه على WebSocket.
5. **مؤشرات السلامة للوحة القيادة (`GET /api/v1/iot/overview/safety/`):**
   * عدد السترات النشطة/المتاحة/الصيانة/المنقطعة، حالة البوابات، عدد تنبيهات SOS المفتوحة، متوسط زمن الاستجابة، والطلبات والمهام المعلقة.

---

### 🔵 Sprint 4: سجل التدقيق الداخلي (`tenant_audit`) وإعدادات المديرين

#### تطبيق `apps/tenant_audit`
* **الموديل (`TenantAuditLog` يرث من `TenantModel`):**
  * `organization`, `actor (FK -> User, null=True)`, `action`, `module`, `target_type`, `target_id`, `target_label`, `metadata (JSONField)`, `ip_address`, `created_at`.
  * توفير Helper/Signal موحد `log_tenant_action(...)` لتسجيل العمليات الحساسة (تعديل الصلاحيات، تغيير `VitalThresholds`، بث الطوارئ، اعتماد/رفض الطلبات، معالجة SOS).
* **الـ Endpoints (تحت `tenant-admin/`):**
  * `GET /api/v1/tenant-admin/audit-logs/` *(فلاتر: `action`, `actor`, `module`, `date_from`, `date_to` — لـ `FACTORY_OWNER`)*
  * `GET/POST/PATCH /api/v1/tenant-admin/managers/` *(إدارة المديرين وتعديل أدوار الـ RBAC داخل المنشأة لـ `FACTORY_OWNER` فقط)*
* **Integration & Load Tests:**
  * اختبار مسار الـ SOS الكامل: `mock_vest_simulator.py` ← Ingestion ← توليد `SafetyAlert` ← وصول رسالة WebSocket ← `acknowledge` ← `resolve` + قياس زمن الاستجابة.
  * اختبار أمني صارم لعزل قنوات WebSocket بين الشركات، وإخفاء `author` في البلاغات المجهولة.

---

### 🟣 Sprint 5: النشر السحابي، الدوكر، والاختبار الميداني (مشترك مع BE-1)

* تجهيز `backend/Dockerfile` وتحديث `docker-compose.yml` للإنتاج الكامل:
  * `Django + Daphne (ASGI)` + `Celery Worker` + `Celery Beat` + `MQTT Worker` + `PostgreSQL/PostGIS` + `Redis` + `Mosquitto MQTT` + `Nginx` + `SSL` على `sotrah.com`.
* تحديث `.github/workflows/django-ci.yml` لدعم خدمة PostGIS عند الحاجة وضمان نجاح كل الاختبارات.
* التحقق الميداني مع فريق Embedded من: زمن وصول `SOS < 2s`، استعادة بيانات `SQLite Offline Buffer` من Raspberry Pi 4 بعد انقطاع الإنترنت، وبث الطوارئ العكسي للسترات.

---

## 🛠️ أوامر سريعة لتشغيل بيئتك واختبار كودك

```bash
# 1. تشغيل PostGIS + Redis + Mosquitto محلياً
docker compose up -d postgres redis mosquitto

# 2. تثبيت الاعتماديات وتطبيق الـ Migrations
cd backend
pip install -r requirements.txt
python manage.py migrate
python manage.py seed_demo_data
python manage.py seed_be2_data

# 3. تشغيل سيرفر ASGI (يدعم HTTP + WebSockets)
daphne -b 0.0.0.0 -p 8000 sotrah_backend.asgi:application

# 4. تشغيل Celery Worker & Beat (في نافذة منفصلة)
celery -A sotrah_backend worker -l info
celery -A sotrah_backend beat -l info

# 5. تشغيل محاكي السترات لاختبار الضغط والبث اللحظي
python scripts/mock_vest_simulator.py --vests 5 --interval 5

# 6. تشغيل الاختبارات الخاصة بك ثم كامل اختبارات المشروع قبل فتح PR
python manage.py test apps.iot_safety apps.requests_tasks apps.comms apps.tenant_audit
python manage.py check
python manage.py test
```

---

## ✅ قائمة التحقق قبل كل Pull Request (PR Checklist)
- [ ] لم أعدّل أي ملف خارج قائمتي الحصرية (`asgi.py`, `celery.py`, `apps_be2.py`, `urls_be2.py`, `celery_be2.py`, `requirements-be2.txt`, `docker-compose.yml` وتطبيقاتي الأربعة).
- [ ] لم أعدّل `apps/owner_fleet/models.py` مباشرة، واختبارات `owner_fleet` و`owner_tenants` ما زالت تنجح 100%.
- [ ] تحققت من حجب `author` نهائياً عند `is_anonymous=True` وعزل `FEEDBACK/COMPLAINT` عن `SUPERVISOR/SENIOR`.
- [ ] تحققت من عزل قنوات WebSocket حسب `organization_id` (JWT Auth).
- [ ] عملت `git pull --rebase origin dev` وتأكدت من نجاح `python manage.py check` و`python manage.py test`.
