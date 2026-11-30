/**
 * AISecGuard — Shared Analyst Portal Design System Primitives
 * Unified typography, badges, KPI cards, section panels, loading skeletons,
 * empty/error states, copyable SHA-256 chips, and confirmation dialogs.
 */

import { useState } from 'react';
import { motion } from 'motion/react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  RefreshCw,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useToast } from '../../context/ToastContext';

/* ── Semantic Color Tokens ─────────────────────────────────────────── */

export const SEVERITY_META = {
  CRITICAL: {
    label: 'Critical',
    color: '#ef4444',
    text: '#dc2626',
    bg: 'rgba(239, 68, 68, 0.12)',
    border: 'rgba(239, 68, 68, 0.3)',
    dot: '#ef4444',
  },
  HIGH: {
    label: 'High',
    color: '#f97316',
    text: '#ea580c',
    bg: 'rgba(249, 115, 22, 0.12)',
    border: 'rgba(249, 115, 22, 0.3)',
    dot: '#f97316',
  },
  MEDIUM: {
    label: 'Medium',
    color: '#eab308',
    text: '#d97706',
    bg: 'rgba(234, 179, 8, 0.12)',
    border: 'rgba(234, 179, 8, 0.3)',
    dot: '#eab308',
  },
  LOW: {
    label: 'Low',
    color: '#10b981',
    text: '#059669',
    bg: 'rgba(16, 185, 129, 0.12)',
    border: 'rgba(16, 185, 129, 0.3)',
    dot: '#10b981',
  },
  CLEAN: {
    label: 'Clean',
    color: '#10b981',
    text: '#059669',
    bg: 'rgba(16, 185, 129, 0.12)',
    border: 'rgba(16, 185, 129, 0.3)',
    dot: '#10b981',
  },
  INFORMATIONAL: {
    label: 'Info',
    color: '#3b82f6',
    text: '#2563eb',
    bg: 'rgba(59, 130, 246, 0.12)',
    border: 'rgba(59, 130, 246, 0.28)',
    dot: '#3b82f6',
  },
  UNKNOWN: {
    label: 'Unknown',
    color: '#64748b',
    text: '#64748b',
    bg: 'rgba(100, 116, 139, 0.12)',
    border: 'rgba(100, 116, 139, 0.28)',
    dot: '#64748b',
  },
};

export const TYPE_META = {
  MODEL: {
    label: 'Model',
    color: '#6366f1',
    bg: 'rgba(99, 102, 241, 0.11)',
    border: 'rgba(99, 102, 241, 0.28)',
  },
  DATASET: {
    label: 'Dataset',
    color: '#0ea5e9',
    bg: 'rgba(14, 165, 233, 0.11)',
    border: 'rgba(14, 165, 233, 0.28)',
  },
  DEPENDENCY: {
    label: 'Dependency',
    color: '#10b981',
    bg: 'rgba(16, 185, 129, 0.11)',
    border: 'rgba(16, 185, 129, 0.28)',
  },
};

export const STATUS_META = {
  COMPLETED: { label: 'Completed', color: '#10b981', bg: 'rgba(16, 185, 129, 0.12)', border: 'rgba(16, 185, 129, 0.28)' },
  SCANNED: { label: 'Scanned', color: '#10b981', bg: 'rgba(16, 185, 129, 0.12)', border: 'rgba(16, 185, 129, 0.28)' },
  RUNNING: { label: 'Running', color: '#3b82f6', bg: 'rgba(59, 130, 246, 0.12)', border: 'rgba(59, 130, 246, 0.28)' },
  SCANNING: { label: 'Scanning', color: '#3b82f6', bg: 'rgba(59, 130, 246, 0.12)', border: 'rgba(59, 130, 246, 0.28)' },
  QUEUED: { label: 'Queued', color: '#3b82f6', bg: 'rgba(59, 130, 246, 0.12)', border: 'rgba(59, 130, 246, 0.28)' },
  PENDING_SCAN: { label: 'Pending Scan', color: '#64748b', bg: 'rgba(100, 116, 139, 0.12)', border: 'rgba(100, 116, 139, 0.28)' },
  QUARANTINED: { label: 'Quarantined', color: '#ef4444', bg: 'rgba(239, 68, 68, 0.12)', border: 'rgba(239, 68, 68, 0.3)' },
  FAILED: { label: 'Failed', color: '#ef4444', bg: 'rgba(239, 68, 68, 0.12)', border: 'rgba(239, 68, 68, 0.3)' },
};

