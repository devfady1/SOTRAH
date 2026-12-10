# 🏗️ القسم الأول (FE-1): البنية التأسيسية، نظرة عامة، الهيكلة الجغرافية، والقوى العاملة 360°

> **الفرع المقترح في Git:** `fe1/tenant-core-workforce`  
> **الحالة:** ✅ تم تنفيذه وتشغيله داخل `tenant-dashboard/` كقاعدة انطلاق جاهزة للفريق بالكامل على المنفذ `http://127.0.0.1:5175`

---

## 🎯 نطاق عمل القسم الأول (`FE-1`)

يتولى هذا القسم تأسيس تطبيق **لوحة تحكم الشركات الموحدة (`tenant-dashboard/`)** بجميع مكوناته المشتركة ثم تنفيذ أول 4 شاشات مترابطة بالكامل مع الباك إند:

1. **البنية التأسيسية المشتركة (Shared App Shell):**
   * تهيئة `tenant-dashboard/` (React + Vite) بنفس هوية التصميم الصناعية الداكنة (`--bg-obsidian: #050608`, `--sotrah-orange: #ff5d1a`, `IBM Plex Sans Arabic`, `JetBrains Mono`, `dir="rtl"`).
   * المصادقة وتجديد التوكن تلقائياً (`src/api/client.js`, `src/api/authApi.js`, `src/context/AuthContext.jsx`).
   * حراسة الدخول وصلاحيات RBAC للأدوار الستة (`src/utils/rbac.js`, `src/components/layout/ProtectedTenantRoute.jsx`) مع منع `SUPER_ADMIN` و`WORKER` برسالة عربية واضحة.
   * الهيكل الرئيسي (`TenantLayout.jsx`) بالـ Sidebar الديناميكي + الشريط العلوي + نقاط تثبيت جاهزة لـ `FE-3` (شريط SOS الوامض وجرس الإشعارات).
   * المكونات المشتركة: `ErrorBoundary`, `KpiCard`, `StatusBadge`, `Pagination`, `Modal`, `Toast`, و`extractList()`.
   * صفحة تسجيل الدخول (`LoginPage.jsx`) مع أزرار اختبار سريعة للأدوار التجريبية.

2. **الشاشات الأربع الخاصة بـ `FE-1`:**
   * **شاشة 1 — نظرة عامة (`OverviewPage` — `/`)**
   * **شاشة 5 — الأقسام والمواقع ورسم الـ Geofence (`OrgStructurePage` — `/org-structure` + `GeofenceDrawMap`)**
   * **شاشة 4أ — القوى العاملة (`WorkforcePage` — `/workforce`)**
   * **شاشة 4ب — الملف الموحد للعامل 360° (`Employee360Page` — `/workforce/:id`)**

---

## 📂 الملفات المملوكة لهذا القسم داخل `tenant-dashboard/src/`

```text
tenant-dashboard/src/
├── api/
│   ├── client.js                # Axios + JWT Refresh + extractList + Blob helper
│   ├── authApi.js               # /auth/login/, /auth/me/, /auth/roles/, /auth/industries/
│   ├── orgApi.js                # /org/departments/, /org/sites/, /org/work-lines/
│   └── workforceApi.js          # /workforce/employees/, medical-record, profile-360
├── context/
│   └── AuthContext.jsx          # user, normalizedRole, orgId, login, logout
├── utils/
│   └── rbac.js                  # normalizeRole, ROLE_ALIASES, SIDEBAR_ITEMS, canAccess
├── components/
│   ├── layout/
│   │   ├── TenantLayout.jsx
│   │   └── ProtectedTenantRoute.jsx
│   ├── common/
│   │   ├── ErrorBoundary.jsx
│   │   ├── KpiCard.jsx
│   │   ├── StatusBadge.jsx
│   │   ├── Pagination.jsx
│   │   ├── Modal.jsx
│   │   └── Toast.jsx
│   └── maps/
│       └── GeofenceDrawMap.jsx  # Leaflet + Leaflet Draw لرسم Polygon وتحويله إلى GeoJSON [lng, lat]
└── pages/
    ├── LoginPage.jsx
    ├── OverviewPage.jsx
    ├── OrgStructurePage.jsx
    ├── WorkforcePage.jsx
    └── Employee360Page.jsx
```

