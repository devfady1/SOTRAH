import client, { extractList } from './client';

export const getTenantManagers = (params = {}) =>
  client.get('/tenant-admin/managers/', { params }).then((r) => extractList(r.data, { strict: true }));
export const createTenantManager = (payload) =>
  client.post('/tenant-admin/managers/', payload).then((r) => r.data);
export const updateTenantManager = (id, payload) =>
  client.patch(`/tenant-admin/managers/${id}/`, payload).then((r) => r.data);
export const getTenantAuditLogs = (params = {}) =>
  client.get('/tenant-admin/audit-logs/', { params }).then((r) => extractList(r.data, { strict: true }));
