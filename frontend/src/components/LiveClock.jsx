/**
 * AISecGuard — Live Local Date & Time Indicator
 * Displays the user's current local date and ticking time in portal topbars.
 */

import { useEffect, useState } from 'react';
import { Clock } from 'lucide-react';
import { formatDateTime } from '../utils/dateTime';

export default function LiveClock() {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  return (
    <div
      className="desktop-only font-mono tabular-nums"
      title={now.toString()}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: '0.4rem',
        padding: '0.32rem 0.65rem',
        borderRadius: 8,
        border: '1px solid var(--color-border)',
        background: 'var(--color-btn-ghost-bg)',
        fontSize: '0.72rem',
        fontWeight: 600,
        color: 'var(--color-text-muted)',
        whiteSpace: 'nowrap',
      }}
    >
      <Clock size={13} style={{ color: 'var(--color-primary)', flexShrink: 0 }} />
      <span>{formatDateTime(now, { includeSeconds: true })}</span>
    </div>
  );
}
