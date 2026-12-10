import client, { extractList } from './client';

// Workforce Employees (/api/v1/workforce/employees/)
export const getEmployees = (params = {}) =>
  client.get('/workforce/employees/', { params }).then((r) => extractList(r.data));

export const getEmployee = (id) =>
  client.get(`/workforce/employees/${id}/`).then((r) => r.data);

export const createEmployee = (payload) =>
  client.post('/workforce/employees/', payload).then((r) => r.data);

export const updateEmployee = (id, payload) =>
  client.patch(`/workforce/employees/${id}/`, payload).then((r) => r.data);

export const deleteEmployee = (id) =>
  client.delete(`/workforce/employees/${id}/`).then((r) => r.data);

// Unified 360 Profile & Medical Record
export const getEmployeeProfile360 = (id) =>
  client.get(`/workforce/employees/${id}/profile-360/`).then((r) => r.data?.profile_360 || r.data);

export const getMedicalRecord = (id) =>
  client.get(`/workforce/employees/${id}/medical-record/`).then((r) => r.data);

export const updateMedicalRecord = (id, payload) =>
  client.patch(`/workforce/employees/${id}/medical-record/`, payload).then((r) => r.data);

// Overview KPIs used in FE-1 OverviewPage
export const getHrOverview = () =>
  client.get('/reports/overview/hr/').then((r) => r.data);

export const getSafetyOverview = () =>
  client.get('/iot/overview/safety/').then((r) => r.data);

export const getOpenAlerts = (params = { status: 'OPEN' }) =>
  client.get('/iot/alerts/', { params }).then((r) => extractList(r.data));

// Safe list of tenant managers/users for OrgStructure & Workforce dropdowns
export const getTenantManagersSafe = async () => {
  try {
    const r = await client.get('/tenant-admin/managers/', { params: { page_size: 200 } });
    return extractList(r.data).items;
  } catch {
    return [];
  }
};
