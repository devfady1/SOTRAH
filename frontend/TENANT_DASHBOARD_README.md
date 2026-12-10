# 🏭 دليل الفرونت إند لبناء لوحة تحكم الشركات الموحدة — SOTRAH Unified Tenant Dashboard

> **الجمهور المستهدف:** مطورو الواجهة الأمامية (Frontend Developers)  
> **النطاق:** بناء **لوحة تحكم الشركات الموحدة (`tenant-dashboard/`)** كتطبيق **React + Vite مستقل** يعمل مع كل أدوار المنشأة (`FACTORY_OWNER`, `MANAGER`, `HR_MANAGER`, `SAFETY_MEDICAL`, `SUPERVISOR`, `SENIOR`) عبر **Sidebar ديناميكي وصلاحيات RBAC** بدلاً من بناء لوحات منفصلة متكررة.  
> **حالة الباك إند:** جاهز ومربوط بالكامل على فرع `dev` (10 تطبيقات جديدة + WebSockets + تصدير Excel/PDF).

---

## 1️⃣ هيكل المستودع وإعداد التطبيق الجديد (`tenant-dashboard/`)

```text
SOTRAH/
├── backend/                  # Django REST + Channels (ASGI) + Celery + PostGIS (جاهز)
├── frontend/                 # الموقع التعريفي (Landing Page + MedicalAuthPage)
├── owner-dashboard/          # لوحة مالك منصة sotrah.com (SUPER_ADMIN فقط - مكتملة)
└── tenant-dashboard/         # 👈 التطبيق الجديد الموحد للشركات والمصانع (هتبنيه هنا)
```

### خطوات إنشاء وتشغيل المشروع

من جذر المستودع (`SOTRAH/`):

```bash
# 1. إنشاء مشروع React + Vite جديد
npm create vite@latest tenant-dashboard -- --template react
cd tenant-dashboard

# 2. تثبيت الاعتماديات الأساسية (Routing, HTTP, Icons, Charts, Maps + Geofence Drawing)
npm install react-router-dom axios lucide-react recharts leaflet react-leaflet leaflet-draw
npm install -D tailwindcss @tailwindcss/vite

# 3. إنشاء ملف متغيرات البيئة (.env)
# VITE_API_BASE_URL=http://127.0.0.1:8000/api/v1
# VITE_WS_BASE_URL=ws://127.0.0.1:8000

# 4. تشغيل التطبيق
npm run dev
```

### تشغيل الباك إند محلياً مع البيانات التجريبية والـ WebSockets

> [!IMPORTANT]
> لتشغيل الخريطة الحية وتنبيهات الـ SOS بالـ WebSockets، شغّل الباك إند عبر **Daphne (ASGI)** (وليس `runserver` فقط عند اختبار الـ WS) مع تهيئة بيانات `BE-1` و`BE-2`:

```bash
cd backend
pip install -r requirements.txt
python manage.py migrate
python manage.py seed_demo_data
python manage.py seed_be1_data
python manage.py seed_be2_data

# تشغيل السيرفر (HTTP + WebSockets)
daphne -b 0.0.0.0 -p 8000 sotrah_backend.asgi:application

# (في نافذة منفصلة لاختبار الخريطة الحية وبث الـ SOS فوراً)
python scripts/mock_vest_simulator.py --vests 3 --interval 5
```

### حسابات الاختبار الجاهزة (بعد تشغيل أوامر الـ Seed)

| الدور الموحد | البريد الإلكتروني | كلمة المرور | الغرض من الاختبار |
| :--- | :--- | :--- | :--- |
| **`FACTORY_OWNER`** | `factory.owner@sotrah.com` | `Sotrah@2026!` | صلاحية كاملة لكل الـ 12 شاشة داخل المنشأة |
| **`SUPERVISOR`** | `supervisor.be1@sotrah.com` | `Sotrah@2026!` | الخريطة لفريقه، الأعطال الفنية فقط (بدون الشكاوى المجهولة)، الموافقة المبدئية |
| **`WORKER`** | `worker.be1@sotrah.com` | `Sotrah@2026!` | **يجب رفض دخوله للوحة الويب** وتوجيهه لتطبيق Flutter |
| **`SUPER_ADMIN`** | `superadmin@sotrah.com` | `SuperAdmin123!` | **يجب رفض دخوله هنا** وتوجيهه إلى `owner-dashboard/` |

*(يمكنك إنشاء حسابات لباقي الأدوار `MANAGER` و`HR_MANAGER` و`SAFETY_MEDICAL` و`SENIOR` مباشرة من شاشة "المديرون والصلاحيات" داخل اللوحة بحساب `factory.owner@sotrah.com`!)*

---

## 2️⃣ الهوية البصرية ونظام التصميم (Unified Industrial Dark Theme)

التزم بنفس الهوية البصرية الموجودة في [frontend/src/index.css](./src/index.css) و`owner-dashboard/src/index.css`:

