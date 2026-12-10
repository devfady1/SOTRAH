import client, { extractList } from './client';

// Financial Adjustments (/api/v1/payroll/adjustments/)
export const getAdjustments = (params = {}) =>
  client.get('/payroll/adjustments/', { params }).then((r) => extractList(r.data));

export const createAdjustment = (payload) =>
  client.post('/payroll/adjustments/', payload).then((r) => r.data);

export const updateAdjustment = (id, payload) =>
  client.patch(`/payroll/adjustments/${id}/`, payload).then((r) => r.data);

export const deleteAdjustment = (id) =>
  client.delete(`/payroll/adjustments/${id}/`).then((r) => r.data);

// Monthly Payroll & Closing (/api/v1/payroll/monthly/...)
export const getMonthlyPayroll = (params = {}) =>
  client.get('/payroll/monthly/', { params }).then((r) => r.data);

export const generateMonthlyPayroll = (month, year) =>
  client.post('/payroll/monthly/generate/', { month, year }).then((r) => r.data);

export const getClosingPreview = (month, year) =>
  client.get('/payroll/closing-preview/', { params: { month, year } }).then((r) => r.data);

export const closeMonthlyPayroll = (month, year) =>
  client.post('/payroll/monthly/close/', { month, year }).then((r) => r.data);