export const INVESTIGATION_STATUS_META = {
  OPEN: { label: 'Open', color: '#ef4444', bg: 'rgba(239, 68, 68, 0.12)', border: 'rgba(239, 68, 68, 0.28)' },
  UNDER_INVESTIGATION: { label: 'Under Investigation', color: '#3b82f6', bg: 'rgba(59, 130, 246, 0.12)', border: 'rgba(59, 130, 246, 0.28)' },
  REMEDIATION_REQUIRED: { label: 'Remediation Required', color: '#f97316', bg: 'rgba(249, 115, 22, 0.12)', border: 'rgba(249, 115, 22, 0.28)' },
  RESOLVED: { label: 'Resolved', color: '#10b981', bg: 'rgba(16, 185, 129, 0.12)', border: 'rgba(16, 185, 129, 0.28)' },
  FALSE_POSITIVE: { label: 'False Positive', color: '#64748b', bg: 'rgba(100, 116, 139, 0.12)', border: 'rgba(100, 116, 139, 0.28)' },
};

/* ── Shared Formatters ─────────────────────────────────────────────── */

export function formatBytes(bytes) {
  if (bytes == null || Number.isNaN(bytes)) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

import {
  formatDateTime as _formatDateTime,
  formatTime as _formatTime,
  parseUtcDate as _parseUtcDate,
} from '../../utils/dateTime';

export const formatDateTime = _formatDateTime;
export const formatTime = _formatTime;
export const parseUtcDate = _parseUtcDate;

export function formatScore(rawScore) {
  if (rawScore == null) return '0';
  const n = Number(rawScore);
  return Number.isInteger(n) ? String(n) : n.toFixed(1);
}

/* ── Badges ────────────────────────────────────────────────────────── */

export function SeverityBadge({ level, compact = false }) {
  const key = (level || 'UNKNOWN').toUpperCase();
  const meta = SEVERITY_META[key] || SEVERITY_META.UNKNOWN;
  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: '0.35rem',
        padding: compact ? '0.18rem 0.5rem' : '0.24rem 0.62rem',
        borderRadius: 999,
        fontSize: compact ? '0.68rem' : '0.72rem',
        fontWeight: 700,
        letterSpacing: '0.04em',
        textTransform: 'uppercase',
        color: meta.color,
        background: meta.bg,
        border: `1px solid ${meta.border}`,
        whiteSpace: 'nowrap',
        lineHeight: 1.2,
      }}
    >
      <span style={{ width: 6, height: 6, borderRadius: '50%', background: meta.dot, flexShrink: 0 }} />
      {meta.label}
    </span>
  );
}

export const RiskBadge = SeverityBadge;

export function TypeBadge({ type }) {
  const key = (type || '').toUpperCase();
  const meta = key.includes('MODEL')
    ? TYPE_META.MODEL
    : key.includes('DATASET')
      ? TYPE_META.DATASET
      : key.includes('DEP')
        ? TYPE_META.DEPENDENCY
        : { label: type || 'Artifact', color: '#64748b', bg: 'rgba(100,116,139,0.12)', border: 'rgba(100,116,139,0.28)' };
  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        padding: '0.2rem 0.55rem',
        borderRadius: 6,
        fontSize: '0.7rem',
        fontWeight: 700,
        letterSpacing: '0.03em',
        textTransform: 'uppercase',
        color: meta.color,
        background: meta.bg,
        border: `1px solid ${meta.border}`,
        whiteSpace: 'nowrap',
      }}
    >
      {meta.label}
    </span>
  );
}

export function StatusBadge({ status }) {
  const key = (status || 'PENDING_SCAN').toUpperCase();
  const meta = STATUS_META[key] || {
    label: key.replace(/_/g, ' '),
    color: '#64748b',
    bg: 'rgba(100,116,139,0.12)',
    border: 'rgba(100,116,139,0.28)',
  };
  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        padding: '0.2rem 0.55rem',
        borderRadius: 999,
        fontSize: '0.7rem',
        fontWeight: 700,
        letterSpacing: '0.03em',
        textTransform: 'uppercase',
        color: meta.color,
        background: meta.bg,
        border: `1px solid ${meta.border}`,
        whiteSpace: 'nowrap',
      }}
    >
      {meta.label}
    </span>
  );
}

export function InvestigationStatusBadge({ status, compact = false }) {
  const key = (status || 'OPEN').toUpperCase();
  const meta = INVESTIGATION_STATUS_META[key] || INVESTIGATION_STATUS_META.OPEN;
  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: '0.32rem',
        padding: compact ? '0.16rem 0.48rem' : '0.22rem 0.6rem',
        borderRadius: 999,
        fontSize: compact ? '0.66rem' : '0.71rem',
        fontWeight: 700,
        letterSpacing: '0.03em',
        textTransform: 'uppercase',
        color: meta.color,
        background: meta.bg,
        border: `1px solid ${meta.border}`,
        whiteSpace: 'nowrap',
      }}
    >
      <span style={{ width: 5, height: 5, borderRadius: '50%', background: meta.color, flexShrink: 0 }} />
      {meta.label}
    </span>
  );
}

