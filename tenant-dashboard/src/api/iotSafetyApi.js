import client, { extractList } from './client';

export const getTenantVests = (params = {}) =>
  client.get('/iot/vests/', { params }).then((r) => extractList(r.data));

export const getTenantGateways = (params = {}) =>
  client.get('/iot/gateways/', { params }).then((r) => extractList(r.data));

export const getSafetyAlerts = (params = {}) =>
  client.get('/iot/alerts/', { params }).then((r) => extractList(r.data));

export const acknowledgeSafetyAlert = (id) =>
  client.post(`/iot/alerts/${id}/acknowledge/`).then((r) => r.data);

export const resolveSafetyAlert = (id, payload = { resolution_notes: '', is_false_alarm: false }) =>
  client.post(`/iot/alerts/${id}/resolve/`, payload).then((r) => r.data);

export const getWorkerTelemetryHistory = (workerId, params = {}) =>
  client.get(`/iot/workers/${workerId}/telemetry-history/`, { params }).then((r) => extractList(r.data));
