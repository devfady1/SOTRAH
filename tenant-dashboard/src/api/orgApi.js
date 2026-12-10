import client, { extractList } from './client';

// Departments (/api/v1/org/departments/)
export const getDepartments = (params = {}) =>
  client.get('/org/departments/', { params }).then((r) => extractList(r.data));

export const createDepartment = (payload) =>
  client.post('/org/departments/', payload).then((r) => r.data);

export const updateDepartment = (id, payload) =>
  client.patch(`/org/departments/${id}/`, payload).then((r) => r.data);

export const deleteDepartment = (id) =>
  client.delete(`/org/departments/${id}/`).then((r) => r.data);

// External Sites (/api/v1/org/sites/)
export const getSites = (params = {}) =>
  client.get('/org/sites/', { params }).then((r) => extractList(r.data));

export const createSite = (payload) =>
  client.post('/org/sites/', payload).then((r) => r.data);

export const updateSite = (id, payload) =>
  client.patch(`/org/sites/${id}/`, payload).then((r) => r.data);

export const deleteSite = (id) =>
  client.delete(`/org/sites/${id}/`).then((r) => r.data);

// Work Lines (/api/v1/org/work-lines/)
export const getWorkLines = (params = {}) =>
  client.get('/org/work-lines/', { params }).then((r) => extractList(r.data));

export const createWorkLine = (payload) =>
  client.post('/org/work-lines/', payload).then((r) => r.data);

export const updateWorkLine = (id, payload) =>
  client.patch(`/org/work-lines/${id}/`, payload).then((r) => r.data);

export const deleteWorkLine = (id) =>
  client.delete(`/org/work-lines/${id}/`).then((r) => r.data);
