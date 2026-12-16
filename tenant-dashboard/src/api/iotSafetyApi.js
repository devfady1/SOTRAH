import client, { extractList } from './client';

export const getTenantVests = (params = {}) =>
  client.get('/iot/vests/', { params }).then((r) => extractList(r.data, { strict: true }));

export const getTenantGateways = (params = {}) =>
  client.get('/iot/gateways/', { params }).then((r) => extractList(r.data, { strict: true }));

export const getSafetyAlerts = (params = {}) =>
  client.get('/iot/alerts/', { params }).then((r) => extractList(r.data, { strict: true }));

export const acknowledgeSafetyAlert = (id) =>
  client.post(`/iot/alerts/${id}/acknowledge/`).then((r) => r.data);

export const resolveSafetyAlert = (id, payload = { resolution_notes: '', is_false_alarm: false }) =>
  client.post(`/iot/alerts/${id}/resolve/`, payload).then((r) => r.data);

export const getWorkerTelemetryHistory = (workerId, params = {}) =>
  client.get(`/iot/workers/${workerId}/telemetry-history/`, { params }).then((r) => extractList(r.data, { strict: true }));

// FE-3: Vest assignment and QR binding
export const assignVestWorker = (vestId, workerId) =>
  client.post(`/iot/vests/${vestId}/assign-worker/`, { worker_id: workerId }).then((r) => r.data);

export const bindVestQR = (serialNumber, workerId) =>
  client.post('/iot/vests/bind-qr/', { serial_number: serialNumber.trim(), worker_id: workerId }).then((r) => r.data);

// FE-3: Emergency broadcast. The response does not confirm device delivery.
export const sendEmergencyBroadcast = (payload) =>
  client.post('/iot/emergency-broadcast/', payload).then((r) => r.data);

// FE-3: Organization-wide safety thresholds.
export const getVitalThresholds = () =>
  client.get('/iot/thresholds/').then((r) => r.data);
export const updateVitalThresholds = (payload) =>
  client.patch('/iot/thresholds/', payload).then((r) => r.data);
