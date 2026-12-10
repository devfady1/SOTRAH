# 📅 القسم الثاني (FE-2): عمليات الموارد البشرية — الشيفتات، الحضور، الرواتب، والتقارير

> **الفرع المقترح في Git:** `fe2/tenant-hr-payroll`  
> **الحالة:** ✅ تم تنفيذه وتشغيله داخل `tenant-dashboard/` على المنفذ `http://127.0.0.1:5175` (متاح بجانب `FE-1`).

---

## 🎯 نطاق عمل القسم الثاني (`FE-2`)

يتولى المطور الثاني بناء **4 شاشات مترابطة لإدارة الورديات والحضور والمرتبات وتصدير التقارير**، وكل ملفات الـ API الخاصة بها (بدون أي تعارض مع `FE-1` أو `FE-3`):

1. **بناء الشيفتات والنقل المؤقت** (`ScheduleBuilderPage` — `/schedules`)
2. **الحضور وساعات العمل** (`AttendancePage` — `/attendance`)
3. **الرواتب والإغلاق الشهري** (`PayrollClosingPage` — `/payroll`)
4. **التقارير والتصدير JSON/XLSX/PDF** (`ReportsExportsPage` — `/reports`)

---

## 📂 الملفات التي يملكها وينشئها مطور `FE-2` فقط

```text
tenant-dashboard/src/
├── api/
│   ├── shiftsApi.js         # /shifts/templates/, /shifts/schedules/, bulk, /shifts/transfers/
│   ├── attendanceApi.js     # /attendance/logs/, /attendance/my-summary/
│   ├── payrollApi.js        # /payroll/adjustments/, /payroll/monthly/, generate, closing-preview, close
│   └── reportsApi.js        # /reports/attendance/, payroll, safety, requests-tasks, vest-readiness
├── utils/
│   └── downloadBlob.js      # تحويل Blob إلى تنزيل ملف .xlsx أو .pdf
└── pages/
    ├── ScheduleBuilderPage.jsx
    ├── AttendancePage.jsx
    ├── PayrollClosingPage.jsx
    └── ReportsExportsPage.jsx
```

*(عند الانتهاء، استبدل فقط الـ 4 Placeholder Routes الخاصة بك في `src/App.jsx` لتشير إلى صفحاتك الأربع).*

---

## 🎨 الهوية البصرية والمكونات المتاحة للاستخدام

استورد مباشرة من مشروع `tenant-dashboard/` الموجود:
* `apiClient` و `extractList` من `../api/client`
* `useAuth` من `../context/AuthContext` *(يعطي `user`, `normalizedRole`, `orgId`)*
* `canAccess`, `normalizeRole` من `../utils/rbac`
* المكونات المشتركة من `../components/common/`: `KpiCard`, `StatusBadge`, `Pagination`, `Modal`, `Toast`
* استخدم المتغيرات وأنماط CSS الموحدة من `src/index.css` (`table-wrap`, `filters-bar`, `tabs`, `btn-primary`, `kpi-grid`, `modal-box`, `badge-*`, `.mono` للأرقام والتواريخ والمبالغ).
* للبيانات المرجعية في الفلاتر أو اختيار العامل/الموقع/القسم، يمكنك استدعاء `orgApi.js` (`getSites`, `getDepartments`, `getWorkLines`) و`workforceApi.js` (`getEmployees`) الجاهزة من `FE-1` للقراءة فقط.

---

## 🔌 المواصفات التفصيلية للشاشات وعقود الـ APIs

### 1) شاشة بناء الشيفتات والنقل المؤقت (`ScheduleBuilderPage.jsx` — `/schedules`)

#### صلاحيات RBAC:
* **عرض وتعديل كامل (قوالب + بناء جدول + نقل):** `FACTORY_OWNER`, `MANAGER`, `HR_MANAGER` (`IsManagementOrHR`)
* **`SUPERVISOR`:** يرى الجداول في موقعه، ويستطيع إنشاء قرارات **نقل مؤقت** بموقعه (`IsSupervisorOrAbove`).
* **`SENIOR`:** عرض الجداول الخاصة بخطه.
* **`SAFETY_MEDICAL`:** لا يظهر له هذا التبويب في الـ Sidebar.

#### التبويب 1 — قوالب الشيفتات (`Shift Templates`):
* `GET /api/v1/shifts/templates/`
* `POST /api/v1/shifts/templates/`
* `PATCH /api/v1/shifts/templates/{id}/`
* `DELETE /api/v1/shifts/templates/{id}/`
* **الحقول:**
  * `name` (مثال: الوردية الصباحية)
  * `shift_type`: `MORNING` | `EVENING` | `NIGHT`
  * `start_time` (`HH:MM:SS`), `end_time` (`HH:MM:SS`)
  * `max_hours` (Decimal, مثل `8.00`), `overtime_rate` (Decimal, مثل `1.50`), `is_active`