/* ── Page Shell & Header ───────────────────────────────────────────── */

export function PageShell({ children, maxWidth = 1380 }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
      className="asg-page"
      style={{ maxWidth }}
    >
      {children}
    </motion.div>
  );
}

export function PageHeader({ icon: Icon, title, subtitle, badge, actions, tone = '#3b82f6' }) {
  return (
    <div className="asg-page-header">
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem', minWidth: 0 }}>
        {Icon && (
          <div
            style={{
              width: 42,
              height: 42,
              borderRadius: 11,
              background: `${tone}16`,
              border: `1px solid ${tone}36`,
              color: tone,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <Icon size={20} />
          </div>
        )}
        <div style={{ minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', flexWrap: 'wrap' }}>
            <h1 className="asg-page-title">{title}</h1>
            {badge}
          </div>
          {subtitle && <p className="asg-page-subtitle">{subtitle}</p>}
        </div>
      </div>
      {actions && <div className="asg-header-actions">{actions}</div>}
    </div>
  );
}

/* ── KPI & Section Panels ──────────────────────────────────────────── */

export function KpiCard({ icon: Icon, label, value, hint, tone = '#3b82f6', onClick }) {
  const Tag = onClick ? motion.button : motion.div;
  return (
    <Tag
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      whileHover={onClick ? { y: -2 } : undefined}
      transition={{ duration: 0.15 }}
      className="asg-kpi"
      style={{ cursor: onClick ? 'pointer' : 'default', textAlign: 'left', width: '100%' }}
    >
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '0.75rem' }}>
        <div style={{ minWidth: 0, flex: 1 }}>
          <div className="asg-kpi-label">{label}</div>
          <div className="asg-kpi-value tabular-nums">{value ?? 0}</div>
          {hint && <div className="asg-kpi-hint">{hint}</div>}
        </div>
        {Icon && (
          <div
            style={{
              width: 38,
              height: 38,
              borderRadius: 10,
              background: `${tone}14`,
              border: `1px solid ${tone}30`,
              color: tone,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <Icon size={18} />
          </div>
        )}
      </div>
    </Tag>
  );
}

export function SectionPanel({ icon: Icon, title, subtitle, action, children, noPadding = false, style }) {
  return (
    <section className="asg-panel" style={style}>
      {(title || action) && (
        <div className="asg-panel-head">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', minWidth: 0 }}>
            {Icon && (
              <span
                style={{
                  width: 30,
                  height: 30,
                  borderRadius: 8,
                  background: 'var(--color-primary-light)',
                  color: 'var(--color-primary)',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                <Icon size={15} />
              </span>
            )}
            <div style={{ minWidth: 0 }}>
              <h2 className="asg-panel-title">{title}</h2>
              {subtitle && <p className="asg-panel-sub">{subtitle}</p>}
            </div>
          </div>
          {action && <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexShrink: 0 }}>{action}</div>}
        </div>
      )}
      <div style={noPadding ? undefined : { padding: '1.25rem' }}>{children}</div>
    </section>
  );
}

/* ── Utility Badges & States ───────────────────────────────────────── */

export function StaticAnalysisBanner({ children }) {
  return (
    <div className="asg-notice">
      <ShieldCheck size={16} style={{ color: '#10b981', flexShrink: 0, marginTop: 1 }} />
      <div style={{ fontSize: '0.8rem', color: 'var(--color-text-muted)', lineHeight: 1.5 }}>
        {children || (
          <>
            <strong style={{ color: 'var(--color-text)' }}>Zero-Execution Static Inspection:</strong> AISecGuard parses file bytes, headers, opcodes, and manifests without executing code or deserializing model weights. Findings are static heuristic indicators requiring analyst review.
          </>
        )}
      </div>
    </div>
  );
}

export function CopyHashButton({ value, truncateLen = 14, label = 'SHA-256' }) {
  const toast = useToast();
  const [copied, setCopied] = useState(false);
  if (!value) return <span style={{ color: 'var(--color-text-muted)', fontSize: '0.78rem' }}>—</span>;

  const copy = (e) => {
    e?.stopPropagation?.();
    navigator.clipboard.writeText(value);
    setCopied(true);
    toast.success(`${label} copied to clipboard.`);
    window.setTimeout(() => setCopied(false), 1800);
  };

  return (
    <button
      type="button"
      onClick={copy}
      title={`Copy full ${label}: ${value}`}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: '0.35rem',
        padding: '0.2rem 0.5rem',
        borderRadius: 6,
        background: 'var(--color-code-bg)',
        border: '1px solid var(--color-border)',
        color: 'var(--color-text-muted)',
        fontFamily: 'JetBrains Mono, monospace',
        fontSize: '0.72rem',
        cursor: 'pointer',
      }}
    >
      <span>{truncateLen ? `${value.slice(0, truncateLen)}…` : value}</span>
      {copied ? <Check size={12} style={{ color: '#10b981' }} /> : <Copy size={12} />}
    </button>
  );
}

export function LoadingState({ message = 'Loading security telemetry…', rows = 4 }) {
  return (
    <div style={{ padding: '1.5rem' }} aria-busy="true" aria-label={message}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', marginBottom: '1rem', color: 'var(--color-text-muted)', fontSize: '0.82rem' }}>
        <span className="spinner" style={{ width: 16, height: 16 }} />
        <span>{message}</span>
      </div>
      <div style={{ display: 'grid', gap: '0.65rem' }}>
        {Array.from({ length: rows }).map((_, i) => (
          <div key={i} className="asg-skeleton" style={{ height: 40, opacity: 1 - i * 0.14 }} />
        ))}
      </div>
    </div>
  );
}

export function EmptyState({ icon: Icon = CheckCircle2, title, description, action, tone = 'var(--color-text-muted)' }) {
  return (
    <div style={{ padding: '3rem 1.5rem', textAlign: 'center' }}>
      <div
        style={{
          width: 48,
          height: 48,
          borderRadius: 12,
          background: 'var(--color-card-subtle-bg)',
          border: '1px solid var(--color-border)',
          color: tone,
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          marginBottom: '0.85rem',
        }}
      >
        <Icon size={22} />
      </div>
      <div style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--color-text)' }}>{title}</div>
      {description && (
        <p style={{ fontSize: '0.82rem', color: 'var(--color-text-muted)', maxWidth: 440, margin: '0.35rem auto 0', lineHeight: 1.5 }}>
          {description}
        </p>
      )}
      {action && <div style={{ marginTop: '1rem', display: 'flex', justifyContent: 'center' }}>{action}</div>}
    </div>
  );
}

export function ErrorState({ title = 'Unable to load data', message, onRetry }) {
  return (
    <div style={{ padding: '2.5rem 1.5rem', textAlign: 'center' }}>
      <AlertTriangle size={28} style={{ color: '#ef4444', margin: '0 auto 0.65rem' }} />
      <div style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--color-text)' }}>{title}</div>
      {message && <p style={{ fontSize: '0.82rem', color: '#ef4444', margin: '0.35rem auto 0', maxWidth: 480 }}>{message}</p>}
      {onRetry && (
        <button type="button" className="btn btn-secondary" onClick={onRetry} style={{ marginTop: '1rem', fontSize: '0.8rem' }}>
          <RefreshCw size={14} />
          <span>Retry</span>
        </button>
      )}
    </div>
  );
}

