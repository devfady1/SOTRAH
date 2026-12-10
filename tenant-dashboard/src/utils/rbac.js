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

export const ROLE_LABELS = {
  FACTORY_OWNER: 'مالك المنشأة',
  MANAGER: 'مدير عام',
  HR_MANAGER: 'مدير الموارد البشرية',
  SAFETY_MEDICAL: 'السلامة والطب المهني',
  SUPERVISOR: 'مشرف موقع / وردية',
  SENIOR: 'مراقب خط (Senior)',
  WORKER: 'عامل ميداني',
};

export const ROLE_BADGE_COLORS = {
  FACTORY_OWNER: 'badge-orange',
  MANAGER: 'badge-cyan',
  HR_MANAGER: 'badge-amber',
  SAFETY_MEDICAL: 'badge-green',
  SUPERVISOR: 'badge-cyan',
  SENIOR: 'badge-gray',
};

// Dynamic Sidebar Matrix aligning 100% with TENANT_DASHBOARD_README.md Section 3
export const SIDEBAR_ACCESS = {
  overview: new Set(['FACTORY_OWNER', 'MANAGER', 'HR_MANAGER', 'SAFETY_MEDICAL', 'SUPERVISOR', 'SENIOR']),
  liveMap: new Set(['FACTORY_OWNER', 'MANAGER', 'SAFETY_MEDICAL', 'SUPERVISOR', 'SENIOR']),
  fleet: new Set(['FACTORY_OWNER', 'MANAGER', 'SAFETY_MEDICAL', 'SUPERVISOR']),
  workforce: new Set(['FACTORY_OWNER', 'MANAGER', 'HR_MANAGER', 'SAFETY_MEDICAL', 'SUPERVISOR', 'SENIOR']),
  orgStructure: new Set(['FACTORY_OWNER', 'MANAGER', 'HR_MANAGER', 'SAFETY_MEDICAL', 'SUPERVISOR', 'SENIOR']),
  schedules: new Set(['FACTORY_OWNER', 'MANAGER', 'HR_MANAGER', 'SUPERVISOR', 'SENIOR']),
  attendance: new Set(['FACTORY_OWNER', 'MANAGER', 'HR_MANAGER', 'SUPERVISOR', 'SENIOR']),
  requestsTasks: new Set(['FACTORY_OWNER', 'MANAGER', 'HR_MANAGER', 'SUPERVISOR', 'SENIOR']),
  payroll: new Set(['FACTORY_OWNER', 'MANAGER', 'HR_MANAGER', 'SUPERVISOR']),
  comms: new Set(['FACTORY_OWNER', 'MANAGER', 'HR_MANAGER', 'SAFETY_MEDICAL', 'SUPERVISOR', 'SENIOR']),
  reports: new Set(['FACTORY_OWNER', 'MANAGER', 'HR_MANAGER', 'SAFETY_MEDICAL', 'SUPERVISOR']),
  settings: new Set(['FACTORY_OWNER', 'SAFETY_MEDICAL']),
};

export const canAccess = (role, featureKey) => {
  const norm = normalizeRole(role);
  const allowed = SIDEBAR_ACCESS[featureKey];
  return allowed ? allowed.has(norm) : false;
};

// Fine-grained permissions matching backend/apps/accounts/permissions.py
export const isManagementOrHR = (role) =>
  new Set(['FACTORY_OWNER', 'MANAGER', 'HR_MANAGER']).has(normalizeRole(role));

export const isFactoryOwnerOrManager = (role) =>
  new Set(['FACTORY_OWNER', 'MANAGER']).has(normalizeRole(role));

export const isSafetyOrMedical = (role) =>
  new Set(['FACTORY_OWNER', 'SAFETY_MEDICAL']).has(normalizeRole(role));

export const isSupervisorOrAbove = (role) =>
  new Set(['FACTORY_OWNER', 'MANAGER', 'HR_MANAGER', 'SAFETY_MEDICAL', 'SUPERVISOR']).has(normalizeRole(role));

export const canViewMedicalRecord = (role) =>
  new Set(['FACTORY_OWNER', 'MANAGER', 'HR_MANAGER', 'SAFETY_MEDICAL']).has(normalizeRole(role));
