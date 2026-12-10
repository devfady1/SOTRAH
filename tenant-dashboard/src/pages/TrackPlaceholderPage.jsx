import React from 'react';
import { Link } from 'react-router-dom';
import { Hammer, FileText, ArrowRight } from 'lucide-react';

export default function TrackPlaceholderPage({ title, trackName, readmeFile, apis = [], notes }) {
  return (
    <div style={{ maxWidth: 680, margin: '30px auto' }}>
      <div className="card" style={{ padding: 32 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 16 }}>
          <div
            style={{
              width: 44,
              height: 44,
              borderRadius: 10,
              background: 'rgba(255, 93, 26, 0.14)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Hammer size={22} color="var(--sotrah-orange)" />
          </div>
          <div>
            <span className="badge badge-orange" style={{ marginBottom: 4 }}>{trackName}</span>
            <h1 style={{ fontSize: 20, fontWeight: 700 }}>{title}</h1>
          </div>
        </div>

        <p style={{ fontSize: 13.5, color: 'var(--text-secondary)', lineHeight: 1.75, marginBottom: 18 }}>
          {notes || 'هذه الشاشة مُخصصة ليقوم عضو الفريق المسؤول عن هذا القسم ببنائها بدون تعارض مع باقي الشاشات، على نفس البنية التأسيسية الجاهزة.'}
        </p>

        <div
          style={{
            background: 'var(--bg-elevated)',
            border: '1px solid var(--border-subtle)',
            borderRadius: 10,
            padding: 14,
            marginBottom: 18,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, fontWeight: 700, marginBottom: 8 }}>
            <FileText size={15} color="var(--sotrah-cyan)" />
            <span>دليل التنفيذ المخصص لهذا القسم:</span>
          </div>
          <code className="mono" style={{ fontSize: 12.5, color: 'var(--sotrah-cyan)' }}>
            frontend/{readmeFile}
          </code>
        </div>

        {apis.length > 0 && (
          <div style={{ marginBottom: 22 }}>
            <div style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--text-secondary)', marginBottom: 8 }}>
              الـ APIs الجاهزة في الباك إند لهذه الشاشة:
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {apis.map((ep) => (
                <code
                  key={ep}
                  className="mono"
                  dir="ltr"
                  style={{
                    fontSize: 12,
                    padding: '6px 10px',
                    background: 'var(--bg-elevated)',
                    border: '1px solid var(--border-subtle)',
                    borderRadius: 6,
                    color: 'var(--sotrah-emerald)',
                    textAlign: 'left',
                  }}
                >
                  {ep}
                </code>
              ))}
            </div>
          </div>
        )}

        <Link to="/" className="btn btn-primary btn-sm">
          <ArrowRight size={15} />
          <span>العودة للنظرة العامة (FE-1)</span>
        </Link>
      </div>
    </div>
  );
}