---

## 🔌 عقود الـ APIs وربط كل شاشة

### 0) التوثيق وحراسة الدور (`LoginPage` & `AuthContext`)
* `POST /api/v1/auth/login/` ← `{ email, password }`
* `GET /api/v1/auth/me/` ← `{ success, user: { id, email, full_name, role, organization: { id, name, ... } } }`
* `POST /api/v1/auth/refresh/` ← `{ refresh }`
* `GET /api/v1/auth/roles/` ← قائمة الأدوار

**قواعد التحقق:**
* `SUPER_ADMIN` ← يُرفض ويُوجَّه لـ Owner Dashboard.
* `WORKER` ← يُرفض ويُوجَّه لتطبيق Flutter.
* `!user.organization?.id` ← رسالة خطأ عدم الارتباط بمنشأة.

---

### 1) شاشة النظرة العامة (`OverviewPage` — `/`)
* **صلاحية الظهور:** كل الأدوار الستة (`FACTORY_OWNER`, `MANAGER`, `HR_MANAGER`, `SAFETY_MEDICAL`, `SUPERVISOR`, `SENIOR`) — مع تخصيص الاستدعاءات حسب صلاحية كل دور في الباك إند لتفادي أخطاء `403`:
  * **`GET /api/v1/reports/overview/hr/`** *(لـ `FACTORY_OWNER`, `MANAGER`, `HR_MANAGER` فقط — `IsManagementOrHR`)*
    * يعود `{ success, date, kpis: { total_employees, active_employees, sites_count, scheduled_today, present_today, late_today, absent_today, coverage_pct, active_hours_today, rest_hours_today, payroll_month, payroll_year, is_payroll_closed } }`
  * **`GET /api/v1/iot/overview/safety/`** *(لـ `FACTORY_OWNER`, `MANAGER`, `HR_MANAGER`, `SAFETY_MEDICAL`, `SUPERVISOR` — `IsSupervisorOrAbove`)*
    * يعود `{ success, overview: { vests: { total, active, assigned_available, maintenance, low_battery }, gateways: { total, online, offline }, alerts: { open_sos, open_total, resolved_total, avg_response_time_sec }, pending_requests_count, pending_tasks_count } }`
  * **`GET /api/v1/iot/alerts/?status=OPEN`** *(لكل الأدوار — يعرض آخر التنبيهات المفتوحة)*
* **العرض:** 6+ بطاقات KPIs + رسوم بيانية بـ `Recharts` (ساعات العمل مقابل الراحة، توزيع حضور اليوم، جاهزية السترات والبوابات) + آخر التنبيهات الحرجة المفتوحة.

---

### 2) شاشة الأقسام والمواقع ورسم الـ Geofence (`OrgStructurePage` — `/org-structure`)
* **الأدوار المسموح لها:**
  * عرض فقط: `HR_MANAGER`, `SAFETY_MEDICAL`, `SUPERVISOR`, `SENIOR`
  * إنشاء وتعديل وحذف (`CRUD`): `FACTORY_OWNER`, `MANAGER` فقط (`IsFactoryOwnerOrManager`)
* **تبويب 1 — الأقسام (`/api/v1/org/departments/`):**
  * الحقول: `name`, `code`, `head_manager` (UUID لمستخدم من المنشأة), `is_active`.
