import React, { useEffect, useMemo, useState } from 'react';
import { HeartPulse, Wind, Thermometer, Battery, Navigation, RefreshCw, CheckCircle2 } from 'lucide-react';
import { ResponsiveContainer, LineChart, Line, XAxis, YAxis, Tooltip } from 'recharts';
import { getWorkerTelemetryHistory } from '../../api/iotSafetyApi';
import { formatApiError } from '../../api/client';
import StatusBadge from '../common/StatusBadge';

// A display freshness policy, not proof of hardware connectivity.
export const FRESH_MS = 30000;
export function pointToLatLng(point) {
  const c = point?.coordinates;
  if (point?.type !== 'Point' || !Array.isArray(c) || c.length < 2) return null;
  const [lng, lat] = c;
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  return [lat, lng];
}
export function isFresh(timestamp, now) {
  const age = now - Date.parse(timestamp);
  return Number.isFinite(age) && age >= -5000 && age <= FRESH_MS;
}
// Keep the active alert lifecycle separate from the last reported device state.
export function workerAlertState(alerts, workerId, semanticStatus, fresh) {
  const active = alerts.filter(a => ['OPEN', 'ACKNOWLEDGED'].includes(a.status)
    && String(a.worker_id || a.worker || '') === String(workerId));
  const critical = active.some(a => a.severity === 'CRITICAL');
  const warning = active.length > 0 && !critical;
  const markerState = critical ? 'RED' : warning ? 'YELLOW'
    : !fresh ? 'STALE' : semanticStatus === 'RED' ? 'YELLOW'
    : ['GREEN', 'YELLOW'].includes(semanticStatus) ? semanticStatus : 'UNKNOWN';
  return { active, critical, warning, markerState };
}

function numberOrNull(value) {
  if (value == null || value === '' || typeof value === 'boolean') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}
export function mergeTelemetryRows(...groups) {
  const byTime = new Map();
  for (const row of groups.flat()) {
    const time = Date.parse(row?.timestamp);
    if (!Number.isFinite(time)) continue;
    const heart_rate = numberOrNull(row.heart_rate), temp = numberOrNull(row.temp);
    if (heart_rate == null && temp == null) continue;
    // REST data can enrich a previously received WS reading (e.g. bp_est).
    const fields = Object.fromEntries(Object.entries(row).filter(([,v]) => v != null));
    byTime.set(time, {...byTime.get(time), ...fields, timestamp: new Date(time).toISOString()});
  }
  return [...byTime.entries()].sort((a,b) => a[0]-b[0]).slice(-20).map(([,row]) => ({...row, heart_rate:numberOrNull(row.heart_rate), temp:numberOrNull(row.temp)}));
}
const show = (value, suffix = '') => value == null || value === '' ? '—' : `${value}${suffix}`;
const dateText = (value) => Number.isFinite(Date.parse(value)) ? new Date(value).toLocaleString('ar-EG') : '—';
const clockText = (value) => Number.isFinite(Date.parse(value)) ? new Date(value).toLocaleTimeString('ar-EG') : '—';
const ACTIVITY = { ACTIVE:'نشط', RESTING:'راحة', FALL:'سقوط', IDLE:'خمول', WALKING:'مشي' };
const ALERT_NAMES = { MANUAL_SOS:'استغاثة يدوية', FALL_DETECTED:'رصد سقوط', HIGH_HR:'ارتفاع النبض', LOW_HR:'انخفاض النبض', HIGH_RR:'ارتفاع معدل التنفس', HIGH_TEMP:'ارتفاع الحرارة', LOW_BATTERY:'انخفاض البطارية' };

export function SafetyAlertCard({alert, canHandle, busy, onAck, onResolve, onSelectWorker}) {
  const a = alert;
  const active = ['OPEN','ACKNOWLEDGED'].includes(a.status);
  return <div style={{padding:12, background:'var(--bg-elevated)', border:`1px solid ${a.severity==='CRITICAL'?'rgba(239,68,68,.45)':'var(--border-subtle)'}`,borderRadius:8}}>
    <div style={{display:'flex',alignItems:'center',gap:6,flexWrap:'wrap',marginBottom:7}}>
      <strong style={{fontSize:13,flex:1}}>{a.worker_name || a.vest_serial || 'تنبيه سلامة'}</strong>
      <StatusBadge status={a.severity} label={a.severity==='WARNING'?'تحذير':a.severity==='CRITICAL'?'حرج':undefined}/>
      <StatusBadge status={a.status}/>
    </div>
    <div style={{fontSize:12, color:'var(--text-secondary)', marginBottom:8}}>{a.alert_type_display || ALERT_NAMES[a.alert_type] || a.alert_type} · {dateText(a.created_at)}</div>
    {a.acknowledged_at && <div style={{fontSize:11,marginBottom:6}}>وقت الاستلام: {dateText(a.acknowledged_at)}</div>}
    {a.response_time_sec != null && <div style={{fontSize:12,marginBottom:6}}>زمن الاستجابة المسجل: {a.response_time_sec} ثانية</div>}
    <div style={{display:'flex',gap:6,flexWrap:'wrap'}}>
      {onSelectWorker && (a.worker_id || a.worker) && <button type="button" className="btn btn-ghost btn-sm" onClick={()=>onSelectWorker(a.worker_id || a.worker,{worker_name:a.worker_name})}>عرض العامل</button>}
      {canHandle && active && <>
        {a.status==='OPEN' && <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={()=>onAck(a.id)}>استلام</button>}
        <button type="button" className="btn btn-success btn-sm" disabled={busy} onClick={()=>onResolve(a)}><CheckCircle2 size={12}/> إغلاق البلاغ</button>
      </>}
    </div>
  </div>;
}