* **الاتجاه واللغة:** `<html lang="ar" dir="rtl">` في `index.html`.
* **الخطوط (Google Fonts):**
  * النصوص العربية: `IBM Plex Sans Arabic`
  * الأرقام والإحداثيات والـ Serial / MAC / الوقت: `JetBrains Mono`
* **متغيرات الألوان الأساسية:**
  ```css
  :root {
    --bg-obsidian: #050608;
    --bg-elevated: #0b0c10;
    --bg-card: rgba(16, 18, 24, 0.78);
    --bg-card-solid: #101218;
    --border-subtle: rgba(255, 255, 255, 0.08);
    --border-highlight: rgba(255, 255, 255, 0.16);
    --text-primary: #ffffff;
    --text-secondary: #858a96;
    --text-muted: #565b66;
    --sotrah-orange: #ff5d1a;   /* اللون الرئيسي والأزرار */
    --sotrah-emerald: #10b981;  /* GREEN: آمن / حاضر / معتمد / متصل */
    --sotrah-cyan: #38bdf8;     /* البيانات والرسوم البيانية */
    --sotrah-amber: #f59e0b;    /* YELLOW: تحذير حيوي / تأخير / قيد الانتظار */
    --sotrah-red: #ef4444;      /* RED: طوارئ SOS / سقوط / غياب / مرفوض */
  }
  ```

---

## 3️⃣ مصفوفة الصلاحيات الموحدة والـ Sidebar الديناميكي (Unified RBAC)

### دالة تطبيع الأدوار (إلزامية في `src/utils/rbac.js`)
الباك إند يدعم الأدوار الموحدة الجديدة بالإضافة للتوافق العكسي مع الأدوار القديمة — طبّق نفس الدالة في الفرونت إند:

```js
export const ROLE_ALIASES = {
  COMPANY_ADMIN: 'FACTORY_OWNER',
  SAFETY_OFFICER: 'SAFETY_MEDICAL',
  MEDICAL_STAFF: 'SAFETY_MEDICAL',
  FIELD_SUPERVISOR: 'SUPERVISOR',
};

export const normalizeRole = (role) => ROLE_ALIASES[role] || role;

export const ALLOWED_WEB_ROLES = new Set([
  'FACTORY_OWNER',
  'MANAGER',
  'HR_MANAGER',
  'SAFETY_MEDICAL',
  'SUPERVISOR',
  'SENIOR',
]);
```

### حراسة الدخول (`ProtectedTenantRoute`)
1. لو `user.role === 'SUPER_ADMIN'` ← لا تحفظ الجلسة واعرض رسالة: *"هذه اللوحة مخصصة للشركات والمنشآت — يرجى الدخول عبر لوحة مالك المنصة (Owner Dashboard)"*.
2. لو `normalizeRole(user.role) === 'WORKER'` ← اعرض رسالة: *"حساب العامل الميداني مخصص لتطبيق الهاتف المحمول (Sotrah Flutter App)"*.
3. لو `!user.organization?.id` ← اعرض رسالة خطأ عدم ارتباط الحساب بمنشأة.

### جدول ظهور الشاشات الـ 12 حسب الدور (Dynamic Sidebar Matrix)

| # | الشاشة (Route) | `FACTORY_OWNER` | `MANAGER` | `HR_MANAGER` | `SAFETY_MEDICAL` | `SUPERVISOR` | `SENIOR` |
| :-: | :--- | :-: | :-: | :-: | :-: | :-: | :-: |
| 1 | **نظرة عامة** (`/`) | ✅ كامل | ✅ إداري/HR | ✅ HR | ✅ سلامة | ✅ فريقه | ✅ خطه |
| 2 | **الخريطة الحية والسلامة** (`/live-map`) | ✅ كامل | ✅ عرض | ❌ | ✅ كامل + SOS | ✅ فريقه + SOS | ✅ تنبيهات خطه |
| 3 | **السترات والبوابات** (`/fleet`) | ✅ ربط وإدارة | ✅ عرض | ❌ | ✅ ربط وإدارة | ✅ ربط لفريقه | ❌ |
| 4 | **الموظفون والملف 360°** (`/workforce`) | ✅ كامل + طبي | ✅ قراءة/إدارة | ✅ إداري | ✅ + تعديل طبي | ✅ فريقه (عرض) | ✅ خطه (عرض) |
| 5 | **الأقسام والمواقع والـ Geofence** (`/org-structure`) | ✅ CRUD كامل | ✅ CRUD كامل | ✅ عرض | ✅ عرض | ✅ موقعه (عرض) | ✅ خطه (عرض) |
| 6 | **بناء الشيفتات والنقل المؤقت** (`/schedules`) | ✅ كامل | ✅ كامل | ✅ كامل | ❌ | ✅ نقل بموقعه | ✅ عرض/اقتراح |
| 7 | **الحضور وساعات العمل** (`/attendance`) | ✅ كامل | ✅ كامل | ✅ كامل | ❌ | ✅ فريقه | ✅ خطه |
| 8 | **الطلبات والمهام** (`/requests-tasks`) | ✅ اعتماد نهائي | ✅ اعتماد + مهام | ✅ اعتماد نهائي | ❌ | ✅ مبدئي + مهام | ✅ مهامه فقط |
| 9 | **الرواتب والإغلاق الشهري** (`/payroll`) | ✅ كامل + إغلاق | ✅ عرض/تسويات | ✅ كامل + إغلاق | ❌ | ✅ توصية جزاء | ❌ |
| 10 | **البلاغات والتعميمات والطوارئ** (`/comms`) | ✅ الكل + بث طوارئ | ✅ الكل + تعميم | ✅ الكل + تعميم | ✅ أعطال + طوارئ | ⚠️ أعطال فقط | ⚠️ أعطال فقط |
| 11 | **التقارير والتصدير** (`/reports`) | ✅ كل التقارير | ✅ الكل | ✅ حضور/رواتب/طلبات | ✅ سلامة وسترات | ✅ حضور وسلامة | ❌ |
| 12 | **المديرون والتدقيق والحدود** (`/settings`) | ✅ الكل (3 تبويبات) | ❌ | ❌ | ✅ حدود حيوية فقط | ❌ | ❌ |

