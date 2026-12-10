import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Shield, LogIn, Sparkles, AlertTriangle } from 'lucide-react';
import { login as apiLogin } from '../api/authApi';
import { formatApiError } from '../api/client';
import { useAuth, validateTenantWebUser } from '../context/AuthContext';

const DEMO_ACCOUNTS = [
  { label: 'مالك المنشأة (FACTORY_OWNER)', email: 'factory.owner@sotrah.com', pass: 'Sotrah@2026!', kind: 'allow' },
  { label: 'مشرف (SUPERVISOR)', email: 'supervisor.be1@sotrah.com', pass: 'Sotrah@2026!', kind: 'allow' },
  { label: 'سلامة وطب مهني (SAFETY_MEDICAL)', email: 'safety.be2@sotrah.com', pass: 'Sotrah@2026!', kind: 'allow' },
  { label: 'اختبار رفض عامل (WORKER)', email: 'worker.be1@sotrah.com', pass: 'Sotrah@2026!', kind: 'block' },
  { label: 'اختبار رفض مالك المنصة (SUPER_ADMIN)', email: 'superadmin@sotrah.com', pass: 'SuperAdmin123!', kind: 'block' },
];

export default function LoginPage() {
  const { login, authBlockReason } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({ email: '', password: '' });
  const [error, setError] = useState(authBlockReason || '');
  const [loading, setLoading] = useState(false);

  const performLogin = async (email, password) => {
    setError('');
    setLoading(true);
    try {
      const { data } = await apiLogin(email, password);
      if (!data.success) {
        setError(data.message || 'تعذر تسجيل الدخول.');
        return;
      }

      const blockError = validateTenantWebUser(data.user);
      if (blockError) {
        setError(blockError);
        return;
      }

      login(data.tokens, data.user);
      navigate('/');
    } catch (err) {
      setError(formatApiError(err, 'بيانات الدخول غير صحيحة.'));
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    performLogin(form.email, form.password);
  };

  return (
    <div
      style={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: 'radial-gradient(circle at top center, rgba(255, 93, 26, 0.12), var(--bg-obsidian) 55%)',
        padding: 20,
      }}
    >
      <div style={{ width: '100%', maxWidth: 450 }}>
        <div style={{ textAlign: 'center', marginBottom: 28 }}>
          <div
            style={{
              width: 68,
              height: 68,
              borderRadius: 16,
              background: '#090a0f',
              border: '1px solid rgba(255, 93, 26, 0.45)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              margin: '0 auto 14px',
              padding: 10,
              boxShadow: '0 0 28px rgba(255, 93, 26, 0.2)',
            }}
          >
            <img src="/assets/logo.png" alt="Sotrah" style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
          </div>
          <h1 style={{ fontSize: 24, fontWeight: 800, marginBottom: 4 }}>سُترة · SOTRAH</h1>
          <p style={{ color: 'var(--text-secondary)', fontSize: 13.5 }}>
            لوحة تحكم الشركات والمصانع الموحدة (Unified Tenant Dashboard)
          </p>
        </div>

        <div className="card" style={{ padding: 28 }}>
          <form onSubmit={handleSubmit}>
            <div className="form-group">
              <label className="form-label">البريد الإلكتروني الوظيفي</label>
              <input
                type="email"
                className="form-input"
                dir="ltr"
                placeholder="factory.owner@sotrah.com"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                required
              />
            </div>

            <div className="form-group">
              <label className="form-label">كلمة المرور</label>
              <input
                type="password"
                className="form-input"
                dir="ltr"
                placeholder="••••••••"
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
                required
              />
            </div>

            {error && (
              <div className="alert-box alert-error" style={{ marginBottom: 16, display: 'flex', gap: 8, alignItems: 'flex-start' }}>
                <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
                <span>{error}</span>
              </div>
            )}

            <button
              type="submit"
              className="btn btn-primary"
              style={{ width: '100%', padding: '11px 16px', fontSize: 14 }}
              disabled={loading}
            >
              <LogIn size={16} />
              <span>{loading ? 'جاري تسجيل الدخول...' : 'دخول إلى لوحة المنشأة'}</span>
            </button>
          </form>

          {/* Quick Demo Accounts */}
          <div style={{ marginTop: 22, paddingTop: 18, borderTop: '1px solid var(--border-subtle)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: 'var(--text-muted)', marginBottom: 10 }}>
              <Sparkles size={13} color="var(--sotrah-orange)" />
              <span>دخول سريع بحسابات الاختبار (Seed Data):</span>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {DEMO_ACCOUNTS.map((acc) => (
                <button
                  key={acc.email}
                  type="button"
                  disabled={loading}
                  onClick={() => {
                    setForm({ email: acc.email, password: acc.pass });
                    performLogin(acc.email, acc.pass);
                  }}
                  className={`btn btn-sm ${acc.kind === 'block' ? 'btn-danger' : 'btn-ghost'}`}
                  style={{ justifyContent: 'space-between', fontSize: 12 }}
                >
                  <span>{acc.label}</span>
                  <span className="mono" style={{ fontSize: 11, opacity: 0.8 }}>{acc.email}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
