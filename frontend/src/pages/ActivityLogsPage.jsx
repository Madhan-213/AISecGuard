/**
 * AISecGuard — Analyst Activity Audit Trail
 * Displays operations scoped to the current account (uploads, scans, quarantine, signing, policies).
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { RefreshCw, ScrollText, Search, User } from 'lucide-react';
import { activityLogsApi, apiErrorMessage } from '../api/client';
import PaginationControl from '../components/PaginationControl';
import {
  EmptyState,
  ErrorState,
  LoadingState,
  PageHeader,
  PageShell,
  SectionPanel,
  formatDateTime,
} from '../components/ui/AnalystUI';

function ActionBadge({ action }) {
  const act = (action || '').toUpperCase();
  const cls = act.includes('QUARANTINE')
    ? 'badge-critical'
    : act.includes('SCAN')
      ? 'badge-running'
      : act.includes('UPLOAD')
        ? 'badge-low'
        : act.includes('POLICY')
          ? 'badge-medium'
          : 'badge-info';
  return <span className={`badge ${cls}`}>{action}</span>;
}

export default function ActivityLogsPage() {
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [actionFilter, setActionFilter] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const fetchLogs = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await activityLogsApi.list({ limit: 150 });
      setLogs(res.data?.logs || []);
    } catch (err) {
      setError(apiErrorMessage(err, 'Failed loading activity logs.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchLogs();
  }, [fetchLogs]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return logs.filter((log) => {
      if (actionFilter !== 'ALL' && !(log.action || '').toUpperCase().includes(actionFilter)) return false;
      if (!q) return true;
      return (
        log.user_email?.toLowerCase().includes(q) ||
        log.details?.toLowerCase().includes(q) ||
        log.action?.toLowerCase().includes(q) ||
        log.entity_type?.toLowerCase().includes(q)
      );
    });
  }, [logs, actionFilter, searchQuery]);

  useEffect(() => {
    setCurrentPage(1);
  }, [actionFilter, searchQuery, pageSize]);

  const paginated = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filtered.slice(start, start + pageSize);
  }, [filtered, currentPage, pageSize]);

  return (
    <PageShell>
      <PageHeader
        icon={ScrollText}
        title="Activity Audit Trail"
        subtitle="Audit log of uploads, static scans, quarantine decisions, signatures, and report operations."
        tone="#6366f1"
        actions={
          <button type="button" className="btn btn-ghost" onClick={fetchLogs} style={{ fontSize: '0.8rem' }}>
            <RefreshCw size={14} className={loading ? 'spin' : undefined} /> Refresh
          </button>
        }
      />

      <div className="asg-toolbar">
        <div className="asg-filter-pills">
          {['ALL', 'UPLOAD', 'SCAN', 'QUARANTINE', 'SIGN', 'POLICY'].map((cat) => (
            <button key={cat} type="button" onClick={() => setActionFilter(cat)} className={`asg-pill ${actionFilter === cat ? 'asg-pill--active' : ''}`}>
              {cat === 'ALL' ? 'All Events' : cat}
            </button>
          ))}
        </div>

        <div style={{ position: 'relative', width: 280, maxWidth: '100%' }}>
          <Search size={14} style={{ position: 'absolute', left: '0.75rem', top: '50%', transform: 'translateY(-50%)', color: 'var(--color-text-muted)' }} />
          <input
            type="text"
            className="input"
            placeholder="Search details, action, actor…"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            style={{ paddingLeft: '2.1rem', paddingTop: '0.38rem', paddingBottom: '0.38rem', fontSize: '0.8rem' }}
          />
        </div>
      </div>

      <SectionPanel noPadding>
        {loading ? (
          <LoadingState message="Loading activity trail…" rows={5} />
        ) : error ? (
          <ErrorState message={error} onRetry={fetchLogs} />
        ) : filtered.length === 0 ? (
          <EmptyState icon={ScrollText} title="No activity events recorded" description="Actions performed in your workspace appear here automatically." />
        ) : (
          <>
            <PaginationControl
              currentPage={currentPage}
              totalItems={filtered.length}
              pageSize={pageSize}
              onPageChange={setCurrentPage}
              onPageSizeChange={setPageSize}
              itemLabel="events"
              position="top"
            />
            <div style={{ overflowX: 'auto' }}>
              <table className="table">
                <thead>
                  <tr>
                    <th style={{ width: 46 }}>#</th>
                    <th>Timestamp</th>
                    <th>Actor</th>
                    <th>Action</th>
                    <th>Entity</th>
                    <th>Operation Details</th>
                    <th style={{ textAlign: 'right' }}>Client IP</th>
                  </tr>
                </thead>
                <tbody>
                  {paginated.map((log, idx) => (
                    <tr key={log.id}>
                      <td className="font-mono tabular-nums" style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--color-text-muted)' }}>
                        {(currentPage - 1) * pageSize + idx + 1}
                      </td>
                      <td style={{ fontSize: '0.76rem', color: 'var(--color-text-muted)', whiteSpace: 'nowrap' }}>{formatDateTime(log.created_at)}</td>
                      <td style={{ fontWeight: 600 }}>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                          <User size={13} style={{ color: 'var(--color-text-muted)' }} />
                          {log.user_email || 'system'}
                        </span>
                      </td>
                      <td><ActionBadge action={log.action} /></td>
                      <td style={{ fontSize: '0.76rem', color: 'var(--color-text-muted)' }}>{log.entity_type}</td>
                      <td style={{ fontSize: '0.79rem', maxWidth: 440 }}>{log.details || '—'}</td>
                      <td className="font-mono" style={{ textAlign: 'right', fontSize: '0.74rem', color: 'var(--color-text-muted)' }}>{log.ip_address || '127.0.0.1'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <PaginationControl
              currentPage={currentPage}
              totalItems={filtered.length}
              pageSize={pageSize}
              onPageChange={setCurrentPage}
              itemLabel="events"
              position="bottom"
            />
          </>
        )}
      </SectionPanel>
    </PageShell>
  );
}