> [!CAUTION]
> **ضابط أمني إلزامي في الواجهة:**  
> * لا تُظهر تبويب **"صندوق البلاغات والشكاوى المجهولة"** (`FEEDBACK` / `COMPLAINT`) أبداً لـ `SUPERVISOR` أو `SENIOR` (الباك إند أيضاً يحجبها عنهم ويعيد `MALFUNCTION` فقط).  
> * عند عرض بلاغ `is_anonymous === true`، اعرض شارة **"مجهول الهوية 🔒"** ولا تعرض أي خانة لاسم المرسل (`author` يعود دائماً `null`).

---

## 4️⃣ هيكل المجلدات المقترح داخل `tenant-dashboard/src/`

```text
tenant-dashboard/src/
├── api/
│   ├── client.js                # Axios + Bearer Token + Auto Refresh + extractList helper
│   ├── wsClient.js              # WebSocket Manager (LiveMap + Alerts + Auto-Reconnect + SOS Audio)
│   ├── authApi.js               # /auth/login/, /auth/me/, /auth/roles/
│   ├── orgApi.js                # /org/departments/, /org/sites/, /org/work-lines/
│   ├── workforceApi.js          # /workforce/employees/, medical-record, profile-360
│   ├── shiftsApi.js             # /shifts/templates/, /shifts/schedules/, bulk, /shifts/transfers/
│   ├── attendanceApi.js         # /attendance/logs/
│   ├── payrollApi.js            # /payroll/adjustments/, monthly, generate, closing-preview, close
│   ├── iotSafetyApi.js          # /iot/vests/, gateways, thresholds, alerts, broadcast, overview
│   ├── requestsTasksApi.js      # /requests/ + actions, /tasks/ + progress
│   ├── commsApi.js              # /comms/notes/, announcements, notifications
│   ├── reportsApi.js            # /reports/overview/hr/ + 5 exportable reports (JSON/XLSX/PDF)
│   └── tenantAdminApi.js        # /tenant-admin/managers/, /tenant-admin/audit-logs/
├── context/
│   ├── AuthContext.jsx          # user, normalizedRole, orgId, login, logout
│   └── RealtimeAlertsContext.jsx # WebSocket global listener لرن جرس الـ SOS في أي صفحة!
├── utils/
│   ├── rbac.js                  # normalizeRole, canAccess(role, feature)
│   └── downloadBlob.js          # حفظ ملفات .xlsx و .pdf من استجابة Axios blob
├── components/
│   ├── layout/
│   │   ├── TenantLayout.jsx     # Dynamic RBAC Sidebar + Topbar + Notification Bell + SOS Banner
│   │   └── ProtectedTenantRoute.jsx
│   ├── common/
│   │   ├── ErrorBoundary.jsx
│   │   ├── KpiCard.jsx
│   │   ├── StatusBadge.jsx
│   │   ├── Pagination.jsx
│   │   ├── Modal.jsx
│   │   └── Toast.jsx
│   └── maps/
│       ├── GeofenceDrawMap.jsx  # Leaflet + Leaflet Draw لرسم وتعديل GeoJSON Polygon
│       └── WorkerLiveDrawer.jsx # لوحة جانبية حية للنبض/التنفس/الحرارة/السقوط ومعالجة SOS
├── pages/
│   ├── LoginPage.jsx
│   ├── OverviewPage.jsx
│   ├── LiveSafetyMapPage.jsx
│   ├── VestsGatewaysPage.jsx
│   ├── WorkforcePage.jsx
│   ├── Employee360Page.jsx
│   ├── OrgStructurePage.jsx
│   ├── ScheduleBuilderPage.jsx
│   ├── AttendancePage.jsx
│   ├── RequestsTasksPage.jsx
│   ├── PayrollClosingPage.jsx
│   ├── CommsCenterPage.jsx
│   ├── ReportsExportsPage.jsx
│   └── SettingsAuditPage.jsx
├── App.jsx
└── main.jsx
```

