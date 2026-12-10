import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { getMe } from '../api/authApi';
import { ALLOWED_WEB_ROLES, normalizeRole } from '../utils/rbac';

const AuthContext = createContext(null);

export const validateTenantWebUser = (userData) => {
  if (!userData) return 'تعذر قراءة بيانات المستخدم.';
  if (userData.role === 'SUPER_ADMIN') {
    return 'هذه اللوحة مخصصة للشركات والمنشآت — يرجى الدخول عبر لوحة مالك المنصة (Owner Dashboard).';
  }
  const norm = normalizeRole(userData.role);
  if (norm === 'WORKER') {
    return 'حساب العامل الميداني مخصص لتطبيق الهاتف المحمول (Sotrah Flutter App).';
  }
  if (!ALLOWED_WEB_ROLES.has(norm)) {
    return 'هذا الدور الوظيفي غير مخول لدخول لوحة تحكم المنشأة.';
  }
  if (!userData.organization?.id) {
    return 'الحساب غير مرتبط بأي منشأة نشطة، يرجى مراجعة مالك النظام.';
  }
  return null;
};

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [authBlockReason, setAuthBlockReason] = useState('');

  const logout = useCallback(() => {
    localStorage.removeItem('access_token');
    localStorage.removeItem('refresh_token');
    setUser(null);
  }, []);

  useEffect(() => {
    const token = localStorage.getItem('access_token');
    if (!token) {
      setLoading(false);
      return;
    }

    getMe()
      .then((res) => {
        const userData = res.data?.user || res.data;
        const blockError = validateTenantWebUser(userData);
        if (blockError) {
          setAuthBlockReason(blockError);
          logout();
        } else {
          setAuthBlockReason('');
          setUser(userData);
        }
      })
      .catch(() => {
        logout();
      })
      .finally(() => {
        setLoading(false);
      });
  }, [logout]);

  const login = (tokens, userData) => {
    const blockError = validateTenantWebUser(userData);
    if (blockError) {
      throw new Error(blockError);
    }
    localStorage.setItem('access_token', tokens.access);
    if (tokens.refresh) {
      localStorage.setItem('refresh_token', tokens.refresh);
    }
    setAuthBlockReason('');
    setUser(userData);
  };

  const normalizedRole = user ? normalizeRole(user.role) : null;
  const organization = user?.organization || null;
  const orgId = organization?.id || null;

  return (
    <AuthContext.Provider
      value={{
        user,
        normalizedRole,
        organization,
        orgId,
        loading,
        authBlockReason,
        login,
        logout,
        setUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
