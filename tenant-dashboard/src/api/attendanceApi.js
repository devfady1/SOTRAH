import client, { extractList } from './client';

export const getAttendanceLogs = (params = {}) =>
  client.get('/attendance/logs/', { params }).then((r) => extractList(r.data));

export const getMyAttendanceSummary = (params = {}) =>
  client.get('/attendance/my-summary/', { params }).then((r) => r.data);