* **تبويب 2 — المواقع الجغرافية (`/api/v1/org/sites/`):**
  * الحقول: `name`, `site_type` (`FACTORY`, `CONSTRUCTION`, `OIL_FIELD`, `WAREHOUSE`, `REMOTE`), `grace_period_minutes`, `require_vest_for_clock_in` (Boolean), `address`, `is_active`, و**`geofence_polygon`** (GeoJSON Polygon).
  * مكوّن **`GeofenceDrawMap.jsx`**: خريطة Leaflet مع أداة رسم Polygon عبر `leaflet-draw` لتحويل نقاط الخريطة تلقائياً من `[lat, lng]` إلى GeoJSON `[lng, lat]` مغلق (أول نقطة = آخر نقطة).
* **تبويب 3 — خطوط العمل (`/api/v1/org/work-lines/?site=`):**
  * الحقول: `site`, `name`, `supervisor` (UUID), `senior` (UUID), `zone_polygon` (GeoJSON اختياري), `is_active`.

---

### 3) شاشة القوى العاملة (`WorkforcePage` — `/workforce`)
* **الأدوار المسموح لها بالإنشاء/التعديل:** `FACTORY_OWNER`, `MANAGER`, `HR_MANAGER` (`IsManagementOrHR`). باقي الأدوار (مشرف/سلامة/سينيور) عرض حسب نطاقها.
* **قائمة الموظفين (`GET /api/v1/workforce/employees/`):**
  * الفلاتر: `?search=&department=&site=&status=&role=`
  * حالات الموظف (`status`): `ACTIVE`, `ON_LEAVE`, `SUSPENDED`, `TERMINATED`
* **إنشاء موظف (`POST /api/v1/workforce/employees/`):**
  * يدعم إنشاء حساب مستخدم جديد مباشرة مع الملف بإرسال: `email`, `first_name`, `last_name`, `password`, `role`, `phone_number` + `employee_code`, `department`, `direct_manager`, `primary_site`, `primary_work_line`, `job_title`, `base_salary`, `hire_date`, `emergency_contact_name`, `emergency_contact_phone`.
* **تعديل موظف (`PATCH /api/v1/workforce/employees/{id}/`)**

---

### 4) شاشة الملف الموحد للعامل 360° (`Employee360Page` — `/workforce/:id`)
* **الـ API:** `GET /api/v1/workforce/employees/{id}/profile-360/`
* يعرض الاستجابة في **7 تبويبات منظمة**:
  1. **البيانات الوظيفية والإدارية (`profile`)**
  2. **الملف الطبي المهني (`medical_record`):**
     * عرض لـ `FACTORY_OWNER`, `MANAGER`, `HR_MANAGER`, `SAFETY_MEDICAL`.
     * تعديل عبر `PATCH /api/v1/workforce/employees/{id}/medical-record/` (**مقصور على `FACTORY_OWNER` و`SAFETY_MEDICAL` فقط** — الحقول: `blood_type`, `chronic_conditions` array, `allergies`, `medications`, `baseline_vitals: { hr_min, hr_max, rr_normal, temp_normal }`, `notes`, `last_checkup_date`).
  3. **الشيفت والنقل المؤقت (`today_schedule`, `active_transfer`)**
  4. **السترة والمؤشرات الحيوية والـ SOS (`iot_safety.assigned_vest`, `latest_telemetry`, `recent_alerts`)**
  5. **ملخص الحضور الشهري (`attendance_summary`)**
  6. **الراتب والخصومات (`payroll_summary.latest_payroll`, `recent_adjustments`)**
  7. **آخر الطلبات (`recent_requests`)**

---

## 🤝 نقطة التكامل مع `FE-2` و `FE-3`

تم ترك المسارات التالية في `src/App.jsx` جاهزة ليستبدلها كل زميل بصفحاته دون تعديل أي ملف آخر خارج ملفات مساره:
* مسارات `FE-2`: `/schedules`, `/attendance`, `/payroll`, `/reports`
* مسارات `FE-3`: `/live-map`, `/fleet`, `/requests-tasks`, `/comms`, `/settings`
* أماكن الربط في `TenantLayout.jsx`: استقبال `RealtimeAlertsContext` لعرض الـ Global SOS Banner وأعداد الإشعارات غير المقروءة.