export function ConfirmModal({
  open,
  title,
  subtitle,
  danger = false,
  confirmLabel = 'Confirm',
  busy = false,
  onClose,
  onConfirm,
  children,
}) {
  if (!open) return null;
  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        background: 'var(--color-modal-backdrop)',
        backdropFilter: 'blur(6px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 1100,
        padding: '1.25rem',
      }}
      onClick={onClose}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.97, y: 8 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.16 }}
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%',
          maxWidth: 460,
          background: 'var(--color-modal-bg)',
          border: '1px solid var(--color-border)',
          borderRadius: 14,
          padding: '1.5rem',
          boxShadow: '0 24px 48px rgba(0,0,0,0.32)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '1rem', marginBottom: '1rem' }}>
          <div>
            <h3 style={{ fontSize: '1.05rem', fontWeight: 700, color: 'var(--color-text)', margin: 0 }}>{title}</h3>
            {subtitle && <p style={{ fontSize: '0.8rem', color: 'var(--color-text-muted)', margin: '0.25rem 0 0' }}>{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            style={{ background: 'none', border: 'none', color: 'var(--color-text-muted)', cursor: 'pointer', padding: 4 }}
          >
            <X size={18} />
          </button>
        </div>

        <div style={{ marginBottom: '1.25rem' }}>{children}</div>

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.6rem' }}>
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button type="button" className={`btn ${danger ? 'btn-danger' : 'btn-primary'}`} onClick={onConfirm} disabled={busy}>
            {busy ? 'Processing…' : confirmLabel}
          </button>
        </div>
      </motion.div>
    </div>
  );
}