#### التبويب 2 — جدول الشيفتات (`Schedule Builder`):
* **مبدل العرض (View Toggle):**
  * **عرض حسب الموظف (`Employee View`):** `GET /api/v1/shifts/schedules/?view=employee&date_from=&date_to=&site=`
  * **عرض حسب الوردية (`Shift View`):** `GET /api/v1/shifts/schedules/?view=shift&date_from=&date_to=&site=`
  * *(ملحوظة: عند إرسال `?view=employee` أو `?view=shift` يعود الباك إند بـ `{ success: true, view, groups: { [key]: [rows] } }`، وعند عدم تمرير `view` يعود قائمة مرقّمة `extractList`).*
* **حفظ الدفعة كاملة (`Bulk Save`):**
  * `POST /api/v1/shifts/schedules/bulk/`
  * **Body:**
    ```json
    {
      "schedules": [
        { "worker": "uuid", "site": "uuid", "work_line": "uuid", "shift_template": "uuid", "date": "2026-12-10", "is_rest_day": false },
        { "worker": "uuid", "site": "uuid", "date": "2026-12-11", "is_rest_day": true }
      ]
    }
    ```
  * *(مهم: `worker` هنا هو **User UUID** أي `employee.user` وليس `employee.id`! تأكد من تمرير `emp.user` من قائمة الموظفين).*

#### التبويب 3 — قرارات النقل المؤقت (`Temporary Transfers`):
* `GET /api/v1/shifts/transfers/?active_only=true|false`
* `POST /api/v1/shifts/transfers/` ← `{ worker, from_line, to_line, start_dt, end_dt, reason }`
* `PATCH /api/v1/shifts/transfers/{id}/` / `DELETE /api/v1/shifts/transfers/{id}/`
* **مؤشر واجهة:** قارن `now` مع `[start_dt, end_dt]`؛ لو الوقت الحالي داخل النطاق و`is_active === true` اعرض شارة خضراء **"نشط الآن"** (`StatusBadge`).

---

### 2) شاشة الحضور وساعات العمل (`AttendancePage.jsx` — `/attendance`)

#### صلاحيات RBAC:
* **متاحة لـ:** `FACTORY_OWNER`, `MANAGER`, `HR_MANAGER`, `SUPERVISOR` (فريقه فقط من الباك إند), `SENIOR` (خطه فقط من الباك إند).
* **مخفية عن:** `SAFETY_MEDICAL`.

#### الـ API والفلاتر:
* `GET /api/v1/attendance/logs/?date_from=&date_to=&site=&department=&worker=&status=&page=`
* الحقول العائدة في كل سجل:
  * `worker_name`, `site_name`, `shift_name`, `date`
  * `clock_in`, `clock_out`
  * **`active_hours`** (ساعات العمل الفعلية من المستشعر) مقابل **`rest_hours`** (ساعات الراحة)
  * `late_minutes`, `overtime_minutes`
  * `status`: `ON_TIME` | `LATE` | `ABSENT` | `EARLY_OUT` | `NO_CLOCK_OUT`
  * `vest_verified` (`true` / `false`) ← اعرض شارة **"سترة موثقة ✅"** أو **"بدون سترة"**.
* اعرض بطاقات KPI سريعة في أعلى الشاشة محسوبة من النتائج (إجمالي السجلات، نسبة الحضور في الموعد، مجموع ساعات العمل الفعلية مقابل الراحة، حالات التأخير).

---

### 3) شاشة الرواتب والإغلاق الشهري (`PayrollClosingPage.jsx` — `/payroll`)

#### صلاحيات RBAC:
* `FACTORY_OWNER` و `HR_MANAGER`: **صلاحية كاملة + اعتماد التسويات + احتساب الرواتب + الإغلاق النهائي للشهر**.
* `MANAGER`: عرض الرواتب ومعاينة الإغلاق وإدارة التسويات (**بدون زر الإغلاق النهائي** — الباك إند يرفضه بـ `403`).
* `SUPERVISOR`: **يرى تبويب التسويات فقط لإضافة توصية جزاء/حافز** (الباك إند يحفظها تلقائياً كـ `is_approved: false` حتى يعتمدها الـ HR أو المالك!).
* `SAFETY_MEDICAL` و `SENIOR`: **لا يظهر لهما هذا القسم**.

#### التبويب 1 — التسويات والخصومات والجزاءات (`Adjustments`):
* `GET /api/v1/payroll/adjustments/?month=&year=&adjustment_type=&is_approved=&worker=`
* `POST /api/v1/payroll/adjustments/` ← `{ worker, adjustment_type, amount, date, reason }`
  * الأنواع (`adjustment_type`): `LATE`, `ABSENCE`, `LOAN`, `PENALTY`, `BONUS`, `OVERTIME`.
* `PATCH /api/v1/payroll/adjustments/{id}/` *(لاعتماد التوصية عبر `{ is_approved: true }` — لـ `HR_MANAGER`/`FACTORY_OWNER`/`MANAGER`)*
* `DELETE /api/v1/payroll/adjustments/{id}/` *(ممنوع لو الشهر مغلق)*.