---

## 5️⃣ المصادقة، معالجة القوائم، واتصال WebSockets اللحظي

### أ. استخراج القوائم بأمان (منع تكرار bug الشاشة السوداء)
استخدم دالة موحدة في `src/api/client.js` للتعامل مع الـ Pagination أو القوائم المباشرة من DRF:
```js
export const extractList = (data) => {
  if (Array.isArray(data)) return { items: data, count: data.length };
  if (data && Array.isArray(data.results)) return { items: data.results, count: data.count ?? data.results.length };
  return { items: [], count: 0 };
};
```

### ب. الاتصال اللحظي بالـ WebSockets (`wsClient.js`)
تُفتح القناتان تلقائياً بعد تسجيل الدخول باستخدام `org_id = user.organization.id` و`access_token`:

1. **قناة الخريطة الحية:**
   ```text
   ws://127.0.0.1:8000/ws/org/{org_id}/live-map/?token={access_token}
   ```
   **شكل الرسالة الواردة (`live_map_update`):**
   ```json
   {
     "event": "live_map_update",
     "data": {
       "vest_id": "uuid",
       "serial_number": "SOTRAH-VST-001",
       "worker_id": "uuid",
       "worker_name": "محمود سعيد",
       "location": { "type": "Point", "coordinates": [31.185, 27.185] },
       "heart_rate": 84,
       "respiration_rate": 16,
       "temp": "36.8",
       "battery": 88,
       "activity_state": "ACTIVE",
       "semantic_status": "GREEN",
       "timestamp": "2026-12-09T21:30:00+02:00"
     }
   }
   ```
   > **انتبه لترتيب الإحداثيات في GeoJSON:** `coordinates` تكون `[lng, lat]` بينما Leaflet يحتاج `[lat, lng]`! اعكسها دائماً عند الرسم: `[coords[1], coords[0]]`.

2. **قناة تنبيهات الطوارئ (`SOS` / `FALL` / تجاوز الحدود):**
   ```text
   ws://127.0.0.1:8000/ws/org/{org_id}/alerts/?token={access_token}
   ```
   **شكل الرسالة الواردة (`safety_alert`):**
   ```json
   {
     "event": "safety_alert",
     "data": {
       "id": "uuid",
       "alert_type": "MANUAL_SOS",
       "severity": "CRITICAL",
       "status": "OPEN",
       "vest_serial": "SOTRAH-VST-001",
       "worker_id": "uuid",
       "worker_name": "محمود سعيد",
       "location": { "type": "Point", "coordinates": [31.185, 27.185] },
       "created_at": "2026-12-09T21:31:00+02:00"
     }
   }
   ```
   * عند وصول حدث `severity === 'CRITICAL'` في `RealtimeAlertsContext`: أطلق **صوت إنذار (Web Audio Siren)** + أظهر **شريط طوارئ أحمر وامض (Global SOS Banner)** في أعلى كل الصفحات مع زر انتقال مباشر للخريطة الحية ومعالجة البلاغ!

---

## 6️⃣ المواصفات التفصيلية للشاشات الـ 12 وربطها بالـ APIs الفعلية

### شاشة 1: نظرة عامة (`OverviewPage` — `/`)
* **الـ APIs:**
  * `GET /api/v1/reports/overview/hr/` *(يعود `kpis`: `total_employees`, `active_employees`, `sites_count`, `scheduled_today`, `present_today`, `late_today`, `absent_today`, `coverage_pct`, `active_hours_today`, `rest_hours_today`, `is_payroll_closed`)* — لـ `FACTORY_OWNER`, `MANAGER`, `HR_MANAGER`.
  * `GET /api/v1/iot/overview/safety/` *(يعود `overview`: `vests`, `gateways`, `alerts`, `pending_requests_count`, `pending_tasks_count`)* — لـ `SUPERVISOR` وما فوق.
  * `GET /api/v1/iot/alerts/?status=OPEN` — لعرض آخر التنبيهات المفتوحة.
* **المكونات:** 6 بطاقات KPIs + رسم بياني `Recharts` (ساعات العمل الفعلية مقابل الراحة / نسب الحضور) + قائمة آخر الأحداث الحرجة.

---

### شاشة 2: الخريطة الحية والسلامة المهنية (`LiveSafetyMapPage` — `/live-map`)
* **الـ APIs + WS:**
  * `GET /api/v1/org/sites/` — لرسم مضلعات حدود الـ Geofence (`geofence_polygon`) على خريطة Leaflet.
  * `GET /api/v1/iot/vests/` — الحالة الابتدائية للسترات والعمال المرتبطين.
  * `GET /api/v1/iot/alerts/?status=OPEN` — التنبيهات المفتوحة.
  * `WS /ws/org/{org_id}/live-map/` و `WS /ws/org/{org_id}/alerts/` — تحديث لحظي لمواقع العمال وألوان الدبابيس (`GREEN` أخضر / `YELLOW` أصفر / `RED` أحمر نابض).
