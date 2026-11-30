/**
 * AISecGuard — Notification Center
 * Displays scan completion events, high/critical findings alerts, quarantine notices, and deep links.
 */

import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  Bell,
  Check,
  CheckCircle2,
  ExternalLink,
  Info,
  RefreshCw,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import { apiErrorMessage, notificationsApi } from '../api/client';
import { useToast } from '../context/ToastContext';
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

function SeverityIcon({ severity }) {
  const s = (severity || '').toUpperCase();
  if (s === 'CRITICAL') return <ShieldAlert size={17} style={{ color: '#ef4444', flexShrink: 0 }} />;
  if (s === 'WARNING' || s === 'HIGH') return <AlertTriangle size={17} style={{ color: '#f59e0b', flexShrink: 0 }} />;
  if (s === 'SUCCESS') return <CheckCircle2 size={17} style={{ color: '#10b981', flexShrink: 0 }} />;
  return <Info size={17} style={{ color: '#3b82f6', flexShrink: 0 }} />;
}

export default function NotificationsPage() {
  const navigate = useNavigate();
  const toast = useToast();

  const [notifications, setNotifications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState('ALL');
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const fetchNotifications = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await notificationsApi.list();
      setNotifications(res.data?.notifications || []);
    } catch (err) {
      setError(apiErrorMessage(err, 'Failed to load notifications.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchNotifications();
  }, [fetchNotifications]);

  useEffect(() => {
    setCurrentPage(1);
  }, [filter, pageSize]);

  const handleMarkAsRead = async (id) => {
    try {
      await notificationsApi.markAsRead(id);
      setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, is_read: true } : n)));
    } catch (err) {
      toast.error(apiErrorMessage(err, 'Failed to mark as read.'));
    }
  };

  const handleMarkAllRead = async () => {
    try {
      await notificationsApi.markAllAsRead();
      setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
      toast.success('All notifications marked as read.');
    } catch (err) {
      toast.error(apiErrorMessage(err, 'Failed to mark all as read.'));
    }
  };

  const handleDelete = async (id) => {
    try {
      await notificationsApi.delete(id);
      setNotifications((prev) => prev.filter((n) => n.id !== id));
      toast.info('Notification dismissed.');
    } catch (err) {
      toast.error(apiErrorMessage(err, 'Failed to dismiss notification.'));
    }
  };

  const filtered = notifications.filter((n) => (filter === 'UNREAD' ? !n.is_read : true));
  const paginated = filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  const unreadCount = notifications.filter((n) => !n.is_read).length;

  return (
    <PageShell maxWidth={1020}>
      <PageHeader
        icon={Bell}
        title="Notifications"
        subtitle="Security alerts for completed scans, high/critical detections, and containment actions."
        tone="#4f46e5"
        badge={
          unreadCount > 0 ? (
            <span className="badge badge-critical">{unreadCount} unread</span>
          ) : null
        }
        actions={
          <>
            <button type="button" className="btn btn-ghost" onClick={fetchNotifications} style={{ fontSize: '0.8rem' }}>
              <RefreshCw size={14} className={loading ? 'spin' : undefined} /> Refresh
            </button>
            {unreadCount > 0 && (
              <button type="button" className="btn btn-secondary" onClick={handleMarkAllRead} style={{ fontSize: '0.8rem' }}>
                <Check size={14} /> Mark All Read
              </button>
            )}
          </>
        }
      />

      <div className="asg-toolbar">
        <div className="asg-filter-pills">
          {['ALL', 'UNREAD'].map((tab) => (
            <button key={tab} type="button" onClick={() => setFilter(tab)} className={`asg-pill ${filter === tab ? 'asg-pill--active' : ''}`}>
              {tab === 'ALL' ? `All (${notifications.length})` : `Unread (${unreadCount})`}
            </button>
          ))}
        </div>
      </div>

      <SectionPanel noPadding>
        {loading ? (
          <LoadingState message="Loading alerts…" rows={4} />
        ) : error ? (
          <ErrorState message={error} onRetry={fetchNotifications} />
        ) : filtered.length === 0 ? (
          <EmptyState icon={Bell} title="No notifications" description="You are caught up with all security alerts." />
        ) : (
          <>
            <PaginationControl
              currentPage={currentPage}
              totalItems={filtered.length}
              pageSize={pageSize}
              onPageChange={setCurrentPage}
              onPageSizeChange={setPageSize}
              itemLabel="notifications"
              position="top"
            />
            <div style={{ overflowX: 'auto' }}>
              <table className="table">
                <thead>
                  <tr>
                    <th style={{ width: 46 }}>#</th>
                    <th style={{ width: 64 }}>Alert</th>
                    <th>Title &amp; Message</th>
                    <th>Status</th>
                    <th>Created</th>
                    <th style={{ textAlign: 'right' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {paginated.map((item, idx) => (
                    <tr
                      key={item.id}
                      style={{
                        background: item.is_read ? undefined : 'var(--color-primary-light)',
                      }}
                    >
                      <td className="font-mono tabular-nums" style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--color-text-muted)' }}>
                        {(currentPage - 1) * pageSize + idx + 1}
                      </td>
                      <td>
                        <SeverityIcon severity={item.severity} />
                      </td>
                      <td>
                        <div style={{ fontWeight: item.is_read ? 600 : 700, fontSize: '0.84rem', color: 'var(--color-text)' }}>
                          {item.title}
                        </div>
                        <div style={{ fontSize: '0.76rem', color: 'var(--color-text-muted)', marginTop: 2, lineHeight: 1.4 }}>
                          {item.message}
                        </div>
                      </td>
                      <td>
                        <span className={`badge ${item.is_read ? 'badge-info' : 'badge-high'}`} style={{ fontSize: '0.68rem' }}>
                          {item.is_read ? 'Read' : 'Unread'}
                        </span>
                      </td>
                      <td style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)', whiteSpace: 'nowrap' }}>
                        {formatDateTime(item.created_at)}
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        <div style={{ display: 'inline-flex', gap: '0.35rem', alignItems: 'center' }}>
                          {item.link && (
                            <button
                              type="button"
                              className="btn btn-ghost"
                              style={{ padding: '0.28rem 0.5rem', fontSize: '0.74rem' }}
                              onClick={() => navigate(item.link)}
                            >
                              Inspect <ExternalLink size={11} />
                            </button>
                          )}
                          {!item.is_read && (
                            <button type="button" className="btn btn-ghost" style={{ padding: '0.3rem 0.5rem' }} title="Mark as read" onClick={() => handleMarkAsRead(item.id)}>
                              <Check size={14} />
                            </button>
                          )}
                          <button type="button" className="btn btn-ghost" style={{ padding: '0.3rem 0.5rem' }} title="Dismiss" onClick={() => handleDelete(item.id)}>
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </td>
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
              itemLabel="notifications"
              position="bottom"
            />
          </>
        )}
      </SectionPanel>
    </PageShell>
  );
}
