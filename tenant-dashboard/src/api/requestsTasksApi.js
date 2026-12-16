import client, { extractList } from './client';

export const getEmployeeRequests = (params = {}) =>
  client.get('/requests/', { params }).then((r) => extractList(r.data, { strict: true }));

export const supervisorApproveRequest = (id) =>
  client.post(`/requests/${id}/supervisor-approve/`).then((r) => r.data);

export const finalApproveRequest = (id) =>
  client.post(`/requests/${id}/final-approve/`).then((r) => r.data);

export const rejectEmployeeRequest = (id, reason) =>
  client.post(`/requests/${id}/reject/`, {
    rejection_reason: reason,
  }).then((r) => r.data);

export const getTasks = (params = {}) =>
  client.get('/tasks/', { params }).then((r) => extractList(r.data, { strict: true }));

export const createTask = (payload) =>
  client.post('/tasks/', payload).then((r) => r.data);

export const updateTask = (id, payload) =>
  client.patch(`/tasks/${id}/`, payload).then((r) => r.data);

export const deleteTask = (id) =>
  client.delete(`/tasks/${id}/`).then((r) => r.data);

export const updateTaskProgress = (id, payload) =>
  client.patch(`/tasks/${id}/progress/`, payload).then((r) => r.data);