* **Worker Live Drawer (عند الضغط على أي عامل على الخريطة):**
  * يعرض النبض (`heart_rate`)، التنفس (`respiration_rate`)، الحرارة (`temp`)، البطارية (`battery`)، الوضعية الحركية (`activity_state`)، خط العمل، والنقل المؤقت النشط.
  * يجلب سجل القراءات التاريخي من `GET /api/v1/iot/workers/{worker_id}/telemetry-history/` لرسم مخطط مصغّر للنبض والحرارة.
  * أزرار معالجة التنبيه:
    * استلام البلاغ: `POST /api/v1/iot/alerts/{alert_id}/acknowledge/`
    * إغلاق البلاغ: `POST /api/v1/iot/alerts/{alert_id}/resolve/` مع `{ "resolution_notes": "...", "is_false_alarm": false }`.

---

### شاشة 3: إدارة السترات والبوابات (`VestsGatewaysPage` — `/fleet`)
* **تبويب 1 — السترات الذكية (`GET /api/v1/iot/vests/?status=`):**
  * جدول يعرض: `serial_number`, `mac_address`, `firmware_version`, `status`, `battery_health_pct`, `last_seen_at`, و`assigned_worker`.
  * زر **"ربط بعامل"** (Modal): يختار العامل من `GET /api/v1/workforce/employees/` ويرسل `POST /api/v1/iot/vests/{vest_id}/assign-worker/` مع `{ "worker_id": "uuid" }`.
  * زر **"ربط سريع بـ Serial / QR"**: يرسل `POST /api/v1/iot/vests/bind-qr/` مع `{ "serial_number": "...", "worker_id": "uuid" }`.
* **تبويب 2 — البوابات المحلية (`GET /api/v1/iot/gateways/`):**
  * عرض حالة بوابات Raspberry Pi 4 (`ONLINE` / `OFFLINE` / `MAINTENANCE`) مع `last_heartbeat_at` و`ip_address`.

---

### شاشة 4: القوى العاملة وملف العامل 360° (`WorkforcePage` — `/workforce` و `Employee360Page` — `/workforce/:id`)
* **جدول الموظفين (`GET /api/v1/workforce/employees/?search=&department=&site=&status=&role=`):**
  * زر "إضافة ملف موظف" (`POST /api/v1/workforce/employees/`) وتعديل (`PATCH /api/v1/workforce/employees/{id}/`).
* **صفحة الملف الموحد 360° (`GET /api/v1/workforce/employees/{id}/profile-360/`):**
  * تعرض استجابة `profile_360` في **Tabs** منظمة:
    1. **البيانات الوظيفية والإدارية** (`profile`)
    2. **الملف الطبي** (`medical_record`) — مع نموذج تعديل عبر `PATCH /api/v1/workforce/employees/{id}/medical-record/` *(متاح فقط لـ `SAFETY_MEDICAL` و`FACTORY_OWNER`)*
    3. **الشيفت والنقل المؤقت** (`today_schedule`, `active_transfer`)
    4. **السترة والمؤشرات الحيوية والـ SOS** (`iot_safety.assigned_vest`, `latest_telemetry`, `recent_alerts`)
    5. **ملخص الحضور الشهري** (`attendance_summary`)
    6. **الراتب والخصومات** (`payroll_summary`)
    7. **آخر الطلبات** (`recent_requests`)

---

### شاشة 5: الأقسام والمواقع ورسم الـ Geofence (`OrgStructurePage` — `/org-structure`)
* **تبويب 1 — الأقسام (`CRUD /api/v1/org/departments/`):** `name`, `code`, `head_manager`, `is_active`.
* **تبويب 2 — المواقع الجغرافية (`CRUD /api/v1/org/sites/`):**
  * مكوّن `GeofenceDrawMap` باستخدام **Leaflet + Leaflet Draw**: يتيح رسم مضلع على الخريطة وتحويله تلقائياً إلى GeoJSON Polygon وإرساله في `geofence_polygon`:
    ```json
    {
      "name": "موقع أسيوط الرئيسي",
      "site_type": "OIL_FIELD",
      "grace_period_minutes": 15,
      "require_vest_for_clock_in": true,
      "address": "المنطقة الصناعية",
      "geofence_polygon": {
        "type": "Polygon",
        "coordinates": [[[31.17, 27.17], [31.20, 27.17], [31.20, 27.20], [31.17, 27.20], [31.17, 27.17]]]
      }
    }
    ```
* **تبويب 3 — خطوط العمل (`CRUD /api/v1/org/work-lines/?site=`):** `site`, `name`, `supervisor`, `senior`, `zone_polygon` (اختياري).

