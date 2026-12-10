import client from './client';

export const fetchReportJson = (endpoint, params = {}) =>
  client.get(endpoint, { params: { ...params, format: 'json' } }).then((r) => r.data);