function HistoryChart({rows, field, title, color, unit}) {
  if (!rows.some(row => row[field] != null)) return null;
  return <div style={{minWidth:0,marginTop:12}}>
    <h4 style={{fontSize:12,marginBottom:5}}>{title}</h4>
    <div dir="ltr" style={{height:145,width:'100%',minWidth:0}}>
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={rows} margin={{top:8,right:12,left:0,bottom:4}}>
          <XAxis dataKey="timestamp" tickFormatter={clockText} tick={{fontSize:10,fill:'#858a96'}} minTickGap={35}/>
          <YAxis width={40} tick={{fontSize:10,fill:'#858a96'}} domain={['auto','auto']}/>
          <Tooltip labelFormatter={dateText} formatter={v=>[`${v} ${unit}`,title]} contentStyle={{background:'#101218',border:'1px solid rgba(255,255,255,.12)'}}/>
          <Line type="linear" dataKey={field} stroke={color} strokeWidth={2} dot={{r:2}} isAnimationActive={false} connectNulls={false}/>
        </LineChart>
      </ResponsiveContainer>
    </div>
  </div>;
}

export default function WorkerLiveDrawer({workerId, workerName, live, alerts, alertReady, alertError, mapConnected, now, onClose, onFocus, canHandle, busy, onAck, onResolve}) {
  const [history,setHistory] = useState([]);
  const [loading,setLoading] = useState(true);
  const [error,setError] = useState('');
  const [refresh,setRefresh] = useState(0);
  // The parent keys this component by workerId. Ignore late responses on switch/unmount.
  useEffect(()=>{
    let disposed=false, running=false;
    const load=async()=>{
      if (disposed || running) return;
      running=true;
      try {
        const {items}=await getWorkerTelemetryHistory(workerId,{page:1});
        if (!disposed) {setHistory(prev=>mergeTelemetryRows(prev,items));setError('');}
      } catch(e) {if(!disposed)setError(formatApiError(e,'تعذر تحميل سجل القراءات.'));}
      finally {running=false;if(!disposed)setLoading(false);}
    };
    load();
    const timer=setInterval(load,15000);
    return ()=>{disposed=true;clearInterval(timer);};
  },[workerId,refresh]);
  // SOS frames contain no vitals; retain the actual telemetry timestamp, never fabricate a new sample.
  const telemetryTimestamp=live?.telemetryTimestamp;
  const liveSample=useMemo(()=>telemetryTimestamp ? {timestamp:telemetryTimestamp, heart_rate:live.heart_rate, respiration_rate:live.respiration_rate,temp:live.temp,battery:live.battery,activity_state:live.activity_state,vest_serial:live.serial_number} : null,[telemetryTimestamp,live?.heart_rate,live?.respiration_rate,live?.temp,live?.battery,live?.activity_state,live?.serial_number]);
  useEffect(()=>{if(liveSample)setHistory(prev=>mergeTelemetryRows(prev,[liveSample]));},[liveSample]);
  const rows=useMemo(()=>mergeTelemetryRows(history,liveSample?[liveSample]:[]),[history,liveSample]);
  const latest=rows.at(-1);
  const liveLatest=Boolean(telemetryTimestamp && latest && Date.parse(latest.timestamp)===Date.parse(telemetryTimestamp));
  const fresh=mapConnected && liveLatest && isFresh(telemetryTimestamp,now);
  const useLiveGPS=Boolean(live && (!latest || Date.parse(live.timestamp)>=Date.parse(latest.timestamp)));
  const gps=useLiveGPS?pointToLatLng(live.location):pointToLatLng(latest?.location);
  const gpsTime=useLiveGPS?live.timestamp:latest?.timestamp;
  const readingState=live?.semantic_status;
  const {active:workerAlerts, critical:urgent, warning}=workerAlertState(alerts,workerId,readingState,fresh);
  const alertListUncertain=!alertReady || Boolean(alertError);
  return <section className="card" style={{borderColor:'rgba(56,189,248,.35)',minWidth:0}} aria-label="تفاصيل العامل">
    <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:8,marginBottom:10}}>
      <div style={{minWidth:0}}><h3 style={{fontSize:15,fontWeight:700}}>{live?.worker_name || workerName || 'بيانات العامل'}</h3><div className="mono" style={{fontSize:11,color:'var(--text-muted)'}}>{live?.serial_number || latest?.vest_serial || '—'}</div></div>
      <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>إغلاق</button>
    </div>
    <div style={{display:'flex',flexWrap:'wrap',gap:6,marginBottom:10}}>
      <span className={`badge ${fresh?'badge-green':'badge-gray'}`}>{fresh?'قراءة لحظية حديثة':latest?'آخر قراءة معروفة':'لا توجد قراءة'}</span>
      {urgent ? <span className="badge badge-red">تنبيه حرج نشط</span>
        : warning ? <span className="badge badge-amber">تنبيه نشط</span>
        : <span className="badge badge-gray">{alertListUncertain?'حالة التنبيهات غير مؤكدة':'لا توجد تنبيهات نشطة مسجلة'}</span>}
      {readingState && <span className="badge badge-gray">{readingState==='RED'?'آخر حالة مُبلغة: طوارئ':readingState==='GREEN'?'آخر حالة مُبلغة: طبيعية':readingState==='YELLOW'?'آخر حالة مُبلغة: تحذير':'آخر حالة مُبلغة: '+readingState}</span>}
    </div>
    {readingState && <div style={{fontSize:11,color:'var(--text-muted)',marginBottom:6}}>وقت آخر حالة مُبلغة: {dateText(live?.timestamp)}</div>}
    {!urgent && readingState==='RED' && <div style={{fontSize:12,color:'var(--text-secondary)',marginBottom:8}}>آخر حالة مُبلغة كانت طوارئ. إغلاق البلاغ لا يؤكد زوال الخطر؛ انتظر قراءة جديدة وتحقق من سلامة العامل.</div>}
    <div style={{fontSize:11,color:'var(--text-secondary)',marginBottom:10}}>وقت آخر قراءة: {dateText(latest?.timestamp)}</div>
    <div className="grid-2" style={{gap:8}}>
      {[[HeartPulse,'نبض القلب',show(latest?.heart_rate,' BPM'),'#ff5d1a'],[Wind,'التنفس',show(latest?.respiration_rate,' /د'),'#38bdf8'],[Thermometer,'الحرارة',show(latest?.temp,' °C'),'#f59e0b'],[Battery,'البطارية',show(latest?.battery,'%'),'#10b981']].map(([Icon,label,value,color])=><div key={label} style={{padding:9,minWidth:0,border:'1px solid var(--border-subtle)',borderRadius:8,background:'var(--bg-elevated)'}}><div style={{display:'flex',gap:5,fontSize:11,color:'var(--text-secondary)',alignItems:'center'}}><Icon size={14} color={color}/>{label}</div><strong dir="ltr" style={{display:'block',fontSize:17,marginTop:3,textAlign:'right'}}>{value}</strong></div>)}
    </div>
    <div style={{fontSize:12,marginTop:12,lineHeight:1.8}}>
      <div>النشاط: {ACTIVITY[latest?.activity_state] || latest?.activity_state || '—'}</div>
      <div>ضغط الدم التقديري (السجل): {show(latest?.bp_est)}</div>
      <div>GPS: <span dir="ltr" className="mono">{gps?`${gps[0].toFixed(6)}, ${gps[1].toFixed(6)}`:'—'}</span></div>
      {gps && <><div style={{fontSize:11,color:'var(--text-muted)'}}>وقت الموقع: {dateText(gpsTime)}</div><button type="button" className="btn btn-ghost btn-sm" onClick={()=>onFocus(gps)}><Navigation size={13}/> عرض الموقع المعروف</button></>}
    </div>
    <div style={{marginTop:14,display:'flex',justifyContent:'space-between',alignItems:'center',gap:6}}><strong style={{fontSize:13}}>آخر {rows.length} قراءة (حتى 20)</strong><button type="button" className="btn btn-ghost btn-sm" onClick={()=>{setLoading(true);setRefresh(v=>v+1);}}><RefreshCw size={12}/> تحديث السجل</button></div>
    {loading && <div style={{fontSize:12}}>جاري تحميل السجل…</div>}
    {error && <div className="alert-box alert-warning">{error}</div>}
    {!loading && !error && !rows.length && <div style={{fontSize:12,color:'var(--text-muted)'}}>لا توجد قراءات محفوظة.</div>}
    <HistoryChart rows={rows} field="heart_rate" title="نبض القلب" color="#ff5d1a" unit="BPM"/>
    <HistoryChart rows={rows} field="temp" title="درجة الحرارة" color="#38bdf8" unit="°C"/>
    <div style={{marginTop:14}}><strong style={{fontSize:13}}>تنبيهات العامل النشطة ({workerAlerts.length})</strong>
      {workerAlerts.length===0?<div style={{fontSize:12,color:'var(--text-muted)',marginTop:6}}>{alertListUncertain?'تعذر تأكيد حالة التنبيهات الحالية.':'لا توجد تنبيهات في القائمة الحالية.'}</div>:<div style={{display:'grid',gap:8,marginTop:8}}>{workerAlerts.map(a=><SafetyAlertCard key={a.id} alert={a} canHandle={canHandle} busy={busy} onAck={onAck} onResolve={onResolve}/>)}</div>}
    </div>
  </section>;
}
