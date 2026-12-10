import React from 'react';
import { Navigate, Outlet } from 'react-router-dom';
import { ShieldAlert, Smartphone, Building2, LogOut } from 'lucide-react';
import { useAuth, validateTenantWebUser } from '../../context/AuthContext';
import { canAccess } from '../../utils/rbac';

export default function ProtectedTenantRoute({ featureKey = null }) {
  const { user, loading, logout } = useAuth();

  if (loading) {
    return (
      <div
        style={{
          minHeight: '100vh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: 'var(--bg-obsidian)',
          color: 'var(--text-secondary)',
          fontSize: 15,
        }}
      >
        جاري التحقق من صلاحيات المنشأة...
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  const blockReason = validateTenantWebUser(user);
  if (blockReason) {
    const isSuper = user.role === 'SUPER_ADMIN';
    const Icon = isSuper ? ShieldAlert : user.organization?.id ? Smartphone : Building2;
    return (
      <div
        style={{
          minHeight: '100vh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: 'var(--bg-obsidian)',
          padding: 24,
        }}
      >
        <div className="card" style={{ maxWidth: 480, textAlign: 'center', padding: 36 }}>
          <div
            style={{
              width: 64,
              height: 64,
              borderRadius: '50%',
              background: 'rgba(239, 68, 68, 0.14)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              margin: '0 auto 18px',
            }}
          >
            <Icon size={30} color="var(--sotrah-red)" />
          </div>
          <h2 style={{ fontSize: 19, fontWeight: 700, marginBottom: 10 }}>وصول غير مصرح به</h2>
          <p style={{ fontSize: 14, color: 'var(--text-secondary)', lineHeight: 1.7, marginBottom: 24 }}>
            {blockReason}
          </p>
          <button
            className="btn btn-primary"
            onClick={() => {
              logout();
              window.location.href = '/login';
            }}
          >
            <LogOut size={15} /> تسجيل الخروج والعودة للدخول
          </button>
        </div>
      </div>
    );
  }

  if (featureKey && !canAccess(user.role, featureKey)) {
    return (
      <div className="card" style={{ maxWidth: 520, margin: '60px auto', textAlign: 'center', padding: 36 }}>
        <ShieldAlert size={36} color="var(--sotrah-amber)" style={{ margin: '0 auto 14px' }} />
        <h2 style={{ fontSize: 18, fontWeight: 700, marginBottom: 8 }}>
          هذا القسم غير متاح لدورك الوظيفي
        </h2>
        <p style={{ fontSize: 13.5, color: 'var(--text-secondary)', marginBottom: 20 }}>
          لا يملك دورك الحالي صلاحية الوصول إلى هذه الشاشة حسب مصفوفة صلاحيات المنشأة.
        </p>
        <a href="/" className="btn btn-primary">
          العودة إلى النظرة العامة
        </a>
      </div>
    );
  }

  return <Outlet />;
}