---

### شاشة 6: بناء الشيفتات والنقل المؤقت (`ScheduleBuilderPage` — `/schedules`)
* **تبويب 1 — قوالب الشيفتات (`CRUD /api/v1/shifts/templates/`):** `name`, `shift_type` (`MORNING`/`EVENING`/`NIGHT`), `start_time`, `end_time`, `max_hours`, `overtime_rate`.
* **تبويب 2 — جدول الشيفتات (Schedule Builder):**
  * زر تبديل العرض بين **Employee View** و**Shift View** باستخدام:
    * `GET /api/v1/shifts/schedules/?view=employee&date_from=&date_to=&site=`
    * `GET /api/v1/shifts/schedules/?view=shift&date_from=&date_to=&site=`
  * حفظ الجدول دفعة واحدة عبر `POST /api/v1/shifts/schedules/bulk/`:
    ```json
    {
      "schedules": [
        { "worker": "uuid", "site": "uuid", "work_line": "uuid", "shift_template": "uuid", "date": "2026-12-10", "is_rest_day": false },
        { "worker": "uuid", "site": "uuid", "date": "2026-12-11", "is_rest_day": true }
      ]
    }
    ```
* **تبويب 3 — قرارات النقل المؤقت (`CRUD /api/v1/shifts/transfers/`):** `worker`, `from_line`, `to_line`, `start_dt`, `end_dt`, `reason`. *(يُظهر شارة "نشط الآن" إذا كان الوقت الحالي بين `start_dt` و`end_dt`)*.

---

### شاشة 7: الحضور وساعات العمل (`AttendancePage` — `/attendance`)
* **الـ API:** `GET /api/v1/attendance/logs/?date_from=&date_to=&site=&department=&worker=&status=`
* **العرض:**
  * شريط فلاتر بالتاريخ والموقع والقسم والحالة (`ON_TIME`, `LATE`, `ABSENT`, `EARLY_OUT`, `NO_CLOCK_OUT`).
  * أعمدة الجدول: العامل، الموقع، وقت الدخول/الخروج، **ساعات العمل الفعلية (`active_hours`) مقابل الراحة (`rest_hours`)**، التأخير بالدقائق (`late_minutes`)، الأوفرتايم (`overtime_minutes`)، وشارة تحقق السترة (`vest_verified`).

---

### شاشة 8: الطلبات والمهام (`RequestsTasksPage` — `/requests-tasks`)
* **تبويب 1 — طلبات الموظفين (`GET /api/v1/requests/?status=&request_type=`):**
  * أنواع الطلبات: `LEAVE`, `MISSION`, `LOAN`, `SHIFT_SWAP`, `EARLY_EXIT`.
  * عرض سلسلة الاعتماد (من وافق مبدئياً ومتى `supervisor_approved_by` + من اعتمد نهائياً ومتى `final_approved_by`).
  * أزرار الإجراءات حسب الدور والحالة:
    * `POST /api/v1/requests/{id}/supervisor-approve/` *(لـ `SUPERVISOR` وما فوق عندما تكون الحالة `PENDING`)*
    * `POST /api/v1/requests/{id}/final-approve/` *(لـ `HR_MANAGER` / `MANAGER` / `FACTORY_OWNER`)*
    * `POST /api/v1/requests/{id}/reject/` مع `{ "rejection_reason": "..." }`
* **تبويب 2 — المهام (`CRUD /api/v1/tasks/?status=&priority=&mine=`):**
  * شريط تقدم تفاعلي لكل مهمة يستدعي `PATCH /api/v1/tasks/{id}/progress/` مع `{ "progress_pct": 75 }`.

---

### شاشة 9: الرواتب والإغلاق الشهري (`PayrollClosingPage` — `/payroll`)
* **تبويب 1 — التسويات والخصومات والجزاءات (`CRUD /api/v1/payroll/adjustments/?month=&year=&adjustment_type=&is_approved=`):**
  * الأنواع: `LATE`, `ABSENCE`, `LOAN`, `PENALTY`, `BONUS`, `OVERTIME`.
  * ملاحظة RBAC: عند إضافة `SUPERVISOR` توصية جزاء/حافز، تُحفظ تلقائياً كـ `is_approved: false` حتى يعتمدها `HR_MANAGER` أو `FACTORY_OWNER` عبر `PATCH`.