#### التبويب 2 — مسير الرواتب والإغلاق الشهري (`Monthly Payroll & Closing Screen`):
* اختيار **الشهر (`1..12`) والسنة** في الأعلى.
* عرض **شريط معادلة الراتب بوضوح**:
  `Net Salary = Base Salary + Overtime + Incentives - (Lateness + Absence + Loans + Penalties)`
* **زر "تصفية المعلقات (`Closing Preview`)":**
  * `GET /api/v1/payroll/closing-preview/?month=&year=`
  * يعرض عدد وتفاصيل التسويات غير المعتمدة (`pending_adjustments`) والطلبات المعلقة (`pending_requests`) وحالة الشهر قبل القفل.
* **زر "احتساب مسير الرواتب":**
  * `POST /api/v1/payroll/monthly/generate/` مع `{ month, year }`
* **عرض جدول الرواتب:**
  * `GET /api/v1/payroll/monthly/?month=&year=`
  * الأعمدة: الكود الوظيفي (`employee_code`)، العامل (`worker_name`)، الأساسي (`base_salary`)، الإضافي + الحوافز (`total_overtime`, `total_incentives`, `total_additions`)، التأخير + الغياب + السلف + الجزاءات (`total_lateness`, `total_absence`, `total_loans`, `total_penalties`, `total_deductions`)، الصافي (`net_salary`)، والحالة (`is_closed`).
* **زر "اعتماد وإغلاق الشهر نهائياً":** *(يظهر فقط لـ `HR_MANAGER` و`FACTORY_OWNER`)*
  * `POST /api/v1/payroll/monthly/close/` مع `{ month, year }` بعد Modal تأكيد تحذيري.
  * **شرط هام بالواجهة:** إذا كان `is_closed === true` لأي سجل بالشهر، اعرض شارة **"الشهر مغلق نهائياً 🔒"** وعطّل أزرار الإضافة/التعديل/الحذف لذلك الشهر.

---

### 4) شاشة التقارير والتصدير (`ReportsExportsPage.jsx` — `/reports`)

#### صلاحيات RBAC:
* كل التقارير حسب دور المستخدم:
  * **تقرير الحضور** (`/reports/attendance/`): `SUPERVISOR` وما فوق (`FACTORY_OWNER`, `MANAGER`, `HR_MANAGER`, `SAFETY_MEDICAL`, `SUPERVISOR`).
  * **تقرير الرواتب** (`/reports/payroll/`): `FACTORY_OWNER`, `MANAGER`, `HR_MANAGER` فقط.
  * **تقرير حوادث السلامة والـ SOS** (`/reports/safety/`): `SUPERVISOR` وما فوق.
  * **تقرير الطلبات والمهام** (`/reports/requests-tasks/`): `FACTORY_OWNER`, `MANAGER`, `HR_MANAGER` فقط.
  * **تقرير جاهزية السترات والبوابات** (`/reports/vest-readiness/`): متاح للجميع (ما عدا إخفاء شاشة التقارير كلها عن `SENIOR`).

#### الـ 5 تقارير المتاحة:
1. `GET /api/v1/reports/attendance/?format=json|xlsx|pdf&date_from=&date_to=&site=`
2. `GET /api/v1/reports/payroll/?format=json|xlsx|pdf&month=&year=`
3. `GET /api/v1/reports/safety/?format=json|xlsx|pdf&date_from=&date_to=`
4. `GET /api/v1/reports/requests-tasks/?format=json|xlsx|pdf`
5. `GET /api/v1/reports/vest-readiness/?format=json|xlsx|pdf`

#### دالة التحميل (`src/utils/downloadBlob.js`):
```js
import apiClient from '../api/client';

export async function downloadReportFile(endpoint, params, filename) {
  const res = await apiClient.get(endpoint, {
    params,
    responseType: 'blob',
  });
  const url = window.URL.createObjectURL(new Blob([res.data]));
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.URL.revokeObjectURL(url);
}
```
* كل بطاقة تقرير تتيح: **"معاينة (`format=json`)"** في جدول مباشر + **"تصدير Excel (`.xlsx`)"** + **"تصدير PDF (`.pdf`)"** باستخدام التوكن.

---

## ✅ قائمة تحقق مطور `FE-2` قبل الدمج

- [ ] تبديل عرض الجدول بين **Employee View** و**Shift View** يعمل دون أخطاء، وحفظ **Bulk Schedule** يحدث الجداول فوراً.
- [ ] جدول الحضور يعرض مقارنة `active_hours` مقابل `rest_hours` وشارة `vest_verified`.
- [ ] عند دخول `SUPERVISOR` لشاشة الرواتب يرى توصيات الجزاءات/الحوافز وتُحفظ كـ `قيد الاعتماد` (`is_approved: false`) ولا يرى زر قفل الشهر.
- [ ] عند إغلاق الشهر بواسطة `HR_MANAGER` أو `FACTORY_OWNER` تتعطل أزرار التعديل على ذلك الشهر.
- [ ] تحميل ملفات `.xlsx` و`.pdf` يتم فعلياً عبر المتصفح مع دعم النص العربي في PDF.
