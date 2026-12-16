import React, { useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  Map,
  Radio,
  Users,
  Building2,
  CalendarClock,
  Clock,
  ClipboardCheck,
  Wallet,
  MessageSquareWarning,
  FileSpreadsheet,
  Settings,
  LogOut,
  Bell,
  Volume2,
  VolumeX,
  ShieldAlert,
} from 'lucide-react';
import { useRealtimeAlerts } from '../../context/RealtimeAlertsContext';
import { formatApiError } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { canAccess, normalizeRole, ROLE_LABELS, ROLE_BADGE_COLORS } from '../../utils/rbac';

const NAV_GROUPS = [
  {
    title: 'النطاق الأساسي (FE-1)',
    items: [
      { to: '/', label: 'نظرة عامة', icon: LayoutDashboard, featureKey: 'overview', exact: true },
      { to: '/org-structure', label: 'الأقسام والمواقع والـ Geofence', icon: Building2, featureKey: 'orgStructure' },
      { to: '/workforce', label: 'القوى العاملة والملف 360°', icon: Users, featureKey: 'workforce' },
    ],
  },
  {
    title: 'الموارد البشرية والرواتب (FE-2)',
    items: [
      { to: '/schedules', label: 'بناء الشيفتات والنقل', icon: CalendarClock, featureKey: 'schedules' },
      { to: '/attendance', label: 'الحضور وساعات العمل', icon: Clock, featureKey: 'attendance' },
      { to: '/payroll', label: 'الرواتب والإغلاق الشهري', icon: Wallet, featureKey: 'payroll' },
      { to: '/reports', label: 'التقارير والتصدير', icon: FileSpreadsheet, featureKey: 'reports' },
    ],
  },
  {
    title: 'السلامة والعمليات',
    items: [
      { to: '/live-map', label: 'الخريطة الحية والطوارئ', icon: Map, featureKey: 'liveMap' },
      { to: '/fleet', label: 'السترات الذكية والبوابات', icon: Radio, featureKey: 'fleet', badge: 'FE-3' },
      { to: '/requests-tasks', label: 'الطلبات والمهام', icon: ClipboardCheck, featureKey: 'requestsTasks', badge: 'FE-3' },
      { to: '/comms', label: 'البلاغات والتعميمات والـ SOS', icon: MessageSquareWarning, featureKey: 'comms', badge: 'FE-3' },
      { to: '/settings', label: 'المديرون والتدقيق والحدود', icon: Settings, featureKey: 'settings', badge: 'FE-3' },
    ],
  },
];