* **تبويب 2 — مسير الرواتب وشاشة الإغلاق الشهري (Closing Screen):**
  * اختيار الشهر والسنة + عرض المعادلة بوضوح:  
    `Net Salary = Base Salary + Overtime + Incentives - (Lateness + Absence + Loans + Penalties)`
  * زر **"تصفية المعلقات (Closing Preview)"**: `GET /api/v1/payroll/closing-preview/?month=&year=` — يعرض التسويات غير المعتمدة والطلبات المعلقة قبل القفل.
  * زر **"احتساب الرواتب"**: `POST /api/v1/payroll/monthly/generate/` مع `{ "month": 12, "year": 2026 }`.
  * عرض الجدول: `GET /api/v1/payroll/monthly/?month=&year=`.
  * زر **"اعتماد وإغلاق الشهر نهائياً"** *(لـ `HR_MANAGER` و`FACTORY_OWNER` فقط)*: `POST /api/v1/payroll/monthly/close/` مع نافذة تأكيد — بعد الإغلاق تُعطَّل أزرار التعديل على حركات هذا الشهر.

---

### شاشة 10: البلاغات، التعميمات، وبث الطوارئ (`CommsCenterPage` — `/comms`)
* **تبويب 1 — صندوق الأعطال الفنية (`GET /api/v1/comms/notes/?category=MALFUNCTION`):**
  * عرض الصورة المرفقة (`image`) وخط العمل (`work_line_name`) مع زر تحديث الحالة (`PATCH /api/v1/comms/notes/{id}/` بـ `{ "status": "IN_REVIEW" | "RESOLVED" }` فقط!).
* **تبويب 2 — صندوق البلاغات والشكاوى المجهولة (`GET /api/v1/comms/notes/?category=COMPLAINT` أو `FEEDBACK`):**
  * **يظهر فقط لـ `FACTORY_OWNER`, `MANAGER`, `HR_MANAGER`**.
  * عند `is_anonymous === true` يعرض شارة "مجهول الهوية 🔒" بدون اسم.
* **تبويب 3 — التعميمات (`GET/POST /api/v1/comms/announcements/`):**
  * إنشاء تعميم عام أو مخصص لقسم محدد (`target_department`).
* **تبويب 4 — بث الطوارئ العكسي للسترات (`POST /api/v1/iot/emergency-broadcast/`):**
  * متاح لـ **`FACTORY_OWNER` و`SAFETY_MEDICAL` فقط** مع نافذة تأكيد مزدوجة لتفادي الضغط بالخطأ.
  * Payload: `{ "site_id": "uuid أو null لكل المواقع", "title": "إخلاء فوري", "message": "...", "buzzer_pattern": "SOS_CONTINUOUS" }` — يفعّل صوت واهتزاز السترات في الموقع فوراً عبر MQTT!
* **جرس الإشعارات في الشريط العلوي (Topbar Notification Bell):**
  * `GET /api/v1/comms/notifications/?unread_only=true`
  * `POST /api/v1/comms/notifications/{id}/read/` و `POST /api/v1/comms/notifications/read-all/`.

---

### شاشة 11: التقارير والتصدير (`ReportsExportsPage` — `/reports`)
* **الـ 5 تقارير المتاحة (كل تقرير يدعم `?format=json` للعرض + `?format=xlsx` و`?format=pdf` للتحميل):**
  1. تقرير الحضور: `GET /api/v1/reports/attendance/?format=json|xlsx|pdf&date_from=&date_to=&site=`
  2. تقرير الرواتب: `GET /api/v1/reports/payroll/?format=json|xlsx|pdf&month=&year=`
  3. تقرير حوادث السلامة والـ SOS: `GET /api/v1/reports/safety/?format=json|xlsx|pdf&date_from=&date_to=`
  4. تقرير الطلبات والمهام: `GET /api/v1/reports/requests-tasks/?format=json|xlsx|pdf`
  5. تقرير جاهزية السترات والبوابات: `GET /api/v1/reports/vest-readiness/?format=json|xlsx|pdf`
* **طريقة التحميل بـ Axios:**
  ```js
  const res = await apiClient.get('/reports/attendance/', {
    params: { format: 'xlsx', date_from, date_to },
    responseType: 'blob',
  });
  // حوّل res.data إلى URL.createObjectURL وحمّل الملف مباشرة
  ```

---

### شاشة 12: المديرون، سجل التدقيق، والحدود الحيوية (`SettingsAuditPage` — `/settings`)
* **تبويب 1 — إدارة المديرين والـ RBAC (`FACTORY_OWNER` فقط):**
  * `GET /api/v1/tenant-admin/managers/`
  * `POST /api/v1/tenant-admin/managers/` *(إضافة مستخدم جديد بدور من الأدوار السبعة — حقل `password` إلزامي 8 أحرف فأكثر، ولا يمكن اختيار `SUPER_ADMIN`)*
  * `PATCH /api/v1/tenant-admin/managers/{id}/` *(تغيير الدور أو التفعيل/التعطيل — يمنع النظام المالك من تعطيل نفسه أو تغيير دوره)*
* **تبويب 2 — سجل التدقيق الداخلي (`FACTORY_OWNER` فقط):**
  * `GET /api/v1/tenant-admin/audit-logs/?action=&actor=&module=&date_from=&date_to=`
