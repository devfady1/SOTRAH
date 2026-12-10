import React from 'react';

export default function KpiCard({ label, value, sub, accentColor = 'var(--text-primary)', icon: Icon }) {
  return (
    <div className="kpi-card">
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
        <span className="kpi-label" style={{ marginBottom: 0 }}>
          {label}
        </span>
        {Icon && <Icon size={17} style={{ color: accentColor, opacity: 0.9 }} />}
      </div>
      <div className="kpi-value mono" style={{ color: accentColor }}>
        {value ?? '—'}
      </div>
      {sub && <div className="kpi-sub">{sub}</div>}
    </div>
  );
}