export default function TenantLayout() {
  const { user, normalizedRole, organization, logout } = useAuth();
  const navigate = useNavigate();
  const rt = useRealtimeAlerts();
  const [bellOpen, setBellOpen] = useState(false);
  const [bellBusy, setBellBusy] = useState(false);
  const [bellError, setBellError] = useState('');
  const runNotification = async (action) => {
    setBellBusy(true); setBellError('');
    try { await action(); } catch (err) { setBellError(formatApiError(err)); }
    finally { setBellBusy(false); }
  };

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  const roleLabel = ROLE_LABELS[normalizedRole] || user?.role_display || normalizedRole;
  const roleBadgeCls = ROLE_BADGE_COLORS[normalizedRole] || 'badge-gray';

  return (
    <div className="layout">
      {/* Dynamic RBAC Sidebar */}
      <aside className="sidebar">
        <div className="sidebar-logo">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div
              style={{
                width: 34,
                height: 34,
                borderRadius: 8,
                background: 'rgba(255, 93, 26, 0.14)',
                border: '1px solid rgba(255, 93, 26, 0.35)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                padding: 4,
                flexShrink: 0,
              }}
            >
              <img src="/assets/logo.png" alt="Sotrah" style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
            </div>
            <div style={{ minWidth: 0 }}>
              <h2>سُترة · SOTRAH</h2>
              <span style={{ display: 'block', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {organization?.name || 'لوحة إدارة المنشأة'}
              </span>
            </div>
          </div>
        </div>

        <nav className="nav-items">
          {NAV_GROUPS.map((group) => {
            const visibleItems = group.items.filter((item) => canAccess(user?.role, item.featureKey));
            if (visibleItems.length === 0) return null;

            return (
              <div key={group.title}>
                <div className="nav-section-label">{group.title}</div>
                {visibleItems.map((item) => {
                  const Icon = item.icon;
                  return (
                    <NavLink
                      key={item.to}
                      to={item.to}
                      end={Boolean(item.exact)}
                      className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
                    >
                      <span className="nav-item-main">
                        <Icon size={17} />
                        <span>{item.label}</span>
                      </span>
                      {item.badge && (
                        <span
                          className="mono"
                          style={{
                            fontSize: 10,
                            padding: '1px 6px',
                            borderRadius: 6,
                            background: 'rgba(255,255,255,0.06)',
                            color: 'var(--text-muted)',
                          }}
                        >
                          {item.badge}
                        </span>
                      )}
                    </NavLink>
                  );
                })}
              </div>
            );
          })}
        </nav>

        <div style={{ padding: '14px 20px', borderTop: '1px solid var(--border-subtle)' }}>
          <div style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--text-primary)', marginBottom: 4 }}>
            {user?.full_name || `${user?.first_name || ''} ${user?.last_name || ''}`.trim() || user?.email}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 12 }}>
            <span className={`badge ${roleBadgeCls}`}>{roleLabel}</span>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="btn btn-danger btn-sm"
            style={{ width: '100%' }}
          >
            <LogOut size={14} />
            <span>تسجيل الخروج</span>
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="main-area">
        <header className="topbar">
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <span style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--text-primary)' }}>
              {organization?.name}
            </span>
            {organization?.industry_display && (
              <span className="badge badge-cyan">{organization.industry_display}</span>
            )}
            {organization?.subscription_tier_display && (
              <span className="badge badge-gray">{organization.subscription_tier_display}</span>
            )}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <button type="button" className="btn btn-ghost btn-sm" onClick={rt.toggleSound}
              aria-pressed={rt.soundEnabled} title={rt.soundEnabled ? 'كتم صوت الطوارئ' : 'تفعيل صوت الطوارئ'}>
              {rt.soundEnabled ? <Volume2 size={16}/> : <VolumeX size={16}/>}
              <span>{rt.soundEnabled ? 'الصوت مفعّل' : 'تفعيل الصوت'}</span>
            </button>
            <div style={{position:'relative'}}>
              <button type="button" className="btn btn-ghost btn-sm" aria-expanded={bellOpen}
                aria-label={`الإشعارات غير المقروءة: ${rt.unreadCount ?? 'غير معلوم'}`}
                onClick={() => { setBellOpen(v => !v); if (!bellOpen) rt.refreshNotifications(); }}>
                <Bell size={16}/><span className={`badge ${rt.unreadCount > 0 ? 'badge-red' : 'badge-gray'}`}>{rt.unreadCount == null ? '—' : rt.unreadCount > 99 ? '99+' : rt.unreadCount}</span>
              </button>
              {bellOpen && <section aria-label="الإشعارات" className="card" style={{position:'absolute',insetInlineEnd:0,top:'calc(100% + 8px)',width:'min(340px, 85vw)',zIndex:2000,boxShadow:'0 8px 24px #0008'}}>
                <div style={{display:'flex',justifyContent:'space-between',gap:8,alignItems:'center',marginBottom:10}}>
                  <strong>الإشعارات غير المقروءة</strong><button className="btn btn-ghost btn-sm" onClick={()=>setBellOpen(false)}>إغلاق</button>
                </div>
                {(bellError || rt.notificationError) && <div className="alert-box alert-error" role="alert">{bellError || rt.notificationError}</div>}
                <div style={{maxHeight:300,overflowY:'auto'}}>
                  {rt.notifications.map(n => <div key={n.id} style={{padding:'10px 0',borderBottom:'1px solid var(--border-subtle)'}}>
                    <strong>{n.title}</strong><p style={{fontSize:12,whiteSpace:'pre-wrap'}}>{n.message || n.body || n.content || ''}</p>
                    <button className="btn btn-ghost btn-sm" disabled={bellBusy} onClick={()=>runNotification(()=>rt.readNotification(n.id))}>تعليم كمقروء</button>
                  </div>)}
                  {rt.unreadCount === 0 && !rt.notificationError && <p>لا توجد إشعارات غير مقروءة.</p>}
                  {rt.unreadCount == null && !rt.notificationError && <p>جاري التحميل...</p>}
                </div>
                <div style={{display:'flex',gap:6,flexWrap:'wrap',marginTop:10}}>
                  <button className="btn btn-primary btn-sm" disabled={bellBusy || !(rt.unreadCount > 0)} onClick={()=>runNotification(rt.readAllNotifications)}>قراءة الكل</button>
                  <NavLink className="btn btn-ghost btn-sm" to="/comms" onClick={()=>setBellOpen(false)}>مركز الإشعارات</NavLink>
                </div>
              </section>}
            </div>
            <span className="mono" style={{ fontSize: 12, color: 'var(--text-muted)' }}>
              {normalizeRole(user?.role)}
            </span>
          </div>
        </header>

        <style>{`@keyframes sotrah-sos-pulse { 0%,100% { background-color:#3b1519; } 50% { background-color:#651b22; } } .sotrah-sos-banner { animation:sotrah-sos-pulse 1.4s ease-in-out infinite; } @media(prefers-reduced-motion:reduce) { .sotrah-sos-banner { animation:none; } }`}</style>
        {rt.criticalAlerts.length > 0 && <div role="alert" className="sotrah-sos-banner" style={{background:'#3b1519',border:'1px solid #ef4444',padding:'12px 16px',margin:'10px 16px 0',borderRadius:8,display:'flex',gap:12,alignItems:'center',flexWrap:'wrap'}}>
          <ShieldAlert size={24} color="#fca5a5"/>
          <div style={{flex:1,color:'#fecaca'}}><strong>طوارئ السلامة — {rt.criticalAlerts.length} تنبيه حرج نشط</strong>
            {canAccess(user?.role,'liveMap') && <div>{rt.criticalAlerts[0].worker_name || rt.criticalAlerts[0].vest_serial || 'تنبيه سلامة'} — {rt.criticalAlerts[0].status === 'OPEN' ? 'بانتظار الاستلام' : 'قيد المعالجة'}</div>}
            {!rt.soundEnabled && <div style={{fontSize:12}}>الصوت غير مفعّل؛ اضغط تفعيل الصوت.</div>}
          </div>
          {canAccess(user?.role,'liveMap') && <NavLink to="/live-map" className="btn btn-danger btn-sm">عرض الخريطة</NavLink>}
        </div>}
        {rt.alertError && <div className="alert-box alert-warning" style={{margin:'10px 16px 0'}}>{rt.alertError}</div>}
        {rt.alertStatus !== 'connected' && <div style={{margin:'8px 16px',fontSize:12,color:'var(--text-secondary)'}}>الاتصال اللحظي للتنبيهات غير متصل — يتم التحديث عبر API دوريًا.</div>}
        {rt.soundError && <div className="alert-box alert-warning" style={{margin:'10px 16px 0'}}>{rt.soundError}</div>}
        <main className="page-content">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
