# 📡 Sotrah IoT Telemetry & SOS Contract (`v1.0`)

> **العقد الرسمي لتبادل البيانات بين السترات الذكية (`ESP32 + SIM7000G`) / بوابة الحافة (`Raspberry Pi 4`) ومنصة «سُترة» الخلفية (`sotrah.com`)**

---

## 1. حزمة القياس الدورية (`Periodic Telemetry Packet` — كل 15–30 ثانية)

### HTTP Endpoint & Authentication
`POST /api/v1/iot/telemetry/`

* **المصادقة المطلوبة (إلزامية):**
  * من العتاد/البوابة (`ESP32` / `Raspberry Pi 4`): ترويسة `X-Device-Key: <IOT_DEVICE_API_KEY>` أو `X-Gateway-Token: <IOT_DEVICE_API_KEY>`.
  * من تطبيق الموبايل (`Flutter`): ترويسة `Authorization: Bearer <JWT>`.

### MQTT Topic
`sotrah/org/{org_id}/vest/{serial_number}/telemetry`

### JSON Schema
```json
{
  "serial_number": "VEST-BE2-001",
  "gateway_uid": "RPI4-ASIUT-01",
  "lat": 27.1852,
  "lng": 31.1859,
  "heart_rate": 84,
  "respiration_rate": 17,
  "bp_est": "120/80",
  "temp": 36.8,
  "activity_state": "ACTIVE",
  "is_fall": false,
  "battery": 88,
  "timestamp": "2026-12-09T13:00:00Z"
}
```

| الحقل | النوع | إلزامي | الوصف |
|---|---|---|---|
| `serial_number` | `string` | نعم | الرقم التسلسلي الفريد للسترة الذكية |
| `gateway_uid` | `string` | اختياري | معرف بوابة Raspberry Pi 4 إذا مرّت الحزمة عبرها |
| `lat`, `lng` | `float` | اختياري | إحداثيات GPS (WGS84 / SRID 4326) |
| `heart_rate` | `int` (20–260) | نعم | معدل نبضات القلب (BPM) |
| `respiration_rate` | `int` (4–80) | نعم | معدل التنفس في الدقيقة |
| `bp_est` | `string` | اختياري | تقدير ضغط الدم (مثل `"120/80"`) |
| `temp` | `decimal` | نعم | درجة حرارة الجسم (°C) |
| `activity_state` | `enum` | اختياري | `ACTIVE \| RESTING \| IDLE \| FALL` |
| `is_fall` | `boolean` | اختياري | مؤشر سقوط من مستشعر IMU (`MPU6050`) |
| `battery` | `int` (0–100) | نعم | نسبة شحن البطارية |
| `timestamp` | `ISO-8601` | اختياري | وقت الالتقاط الفعلي (مهم عند تفريغ `SQLite Offline Buffer`) |

---

## 2. حزمة الطوارئ الفورية (`SOS_ALERT` — أولوية قصوى)

### HTTP Endpoint
`POST /api/v1/iot/sos/`

### MQTT Topic
`sotrah/org/{org_id}/vest/{serial_number}/sos`

### JSON Schema
```json
{
  "serial_number": "VEST-BE2-001",
  "gateway_uid": "RPI4-ASIUT-01",
  "event_type": "MANUAL_SOS",
  "lat": 27.1852,
  "lng": 31.1859
}
```
* `event_type`: `"MANUAL_SOS"` (ضغط زر الاستغاثة) أو `"FALL_DETECTED"` (اكتشاف سقوط حاد).

---

## 3. بث الطوارئ العكسي (`Reverse Emergency Broadcast` — Cloud ➔ Vests)

### HTTP Trigger
`POST /api/v1/iot/emergency-broadcast/`

### MQTT Topic
`sotrah/org/{org_id}/site/{site_id}/broadcast`

### Payload
```json
{
  "command": "EMERGENCY_ALERT",
  "title": "إخلاء فوري للقطاع أ",
  "message": "يرجى التوجه فوراً لنقطة التجمع الآمنة.",
  "buzzer_pattern": "URGENT_PULSE"
}
```

---

## 4. قنوات البث اللحظي WebSockets (للوحة الإدارة وتطبيق المشرف)

* **الخريطة الحية:** `wss://api.sotrah.com/ws/org/{org_id}/live-map/?token={JWT}`
* **التنبيهات الحرجة:** `wss://api.sotrah.com/ws/org/{org_id}/alerts/?token={JWT}`
* **الحالات الدلالية (`semantic_status`):** `GREEN` (آمن) | `YELLOW` (تحذير حيوي/بطارية) | `RED` (طوارئ SOS / سقوط).
