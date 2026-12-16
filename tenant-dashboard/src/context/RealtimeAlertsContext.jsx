import React, { createContext, useContext, useEffect, useRef, useState, useCallback } from 'react';
import { useAuth } from './AuthContext';
import { canAccess } from '../utils/rbac';
import { createRealtimeSocket, createSiren } from '../api/wsClient';
import { getSafetyAlerts } from '../api/iotSafetyApi';
import { getNotifications, markNotificationRead, markAllNotificationsRead, NOTIFICATIONS_CHANGED_EVENT } from '../api/commsApi';
import { useToast } from '../components/common/Toast';

const Context = createContext(null);
const active = (a) => ['OPEN', 'ACKNOWLEDGED'].includes(a?.status);
const critical = (a) => active(a) && a.severity === 'CRITICAL';
async function allPages(fetchPage, params) {
  const rows = new Map();
  for (let page = 1; page <= 200; page++) {
    const {items, count} = await fetchPage({...params, page});
    if (!Array.isArray(items) || !Number.isSafeInteger(count) || count < 0 || items.some(item => typeof item?.id !== 'string' || !item.id)) throw new Error('Invalid list');
    let added = 0;
    for (const item of items) if (item?.id && !rows.has(item.id)) { rows.set(item.id, item); added++; }
    if (rows.size >= count) return [...rows.values()];
    if (!added) throw new Error('Pagination stalled');
  }
  throw new Error('Pagination limit');
}

export function RealtimeAlertsProvider({ children }) {
  const { user, orgId, normalizedRole, loading } = useAuth();
  // Remount state and descendants on identity/tenant/role changes, including logout.
  const key = !loading && user && orgId ? `${orgId}:${user.id}:${normalizedRole}` : 'signed-out';
  return <RealtimeSession key={key} orgId={key === 'signed-out' ? null : orgId} role={normalizedRole}>{children}</RealtimeSession>;
}

