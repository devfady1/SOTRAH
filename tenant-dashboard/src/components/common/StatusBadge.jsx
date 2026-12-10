import React from 'react';

const STATUS_MAP = {
  // General & Employee Status
  ACTIVE: { label: 'نشط', cls: 'badge-green' },
  ON_LEAVE: { label: 'في إجازة', cls: 'badge-cyan' },
  SUSPENDED: { label: 'موقوف', cls: 'badge-amber' },
  TERMINATED: { label: 'منتهي الخدمة', cls: 'badge-red' },
  INACTIVE: { label: 'غير نشط', cls: 'badge-gray' },

  // Safety Alert Status & Severity
  OPEN: { label: 'مفتوح', cls: 'badge-red' },
  ACKNOWLEDGED: { label: 'قيد المعالجة', cls: 'badge-amber' },
  RESOLVED: { label: 'تم الإغلاق', cls: 'badge-green' },
  FALSE_ALARM: { label: 'بلاغ كاذب', cls: 'badge-gray' },
  CRITICAL: { label: 'حرج (SOS)', cls: 'badge-red' },
  HIGH: { label: 'مرتفع', cls: 'badge-orange' },
  MEDIUM: { label: 'متوسط', cls: 'badge-amber' },
  LOW: { label: 'منخفض', cls: 'badge-cyan' },

  // Semantic Vitals
  GREEN: { label: 'آمن', cls: 'badge-green' },
  YELLOW: { label: 'تحذير حيوي', cls: 'badge-amber' },
  RED: { label: 'طوارئ', cls: 'badge-red' },

  // Attendance
  ON_TIME: { label: 'في الموعد', cls: 'badge-green' },
  LATE: { label: 'متأخر', cls: 'badge-amber' },
  ABSENT: { label: 'غائب', cls: 'badge-red' },
  EARLY_OUT: { label: 'انصراف مبكر', cls: 'badge-orange' },
  NO_CLOCK_OUT: { label: 'بدون تسجيل انصراف', cls: 'badge-gray' },

  // Hardware
  ONLINE: { label: 'متصل', cls: 'badge-green' },
  OFFLINE: { label: 'منقطع', cls: 'badge-red' },
  MAINTENANCE: { label: 'صيانة', cls: 'badge-amber' },
  ASSIGNED: { label: 'مخصصة', cls: 'badge-cyan' },
};

export default function StatusBadge({ status, label }) {
  const cfg = STATUS_MAP[status] || { label: status || '—', cls: 'badge-gray' };
  return <span className={`badge ${cfg.cls}`}>{label || cfg.label}</span>;
}
