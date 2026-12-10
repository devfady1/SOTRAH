import client, { extractList } from './client';

// Shift Templates (/api/v1/shifts/templates/)
export const getShiftTemplates = (params = {}) =>
  client.get('/shifts/templates/', { params }).then((r) => extractList(r.data));

export const createShiftTemplate = (payload) =>
  client.post('/shifts/templates/', payload).then((r) => r.data);

export const updateShiftTemplate = (id, payload) =>
  client.patch(`/shifts/templates/${id}/`, payload).then((r) => r.data);

export const deleteShiftTemplate = (id) =>
  client.delete(`/shifts/templates/${id}/`).then((r) => r.data);

// Worker Schedules (/api/v1/shifts/schedules/)
export const getSchedules = (params = {}) =>
  client.get('/shifts/schedules/', { params }).then((r) => r.data);

export const bulkSaveSchedules = (schedules) =>
  client.post('/shifts/schedules/bulk/', { schedules }).then((r) => r.data);

export const deleteSchedule = (id) =>
  client.delete(`/shifts/schedules/${id}/`).then((r) => r.data);

// Temporary Transfers (/api/v1/shifts/transfers/)
export const getTransfers = (params = {}) =>
  client.get('/shifts/transfers/', { params }).then((r) => extractList(r.data));

export const createTransfer = (payload) =>
  client.post('/shifts/transfers/', payload).then((r) => r.data);

export const updateTransfer = (id, payload) =>
  client.patch(`/shifts/transfers/${id}/`, payload).then((r) => r.data);

export const deleteTransfer = (id) =>
  client.delete(`/shifts/transfers/${id}/`).then((r) => r.data);
