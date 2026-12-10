# 🚨 القسم الثالث (FE-3): السلامة اللحظية (WebSockets)، السترات، الطلبات، البلاغات، والإعدادات

> **الفرع المقترح في Git:** `fe3/tenant-realtime-ops`  
> **المتطلب المسبق:** اسحب `dev` بعد دمج التأسيس من `FE-1` — التطبيق `tenant-dashboard/` جاهز بالكامل (`client.js`, `extractList`, `rbac.js`, `AuthContext`, `TenantLayout`, و`common/*`).  
> **هام للاختبار اللحظي:** شغّل الباك إند كـ ASGI عبر `daphne` وشغّل محاكي السترات `python scripts/mock_vest_simulator.py --vests 3 --interval 5`.

---

## 🎯 نطاق عمل القسم الثالث (`FE-3`)

يتولى المطور الثالث بناء **طبقة الاتصال اللحظي بالـ WebSockets + جرس التنبيهات والـ SOS Banner + 5 شاشات عمليات وسلامة وإدارة**:

1. **الطبقة اللحظية العالمية (`wsClient.js` + `RealtimeAlertsContext.jsx`):**
   * فتح قناتي `live-map` و `alerts` مع إعادة الاتصال التلقائي (Auto-Reconnect).
   * صوت إنذار Web Audio Siren + تفعيل **شريط الطوارئ الأحمر الوامض (Global SOS Banner)** في `TenantLayout` عند وصول `severity === 'CRITICAL'`.
   * **جرس الإشعارات** في الشريط العلوي (`Topbar Notification Bell`).
2. **شاشة الخريطة الحية والسلامة المهنية** (`LiveSafetyMapPage` — `/live-map` + `WorkerLiveDrawer`)
3. **شاشة السترات والبوابات** (`VestsGatewaysPage` — `/fleet`)
4. **شاشة الطلبات والمهام** (`RequestsTasksPage` — `/requests-tasks`)
5. **شاشة البلاغات، التعميمات، وبث الطوارئ العكسي** (`CommsCenterPage` — `/comms`)
6. **شاشة المديرين، سجل التدقيق، وضبط الحدود الحيوية** (`SettingsAuditPage` — `/settings`)

---

## 📂 الملفات التي يملكها وينشئها مطور `FE-3` فقط

```text
tenant-dashboard/src/
├── api/
│   ├── wsClient.js              # WebSocket Manager (live-map + alerts + auto-reconnect + SOS Siren)
│   ├── iotSafetyApi.js          # /iot/vests/, gateways, thresholds, alerts, broadcast, telemetry-history
│   ├── requestsTasksApi.js      # /requests/ + actions, /tasks/ + progress
│   ├── commsApi.js              # /comms/notes/, announcements, notifications
│   └── tenantAdminApi.js        # /tenant-admin/managers/, /tenant-admin/audit-logs/
├── context/
│   └── RealtimeAlertsContext.jsx # استماع لحظي عام للخريطة والتنبيهات في كل الصفحات
├── components/
│   └── maps/
│       └── WorkerLiveDrawer.jsx # اللوحة الجانبية للعامل الحي + مخطط القراءات + استلام/إغلاق SOS
└── pages/
    ├── LiveSafetyMapPage.jsx
    ├── VestsGatewaysPage.jsx
    ├── RequestsTasksPage.jsx
    ├── CommsCenterPage.jsx
    └── SettingsAuditPage.jsx
```

*(عند الانتهاء، اربط `RealtimeAlertsProvider` في `src/main.jsx` ومرّر حالات الـ SOS/الإشعارات في `TenantLayout.jsx` واستبدل الـ 5 Placeholder Routes في `src/App.jsx`).*

---

## 🔌 المواصفات التفصيلية للـ WebSockets والشاشات والـ APIs

### 0) طبقة WebSockets اللحظية (`wsClient.js` & `RealtimeAlertsContext.jsx`)

تُفتح القناتان بعد تسجيل الدخول باستخدام `orgId = user.organization?.id` و`token = localStorage.getItem('access_token')`:

