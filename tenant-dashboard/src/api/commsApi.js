import client, { extractList } from './client';

export const getWorkerNotes = (params = {}) =>
  client.get('/comms/notes/', { params }).then((r) => extractList(r.data, { strict: true }));

// Never forward arbitrary note fields: only status is mutable.
export const updateWorkerNoteStatus = (id, status) => {
  if (!['IN_REVIEW', 'RESOLVED'].includes(status)) {
    return Promise.reject(new Error('حالة البلاغ غير صالحة'));
  }
  return client.patch(`/comms/notes/${id}/`, { status }).then((r) => r.data);
};

export const getAnnouncements = (params = {}) =>
  client.get('/comms/announcements/', { params }).then((r) => extractList(r.data, { strict: true }));

export const createAnnouncement = (payload) =>
  client.post('/comms/announcements/', payload).then((r) => r.data);

export const getNotifications = (params = {}) =>
  client.get('/comms/notifications/', { params }).then((r) => extractList(r.data, { strict: true }));

export const NOTIFICATIONS_CHANGED_EVENT = 'sotrah:notifications-changed';
const notifyChanged = (data) => {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(NOTIFICATIONS_CHANGED_EVENT));
  return data;
};

export const markNotificationRead = (id) =>
  client.post(`/comms/notifications/${id}/read/`).then((r) => notifyChanged(r.data));

export const markAllNotificationsRead = () =>
  client.post('/comms/notifications/read-all/').then((r) => notifyChanged(r.data));

export const getCommsDepartments = (params = {}) =>
  client.get('/org/departments/', { params }).then((r) => extractList(r.data, { strict: true }));

export const getCommsSites = (params = {}) =>
  client.get('/org/sites/', { params }).then((r) => extractList(r.data, { strict: true }));

// Render only HTTP(S) attachments hosted by the configured backend.
export function noteImageUrl(value) {
  if (!value || typeof window === 'undefined') return null;
  try {
    const backend = new URL(client.defaults.baseURL || '/api/v1', window.location.origin);
    const url = new URL(value, backend.origin);
    if (!['http:', 'https:'].includes(url.protocol) || url.origin !== backend.origin) return null;
    return url.href;
  } catch {
    return null;
  }
}