function RealtimeSession({children, orgId, role}) {
  const {showToast} = useToast();
  const mapAllowed = canAccess(role, 'liveMap');
  const enabled = Boolean(orgId && canAccess(role, 'comms'));
  const [livePositions, setLivePositions] = useState({});
  const [alerts, setAlerts] = useState([]);
  const [mapStatus, setMapStatus] = useState('disconnected');
  const [alertStatus, setAlertStatus] = useState('disconnected');
  const [alertError, setAlertError] = useState('');
  const [alertReady, setAlertReady] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(null);
  const [notificationError, setNotificationError] = useState('');
  const [soundEnabled, setSoundEnabled] = useState(false);
  const [soundError, setSoundError] = useState('');
  const mounted = useRef(false), siren = useRef(null), soundRef = useRef(false);
  const alertRequest = useRef(0), notificationRequest = useRef(0), revision = useRef(0);
  const changes = useRef(new Map()), seen = useRef(new Set());
  const alertsRef = useRef([]);
  const baselineReady = useRef(false), announced = useRef(new Set());
  const storeAlerts = useCallback((next) => { alertsRef.current = next; setAlerts(next); }, []);

  // REST polling and WebSocket delivery may arrive in either order. Announce
  // each new OPEN critical alert once; never replay closed or acknowledged alerts.
  const announceCritical = useCallback((alert) => {
    if (!critical(alert) || alert.status !== 'OPEN' || announced.current.has(alert.id)) return;
    announced.current.add(alert.id);
    if (soundRef.current) siren.current?.play();
    showToast('تنبيه سلامة حرج جديد — راجع شريط الطوارئ.', 'error', 7000);
  }, [showToast]);

  const refreshAlerts = useCallback(async () => {
    if (!enabled || !mounted.current) return;
    const request = ++alertRequest.current, begin = revision.current;
    try {
      const [open, acknowledged] = await Promise.all([
        allPages(getSafetyAlerts, {status:'OPEN'}), allPages(getSafetyAlerts, {status:'ACKNOWLEDGED'}),
      ]);
      if (!mounted.current || request !== alertRequest.current) return;
      if (open.some(a => a.status !== 'OPEN') || acknowledged.some(a => a.status !== 'ACKNOWLEDGED')) throw new Error('Invalid alert status');
      const merged = new Map([...open, ...acknowledged].map(a => [a.id,a]));
      for (const [id, change] of changes.current) {
        if (change.revision > begin) { if (active(change.alert)) merged.set(id, change.alert); else merged.delete(id); }
        else changes.current.delete(id);
      }
      for (const [id, alert] of merged) {
        if (baselineReady.current && !seen.current.has(id)) announceCritical(alert);
        seen.current.add(id);
      }
      baselineReady.current = true;
      storeAlerts([...merged.values()].sort((a,b) => Date.parse(b.created_at)-Date.parse(a.created_at)));
      setAlertReady(true); setAlertError('');
    } catch { if (mounted.current && request === alertRequest.current) setAlertError('تعذر تحديث التنبيهات؛ القائمة قد تكون غير محدثة.'); }
  }, [enabled, storeAlerts, announceCritical]);

  const refreshNotifications = useCallback(async () => {
    if (!enabled || !mounted.current) return;
    const request = ++notificationRequest.current;
    try {
      const {items,count} = await getNotifications({unread_only:true});
      if (!mounted.current || request !== notificationRequest.current) return;
      setNotifications(items); setUnreadCount(count); setNotificationError('');
    } catch { if (mounted.current && request === notificationRequest.current) setNotificationError('تعذر تحديث الإشعارات.'); }
  }, [enabled]);

  const applyAlert = useCallback((alert) => {
    if (!mounted.current || !alert?.id) return;
    const previous = alertsRef.current.find(a => a.id === alert.id);
    const next = {...previous,...alert};
    seen.current.add(next.id);
    changes.current.set(next.id,{revision:++revision.current,alert:next});
    const others = alertsRef.current.filter(a => a.id !== next.id);
    storeAlerts(active(next) ? [next,...others] : others);
  }, [storeAlerts]);

  useEffect(() => {
    mounted.current = true; siren.current = createSiren();
    if (!enabled) return () => { mounted.current = false; siren.current?.dispose(); };
    const stopAlerts = createRealtimeSocket({orgId,channel:'alerts',onStatus:s => {
      setAlertStatus(s); if (s === 'connected') { refreshAlerts(); refreshNotifications(); }
    },onEvent: alert => {
      if (typeof alert.id !== 'string' || !alert.id || !active(alert)) return;
      if (seen.current.has(alert.id)) {
        // A snapshot may already contain the alert (including the first snapshot).
        // Use its current status, not a delayed OPEN event that could reopen it.
        const existing = alertsRef.current.find(a => a.id === alert.id);
        if (existing) announceCritical(existing);
        return;
      }
      seen.current.add(alert.id); applyAlert(alert);
      announceCritical(alert);
      refreshNotifications();
    }});
    const stopMap = mapAllowed ? createRealtimeSocket({orgId,channel:'live-map',onStatus:setMapStatus,onEvent: data => {
      if (typeof data.worker_id !== 'string' || !data.worker_id || !Number.isFinite(Date.parse(data.timestamp))) return;
      setLivePositions(prev => {
        const old = prev[data.worker_id];
        if (old && Date.parse(old.timestamp) > Date.parse(data.timestamp)) return prev;
        const next = {...prev};
        // A vest reassigned to another worker must not retain the old marker.
        if (data.vest_id) for (const [id, pos] of Object.entries(next)) if (id !== data.worker_id && pos.vest_id === data.vest_id) delete next[id];
        next[data.worker_id] = {...old,...data,receivedAt:Date.now(), telemetryTimestamp: data.heart_rate != null ? data.timestamp : old?.telemetryTimestamp};
        return next;
      });
    }}) : () => {};
    refreshAlerts(); refreshNotifications();
    const tick = () => { refreshAlerts(); refreshNotifications(); };
    const interval = setInterval(tick, 15000);
    const focus = () => { if (!document.hidden) tick(); };
    window.addEventListener(NOTIFICATIONS_CHANGED_EVENT, refreshNotifications);
    document.addEventListener('visibilitychange', focus);
    return () => {
      mounted.current = false; ++alertRequest.current; ++notificationRequest.current;
      stopAlerts(); stopMap(); clearInterval(interval);
      window.removeEventListener(NOTIFICATIONS_CHANGED_EVENT, refreshNotifications);
      document.removeEventListener('visibilitychange', focus);
      siren.current?.dispose(); soundRef.current = false;
    };
  }, [orgId, enabled, mapAllowed, applyAlert, refreshAlerts, refreshNotifications, announceCritical]);

  const toggleSound = async () => {
    if (soundRef.current) { soundRef.current = false; setSoundEnabled(false); siren.current?.stop(); return; }
    const current = siren.current;
    const ok = await current?.enable();
    if (!mounted.current || siren.current !== current) return;
    soundRef.current = Boolean(ok); setSoundEnabled(Boolean(ok));
    setSoundError(ok ? '' : 'تعذر تشغيل الصوت؛ تحقق من سماح المتصفح بالصوت.');
    if (ok && alertsRef.current.some(a => a.status === 'OPEN' && critical(a))) current.play();
  };
  const readNotification = async id => { await markNotificationRead(id); await refreshNotifications(); };
  const readAllNotifications = async () => { await markAllNotificationsRead(); await refreshNotifications(); };
  return <Context.Provider value={{livePositions, alerts, criticalAlerts:alerts.filter(critical), mapStatus, alertStatus,
    alertError, alertReady, refreshAlerts, applyAlert, notifications, unreadCount, notificationError, refreshNotifications,
    readNotification, readAllNotifications, soundEnabled, soundError, toggleSound}}>{children}</Context.Provider>;
}
export function useRealtimeAlerts() {
  const context = useContext(Context);
  if (!context) throw new Error('RealtimeAlertsProvider is missing');
  return context;
}