* **تبويب 3 — ضبط الحدود المرجعية للمؤشرات الحيوية (`FACTORY_OWNER` و`SAFETY_MEDICAL`):**
  * `GET /api/v1/iot/thresholds/` و `PATCH /api/v1/iot/thresholds/`
  * الحقول: `hr_min`, `hr_max`, `rr_min`, `rr_max`, `temp_max`, `battery_low_pct`, `gateway_offline_minutes`.

---

## 7️⃣ تقسيم العمل لـ 3 مطوري فرونت إند بالتوازي (3-Way Split بدون تعارض)

تم تقسيم الشاشات الـ 12 والملفات في `tenant-dashboard/` على **3 أقسام مستقلة تماماً**، لكل قسم ملف دليل مستقل به تفاصيل الـ APIs والصلاحيات والملفات المملوكة له:

1. **القسم الأول (`FE-1` — التأسيس + نظرة عامة + الهيكلة والـ Geofence + القوى العاملة 360°) ✅ مُنفّذ الآن في `tenant-dashboard/`:**
   * **الملف:** [TENANT_DASHBOARD_FE1_README.md](./TENANT_DASHBOARD_FE1_README.md) — **الفرع:** `fe1/tenant-core-workforce`
   * **يشمل التأسيس المشترك:** `index.css`, `client.js` (`extractList`), `authApi.js`, `rbac.js`, `AuthContext.jsx`, `TenantLayout.jsx`, `ProtectedTenantRoute.jsx`, `common/*`, `LoginPage.jsx`.
   * **الشاشات:** `OverviewPage` (`/`), `OrgStructurePage` (`/org-structure` + `GeofenceDrawMap`), `WorkforcePage` (`/workforce`), `Employee360Page` (`/workforce/:id`).
   * **ملفات الـ API:** `authApi.js`, `orgApi.js`, `workforceApi.js`.

2. **القسم الثاني (`FE-2` — الشيفتات، الحضور، الرواتب والإغلاق الشهري، والتقارير):**
   * **الملف:** [TENANT_DASHBOARD_FE2_README.md](./TENANT_DASHBOARD_FE2_README.md) — **الفرع:** `fe2/tenant-hr-payroll`
   * **الشاشات:** `ScheduleBuilderPage` (`/schedules`), `AttendancePage` (`/attendance`), `PayrollClosingPage` (`/payroll`), `ReportsExportsPage` (`/reports`).
   * **ملفات الـ API:** `shiftsApi.js`, `attendanceApi.js`, `payrollApi.js`, `reportsApi.js`, `utils/downloadBlob.js`.

3. **القسم الثالث (`FE-3` — السلامة اللحظية WebSockets، السترات، الطلبات/المهام، البلاغات، والإعدادات):**
   * **الملف:** [TENANT_DASHBOARD_FE3_README.md](./TENANT_DASHBOARD_FE3_README.md) — **الفرع:** `fe3/tenant-realtime-ops`
   * **الشاشات:** `LiveSafetyMapPage` (`/live-map` + `WorkerLiveDrawer`), `VestsGatewaysPage` (`/fleet`), `RequestsTasksPage` (`/requests-tasks`), `CommsCenterPage` (`/comms` + Notification Bell), `SettingsAuditPage` (`/settings`).
   * **ملفات الـ API واللحظي:** `wsClient.js`, `RealtimeAlertsContext.jsx`, `iotSafetyApi.js`, `requestsTasksApi.js`, `commsApi.js`, `tenantAdminApi.js`.

---

## 8️⃣ قائمة التحقق النهائية قبل التسليم (Acceptance Checklist)
- [ ] عزل الدخول: `SUPER_ADMIN` و`WORKER` ممنوعان من دخول `tenant-dashboard/` برسالة عربية واضحة.
- [ ] `Dynamic Sidebar`: العناصر والأزرار تتغير تلقائياً عند تسجيل الدخول بكل دور من الأدوار الستة.
- [ ] `Leaflet Draw`: رسم مضلع Geofence وحفظه واسترجاعه يعمل بدون عكس إحداثيات `[lng, lat]` ↔ `[lat, lng]`.
- [ ] `WebSockets`: تشغيل `mock_vest_simulator.py` يحرّك دبابيس العمال على الخريطة الحية فوراً، وإطلاق `SOS` يرن صوت الإنذار ويظهر الـ Banner الأحمر في أقل من ثانيتين.
- [ ] `Anonymous Privacy`: البلاغات المجهولة لا تعرض اسم المرسل أبداً، وتبويب الشكاوى لا يظهر لـ `SUPERVISOR` أو `SENIOR`.
- [ ] `Closing Screen`: قفل الشهر يعطّل تعديل تسويات ذلك الشهر ويعرض حالة "مغلق".
- [ ] `Reports`: تحميل ملفات `.xlsx` و`.pdf` يعمل فعلياً عبر المتصفح مع التوكن.
- [ ] وجود `ErrorBoundary` وعدم حدوث أي شاشة بيضاء أو سوداء عند فراغ الجداول أو انقطاع الاتصال.
