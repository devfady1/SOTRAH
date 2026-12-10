import React from 'react';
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
} from 'lucide-react';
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
            {/* Topbar Notification Bell slot (wired live by FE-3) */}
            <NavLink
              to="/comms"
              title="مركز البلاغات والإشعارات (FE-3)"
              className="btn btn-ghost btn-sm"
              style={{ position: 'relative', padding: '6px 10px' }}
            >
              <Bell size={16} />
            </NavLink>
            <span className="mono" style={{ fontSize: 12, color: 'var(--text-muted)' }}>
              {normalizeRole(user?.role)}
            </span>
          </div>
        </header>

        <main className="page-content">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
