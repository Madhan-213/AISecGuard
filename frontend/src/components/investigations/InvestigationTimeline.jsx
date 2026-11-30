/**
 * AISecGuard — Chronological Investigation Timeline
 * Displays real database timestamps and audit events without fabricated entries.
 */

import {
  Activity,
  CheckCircle2,
  Clock,
  Eye,
  Lock,
  MessageSquare,
  RefreshCw,
  ShieldAlert,
  Wrench,
} from 'lucide-react';
import { SectionPanel, formatDateTime } from '../ui/AnalystUI';

const EVENT_ICON = {
  FINDING_DETECTED: { icon: ShieldAlert, color: '#ef4444' },
  INVESTIGATION_OPENED: { icon: Eye, color: '#3b82f6' },
  STATUS_CHANGED: { icon: Activity, color: '#6366f1' },
  NOTE_ADDED: { icon: MessageSquare, color: '#0ea5e9' },
  REMEDIATION_UPDATED: { icon: Wrench, color: '#f97316' },
  VERIFICATION_REQUESTED: { icon: RefreshCw, color: '#8b5cf6' },
  VERIFICATION_COMPLETED: { icon: CheckCircle2, color: '#10b981' },
  ARTIFACT_QUARANTINE: { icon: Lock, color: '#ef4444' },
  ARTIFACT_RELEASE: { icon: CheckCircle2, color: '#10b981' },
};

export default function InvestigationTimeline({ timeline = [] }) {
  return (
    <SectionPanel
      icon={Clock}
      title={`Investigation Timeline (${timeline.length})`}
      subtitle="Chronological audit trail sourced directly from database events"
    >
      {timeline.length === 0 ? (
        <div style={{ fontSize: '0.8rem', color: 'var(--color-text-muted)', padding: '0.75rem 0' }}>
          No timeline events recorded yet.
        </div>
      ) : (
        <ol
          style={{
            margin: 0,
            padding: 0,
            listStyle: 'none',
            position: 'relative',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.9rem',
          }}
        >
          {timeline.map((ev, index) => {
            const meta = EVENT_ICON[ev.event_type] || { icon: Clock, color: '#64748b' };
            const Icon = meta.icon;
            const isLast = index === timeline.length - 1;
            return (
              <li key={ev.id} style={{ display: 'flex', gap: '0.85rem', position: 'relative' }}>
                {!isLast && (
                  <span
                    aria-hidden="true"
                    style={{
                      position: 'absolute',
                      left: 15,
                      top: 32,
                      bottom: -14,
                      width: 2,
                      background: 'var(--color-border)',
                    }}
                  />
                )}
                <div
                  style={{
                    width: 32,
                    height: 32,
                    borderRadius: 10,
                    background: `${meta.color}1a`,
                    border: `1px solid ${meta.color}44`,
                    color: meta.color,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                    position: 'relative',
                    zIndex: 1,
                  }}
                >
                  <Icon size={15} />
                </div>
                <div style={{ flex: 1, minWidth: 0, paddingTop: 2 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: '0.6rem', flexWrap: 'wrap' }}>
                    <span style={{ fontSize: '0.84rem', fontWeight: 700, color: 'var(--color-text)' }}>
                      {ev.title}
                    </span>
                    <span className="font-mono" style={{ fontSize: '0.7rem', color: 'var(--color-text-muted)' }}>
                      {formatDateTime(ev.timestamp)}
                    </span>
                  </div>
                  {ev.details && (
                    <p style={{ margin: '0.25rem 0 0', fontSize: '0.78rem', color: 'var(--color-text-muted)', lineHeight: 1.48, wordBreak: 'break-word' }}>
                      {ev.details}
                    </p>
                  )}
                  {(ev.actor_name || ev.actor_email) && (
                    <div style={{ marginTop: 4, fontSize: '0.7rem', color: 'var(--color-text-muted)' }}>
                      Actor: <strong style={{ color: 'var(--color-text)' }}>{ev.actor_name || ev.actor_email}</strong>
                      {ev.actor_email && ev.actor_name && ev.actor_name !== ev.actor_email ? ` (${ev.actor_email})` : ''}
                    </div>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </SectionPanel>
  );
}