1. **قناة الخريطة الحية (`WS /ws/org/{orgId}/live-map/?token={token}`):**
   ```json
   {
     "event": "live_map_update",
     "data": {
       "vest_id": "uuid",
       "serial_number": "VEST-BE2-001",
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
   > **تحذير إحداثيات Leaflet:** `GeoJSON` يعطي `[lng, lat]` بينما `Leaflet` يحتاج `[lat, lng]`! اعكس دائماً: `[coords[1], coords[0]]`.

2. **قناة تنبيهات الطوارئ (`WS /ws/org/{orgId}/alerts/?token={token}`):**
   ```json
   {
     "event": "safety_alert",
     "data": {
       "id": "uuid",
       "alert_type": "MANUAL_SOS",
       "severity": "CRITICAL",
       "status": "OPEN",
       "vest_serial": "VEST-BE2-001",
       "worker_id": "uuid",
       "worker_name": "محمود سعيد",
       "location": { "type": "Point", "coordinates": [31.185, 27.185] },
       "created_at": "2026-12-09T21:31:00+02:00"
     }
   }
   ```
   * عند وصول حدث بـ `severity === 'CRITICAL'`: شغّل صوت إنذار عبر Web Audio API (مع زر كتم/إيقاف) واعرض شريط الطوارئ الوامض أعلى الشاشة لسرعة الانتقال إلى `/live-map`.

---

### 1) شاشة الخريطة الحية والسلامة المهنية (`LiveSafetyMapPage.jsx` — `/live-map`)
* **صلاحية الدخول:** `FACTORY_OWNER`, `MANAGER`, `SAFETY_MEDICAL`, `SUPERVISOR`, `SENIOR` *(تُخفى عن `HR_MANAGER`)*.
* **الـ APIs:**
  * `GET /api/v1/org/sites/` *(لرسم مضلعات الـ Geofence — عكس `[lng, lat]` إلى `[lat, lng]`)*
  * `GET /api/v1/iot/vests/` *(الحالة الابتدائية للسترات والعمال المرتبطين)*
  * `GET /api/v1/iot/alerts/?status=OPEN` *(أو `ACKNOWLEDGED` — قائمة التنبيهات الجانبية)*
  * ربط حية مع `RealtimeAlertsContext` لتحديث موقع كل عامل ولون الدبوس (`GREEN` أخضر / `YELLOW` أصفر / `RED` أحمر نابض).
* **`WorkerLiveDrawer.jsx` (عند الضغط على دبوس العامل):**
  * يعرض: النبض (`heart_rate`), التنفس (`respiration_rate`), الحرارة (`temp`), البطارية (`battery`), الوضعية (`activity_state`), وموقع GPS.
  * **سجل القراءات التاريخي:** `GET /api/v1/iot/workers/{worker_id}/telemetry-history/` + مخطط `Recharts` للنبض والحرارة.
  * **أزرار معالجة التنبيه** *(لـ `SUPERVISOR` وما فوق)*:
    * استلام البلاغ: `POST /api/v1/iot/alerts/{alert_id}/acknowledge/`
    * إغلاق البلاغ: `POST /api/v1/iot/alerts/{alert_id}/resolve/` مع `{ "resolution_notes": "...", "is_false_alarm": false }`.

---

### 2) شاشة السترات والبوابات (`VestsGatewaysPage.jsx` — `/fleet`)
* **صلاحية الدخول:** `FACTORY_OWNER`, `MANAGER`, `SAFETY_MEDICAL`, `SUPERVISOR` *(تُخفى عن `HR_MANAGER` و`SENIOR`)*.
* **تبويب 1 — السترات الذكية (`GET /api/v1/iot/vests/?status=`):**
  * الأعمدة: `serial_number`, `mac_address`, `firmware_version`, `status`, `battery_health_pct`, `last_seen_at`, `assigned_worker.name`.
  * **زر "ربط بعامل"** *(لـ `SUPERVISOR` وما فوق)*:
    * يختار العامل (`emp.user`) من `GET /api/v1/workforce/employees/` ويرسل:
    * `POST /api/v1/iot/vests/{vest_id}/assign-worker/` مع `{ "worker_id": "user-uuid" }` *(ملاحظة: `worker_id` هو User UUID أي `emp.user`)*.
  * **زر "ربط سريع بـ Serial / QR":**
    * `POST /api/v1/iot/vests/bind-qr/` مع `{ "serial_number": "VEST-BE2-001", "worker_id": "user-uuid" }`.
* **تبويب 2 — البوابات المحلية (`GET /api/v1/iot/gateways/`):**
  * عرض: `gateway_uid`, `model_name`, `firmware_version`, `status` (`ONLINE` / `OFFLINE` / `MAINTENANCE`), `last_heartbeat_at`, `ip_address`.

---

### 3) شاشة الطلبات والمهام (`RequestsTasksPage.jsx` — `/requests-tasks`)
* **صلاحية الدخول:** الكل ما عدا `SAFETY_MEDICAL` *(حيث `SENIOR` يرى مهامه وطلباته فقط)*.
* **تبويب 1 — طلبات الموظفين (`GET /api/v1/requests/?status=&request_type=`):**
  * الأنواع: `LEAVE`, `MISSION`, `LOAN`, `SHIFT_SWAP`, `EARLY_EXIT`.
  * الحالات: `PENDING`, `SUPERVISOR_APPROVED`, `APPROVED`, `REJECTED`.
  * عرض سلسلة الاعتماد (`supervisor_approved_by`, `supervisor_approved_at`, `final_approved_by`, `approved_at`, `rejection_reason`).
  * **الأزرار حسب الدور:**
    * `POST /api/v1/requests/{id}/supervisor-approve/` *(متاح لـ `SUPERVISOR`, `HR_MANAGER`, `MANAGER`, `FACTORY_OWNER` عند `status === 'PENDING'`)*
    * `POST /api/v1/requests/{id}/final-approve/` *(متاح لـ `HR_MANAGER`, `MANAGER`, `FACTORY_OWNER` عند `PENDING` أو `SUPERVISOR_APPROVED`)*
    * `POST /api/v1/requests/{id}/reject/` مع `{ "rejection_reason": "..." }` *(لـ `SUPERVISOR` وما فوق)*.
* **تبويب 2 — المهام (`GET/POST/PATCH/DELETE /api/v1/tasks/?status=&priority=&mine=`):**
  * إنشاء مهمة (`POST /api/v1/tasks/`): `{ title, description, assigned_to, deadline, priority }` *(لـ `SUPERVISOR` وما فوق)*.
  * شريط تقدم تفاعلي يستدعي: `PATCH /api/v1/tasks/{id}/progress/` مع `{ "progress_pct": 75, "status": "IN_PROGRESS" }`.

---

### 4) شاشة البلاغات، التعميمات، وبث الطوارئ (`CommsCenterPage.jsx` — `/comms`) + جرس الإشعارات

* **صلاحية التبويبات (ضابط أمني إلزامي!):**
  * **تبويب 1 — صندوق الأعطال الفنية (`GET /api/v1/comms/notes/?category=MALFUNCTION`):**
    * متاح لكل الأدوار الستة. يعرض الصورة (`image`), خط العمل (`work_line_name`), وتحديث الحالة فقط:
      `PATCH /api/v1/comms/notes/{id}/` مع `{ "status": "IN_REVIEW" | "RESOLVED" }` *(ممنوع إرسال أي حقل آخر مع الـ PATCH لأن الباك إند يرفضه)*.
  * **تبويب 2 — صندوق البلاغات والشكاوى المجهولة (`GET /api/v1/comms/notes/?category=COMPLAINT` أو `FEEDBACK`):**
    * **يُخفى تماماً عن `SUPERVISOR`, `SENIOR`, `SAFETY_MEDICAL`** — يظهر **فقط لـ `FACTORY_OWNER`, `MANAGER`, `HR_MANAGER`**.
    * إذا كان `note.is_anonymous === true`: اعرض شارة **"مجهول الهوية 🔒"** ولا تعرض اسم المرسل (`author` يعود `null` من الباك إند).
  * **تبويب 3 — التعميمات (`GET / POST /api/v1/comms/announcements/`):**
    * `{ title, content, target_department (uuid أو null), is_emergency }` *(إنشاء التعميم متاح لـ `SUPERVISOR` وما فوق)*.
  * **تبويب 4 — بث الطوارئ العكسي للسترات (`POST /api/v1/iot/emergency-broadcast/`):**
    * **يظهر لـ `FACTORY_OWNER` و`SAFETY_MEDICAL` فقط** مع نافذة تأكيد مزدوجة قبل الإرسال!
    * **Payload:** `{ "site_id": "uuid أو null", "title": "إخلاء فوري", "message": "...", "buzzer_pattern": "SOS_CONTINUOUS" }`.
* **جرس الإشعارات في الشريط العلوي (`Topbar`):**
  * `GET /api/v1/comms/notifications/?unread_only=true`
  * `POST /api/v1/comms/notifications/{id}/read/`
  * `POST /api/v1/comms/notifications/read-all/`

---

### 5) شاشة المديرين والتدقيق والحدود (`SettingsAuditPage.jsx` — `/settings`)
* **صلاحية الدخول:** `FACTORY_OWNER` (الكل — 3 تبويبات) و `SAFETY_MEDICAL` (التبويب 3 فقط — الحدود الحيوية!).
* **تبويب 1 — إدارة المديرين والـ RBAC (`FACTORY_OWNER` فقط):**
  * `GET /api/v1/tenant-admin/managers/`
  * `POST /api/v1/tenant-admin/managers/` ← `{ email, first_name, last_name, password (>=8), role, phone_number, job_title }` *(منع اختيار `SUPER_ADMIN`)*
  * `PATCH /api/v1/tenant-admin/managers/{id}/` ← `{ role, is_active, first_name, last_name, job_title, phone_number }` *(لا يمكن للمالك تعطيل نفسه أو تغيير دوره)*.
* **تبويب 2 — سجل التدقيق الداخلي (`FACTORY_OWNER` فقط):**
  * `GET /api/v1/tenant-admin/audit-logs/?action=&actor=&module=&date_from=&date_to=`
  * يعرض: `actor_name`, `actor_email`, `action`, `module`, `target_type`, `target_label`, `ip_address`, `metadata`, `created_at`.
* **تبويب 3 — الحدود المرجعية للمؤشرات الحيوية (`FACTORY_OWNER` و`SAFETY_MEDICAL`):**
  * `GET /api/v1/iot/thresholds/` و `PATCH /api/v1/iot/thresholds/`
  * الحقول: `hr_min`, `hr_max`, `rr_min`, `rr_max`, `temp_max`, `battery_low_pct`, `gateway_offline_minutes`.

---

## ✅ قائمة تحقق مطور `FE-3` قبل الدمج

- [ ] تشغيل `mock_vest_simulator.py` يحرّك دبابيس العمال على `/live-map` فوراً بدون عكس إحداثيات.
- [ ] إطلاق `SOS` يشغّل صوت الإنذار ويُظهر الـ Global SOS Banner الوامض أعلى كل الصفحات.
- [ ] استلام وإغلاق التنبيهات يحدّث الحالة ويحسب `response_time_sec`.
- [ ] تبويب الشكاوى والبلاغات المجهولة مخفي تماماً عن `SUPERVISOR` و`SENIOR`، ولا يظهر اسم المرسل مع `is_anonymous=true`.
- [ ] بث الطوارئ العكسي ونافذة تأكيده المزدوجة يظهران لـ `FACTORY_OWNER` و`SAFETY_MEDICAL` فقط.
- [ ] صفحة `/settings` تظهر للمالك بالـ 3 تبويبات وللسلامة بتبويب الحدود الحيوية فقط.
