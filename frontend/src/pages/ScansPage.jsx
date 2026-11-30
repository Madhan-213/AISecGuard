/**
 * AISecGuard — Scan History & Comparison Workspace
 * Supports search, date/status/risk/type filtering, rescanning, side-by-side scan comparison, and report exports.
 */

import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  GitCompare,
  History,
  Play,
  RefreshCw,
  Search,
  Shield,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import { apiErrorMessage, scansApi } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import PaginationControl from '../components/PaginationControl';
import { deviceCache } from '../utils/deviceCache';
import {
  ConfirmModal,
  EmptyState,
  ErrorState,
  KpiCard,
  LoadingState,
  PageHeader,
  PageShell,
  RiskBadge,
  SectionPanel,
  StatusBadge,
  TypeBadge,
  formatDateTime,
  formatScore,
  parseUtcDate,
} from '../components/ui/AnalystUI';

function formatDuration(startStr, endStr) {
  const start = parseUtcDate(startStr);
  const end = parseUtcDate(endStr);
  if (!start || !end) return '—';
  const ms = end - start;
  if (Number.isNaN(ms) || ms < 0) return '—';
  if (ms < 1000) return `${ms}ms`;
  return `${(ms / 1000).toFixed(2)}s`;
}

export default function ScansPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const toast = useToast();
  const { user } = useAuth();
  const canMutate = user?.role !== 'AUDITOR';

  const [scans, setScans] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [searchQuery, setSearchQuery] = useState(() => searchParams.get('search') || searchParams.get('q') || searchParams.get('artifact') || '');
  const [riskFilter, setRiskFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [typeFilter, setTypeFilter] = useState('ALL');
  const [dateRange, setDateRange] = useState('ALL'); // ALL, 24H, 7D, 30D
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  // Side-by-side comparison state
  const [compareIds, setCompareIds] = useState([]);
  const [compareData, setCompareData] = useState(null);
  const [comparing, setComparing] = useState(false);

  const loadScans = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await scansApi.list({ limit: 200 });
      const list = res.data?.scans || [];
      setScans(list);
      list.forEach((s) => deviceCache.saveScan(s));
    } catch (err) {
      setError(apiErrorMessage(err, 'Failed to load scan history.'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadScans();
  }, []);

  useEffect(() => {
    const q = searchParams.get('search') || searchParams.get('q') || searchParams.get('artifact');
    if (q) setSearchQuery(q);
  }, [searchParams]);

  const filtered = useMemo(() => {
    const now = Date.now();
    const cutoff =
      dateRange === '24H' ? now - 86400000 : dateRange === '7D' ? now - 7 * 86400000 : dateRange === '30D' ? now - 30 * 86400000 : 0;

    return scans.filter((s) => {
      if (riskFilter !== 'ALL' && (s.risk_level || '').toUpperCase() !== riskFilter) return false;
      if (statusFilter !== 'ALL' && (s.status || '').toUpperCase() !== statusFilter) return false;
      if (typeFilter !== 'ALL' && !(s.scan_type || '').toUpperCase().includes(typeFilter)) return false;
      if (cutoff && s.started_at) {
        const started = parseUtcDate(s.started_at);
        if (started && started.getTime() < cutoff) return false;
      }

      const q = searchQuery.trim().toLowerCase();
      if (!q) return true;
      const fname = s.artifact?.original_filename || s.artifact_name || '';
      return (
        s.id?.toLowerCase().includes(q) ||
        s.artifact_id?.toLowerCase().includes(q) ||
        fname.toLowerCase().includes(q) ||
        (s.scan_type || '').toLowerCase().includes(q)
      );
    });
  }, [scans, riskFilter, statusFilter, typeFilter, dateRange, searchQuery]);

  useEffect(() => {
    setCurrentPage(1);
  }, [riskFilter, statusFilter, typeFilter, dateRange, searchQuery, pageSize]);

  const paginated = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filtered.slice(start, start + pageSize);
  }, [filtered, currentPage, pageSize]);

  const handleRescan = async (artifactId) => {
    try {
      toast.info('Starting new scan…');
      const res = await scansApi.create(artifactId);
      navigate(`/scans/${res.data.id}/progress`);
    } catch (err) {
      toast.error(apiErrorMessage(err, 'Failed to trigger rescan.'));
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await scansApi.delete(deleteTarget.id, true);
      deviceCache.deleteScan(deleteTarget.id);
      setScans((prev) => prev.filter((s) => s.id !== deleteTarget.id));
      toast.success('Scan deleted permanently.');
      setDeleteTarget(null);
    } catch (err) {
      toast.error(apiErrorMessage(err, 'Failed to delete scan.'));
    } finally {
      setDeleting(false);
    }
  };

  const toggleCompare = (scanId) => {
    setCompareData(null);
    setCompareIds((prev) => {
      if (prev.includes(scanId)) return prev.filter((id) => id !== scanId);
      if (prev.length >= 2) return [prev[1], scanId];
      return [...prev, scanId];
    });
  };

  const runCompare = async () => {
    if (compareIds.length !== 2) return;
    setComparing(true);
    try {
      const [a, b] = await Promise.all([scansApi.get(compareIds[0]), scansApi.get(compareIds[1])]);
      const rulesA = new Set((a.data.findings || []).map((f) => f.rule_id).filter(Boolean));
      const rulesB = new Set((b.data.findings || []).map((f) => f.rule_id).filter(Boolean));
      setCompareData({
        left: a.data,
        right: b.data,
        onlyLeft: [...rulesA].filter((r) => !rulesB.has(r)),
        onlyRight: [...rulesB].filter((r) => !rulesA.has(r)),
        shared: [...rulesA].filter((r) => rulesB.has(r)),
      });
    } catch (err) {
      toast.error(apiErrorMessage(err, 'Unable to load scan comparison details.'));
    } finally {
      setComparing(false);
    }
  };

  const criticalHigh = scans.filter((s) => ['CRITICAL', 'HIGH'].includes((s.risk_level || '').toUpperCase())).length;
  const cleanLow = scans.filter((s) => (s.risk_level || '').toUpperCase() === 'LOW').length;
  const completedCount = scans.filter((s) => s.status === 'COMPLETED').length;

  return (
    <PageShell>
      <PageHeader
        icon={History}
        title="Scan History"
        subtitle="Audit log of static artifact scans, durations, threat scores, and scan-to-scan comparisons."
        tone="#4f46e5"
        actions={
          <>
            {compareIds.length === 2 && (
              <button type="button" className="btn btn-secondary" onClick={runCompare} disabled={comparing} style={{ fontSize: '0.8rem' }}>
                <GitCompare size={14} />
                <span>{comparing ? 'Comparing…' : 'Compare Selected (2)'}</span>
              </button>
            )}
            <button type="button" className="btn btn-ghost" onClick={loadScans} style={{ fontSize: '0.8rem' }}>
              <RefreshCw size={14} className={loading ? 'spin' : undefined} />
              <span>Refresh</span>
            </button>
            {canMutate && (
              <button type="button" className="btn btn-primary" onClick={() => navigate('/upload')} style={{ fontSize: '0.8rem' }}>
                <UploadCloud size={15} />
                <span>New Scan</span>
              </button>
            )}
          </>
        }
      />

      <div className="asg-kpi-grid">
        <KpiCard icon={History} label="Total Scans" value={scans.length} hint="All recorded inspections" tone="#3b82f6" />
        <KpiCard icon={CheckCircle2} label="Completed" value={completedCount} hint="Reports ready for export" tone="#10b981" />
        <KpiCard icon={AlertTriangle} label="High / Critical" value={criticalHigh} hint="Escalated security risks" tone="#ef4444" />
        <KpiCard icon={Shield} label="Low Risk" value={cleanLow} hint="Passed baseline thresholds" tone="#059669" />
      </div>

      {/* Comparison Drawer */}
      {compareData && (
        <SectionPanel
          icon={GitCompare}
          title="Scan Result Comparison"
          subtitle="Rule and score delta between two selected scans"
          action={<button type="button" className="btn btn-ghost" onClick={() => setCompareData(null)} style={{ fontSize: '0.76rem' }}>Close</button>}
          style={{ marginBottom: '1.25rem' }}
        >
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 260px), 1fr))', gap: '1rem' }}>
            {[compareData.left, compareData.right].map((item, idx) => (
              <div key={item.id} style={{ padding: '0.9rem', borderRadius: 10, border: '1px solid var(--color-border)', background: 'var(--color-card-subtle-bg)' }}>
                <div style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--color-text-muted)', textTransform: 'uppercase' }}>
                  Scan {idx === 0 ? 'A' : 'B'} · <span className="font-mono">{item.id.slice(0, 8)}</span>
                </div>
                <div style={{ marginTop: 6, display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                  <RiskBadge level={item.risk_level} />
                  <span className="font-mono" style={{ fontWeight: 800 }}>{formatScore(item.risk_score)} pts</span>
                  <span style={{ fontSize: '0.78rem', color: 'var(--color-text-muted)' }}>({(item.findings || []).length} findings)</span>
                </div>
              </div>
            ))}
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '0.9rem', marginTop: '1rem', fontSize: '0.78rem' }}>
            <div><strong>Shared Rules ({compareData.shared.length}):</strong> <span className="font-mono">{compareData.shared.join(', ') || 'None'}</span></div>
            <div><strong>Only in Scan A ({compareData.onlyLeft.length}):</strong> <span className="font-mono">{compareData.onlyLeft.join(', ') || 'None'}</span></div>
            <div><strong>Only in Scan B ({compareData.onlyRight.length}):</strong> <span className="font-mono">{compareData.onlyRight.join(', ') || 'None'}</span></div>
          </div>
        </SectionPanel>
      )}

      {/* Filters Toolbar */}
      <div className="asg-toolbar">
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
          <div className="asg-filter-pills">
            {['ALL', 'CRITICAL', 'HIGH', 'MEDIUM', 'LOW'].map((r) => (
              <button key={r} type="button" onClick={() => setRiskFilter(r)} className={`asg-pill ${riskFilter === r ? 'asg-pill--active' : ''}`}>
                {r === 'ALL' ? 'All Risk' : r}
              </button>
            ))}
          </div>
          <select className="input" style={{ width: 'auto', padding: '0.35rem 0.65rem', fontSize: '0.78rem' }} value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)} aria-label="Filter by scan type">
            <option value="ALL">All Types</option>
            <option value="MODEL">Model</option>
            <option value="DATASET">Dataset</option>
            <option value="DEP">Dependency</option>
          </select>
          <select className="input" style={{ width: 'auto', padding: '0.35rem 0.65rem', fontSize: '0.78rem' }} value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} aria-label="Filter by status">
            <option value="ALL">All Status</option>
            <option value="COMPLETED">Completed</option>
            <option value="RUNNING">Running</option>
            <option value="FAILED">Failed</option>
          </select>
          <select className="input" style={{ width: 'auto', padding: '0.35rem 0.65rem', fontSize: '0.78rem' }} value={dateRange} onChange={(e) => setDateRange(e.target.value)} aria-label="Filter by date range">
            <option value="ALL">All Dates</option>
            <option value="24H">Last 24h</option>
            <option value="7D">Last 7 days</option>
            <option value="30D">Last 30 days</option>
          </select>
        </div>

        <div style={{ position: 'relative', width: 270, maxWidth: '100%' }}>
          <Search size={14} style={{ position: 'absolute', left: '0.75rem', top: '50%', transform: 'translateY(-50%)', color: 'var(--color-text-muted)' }} />
          <input
            type="text"
            className="input"
            placeholder="Search scan ID, artifact, type…"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            style={{ paddingLeft: '2.1rem', paddingTop: '0.38rem', paddingBottom: '0.38rem', fontSize: '0.8rem' }}
          />
        </div>
      </div>

      <SectionPanel noPadding>
        {loading ? (
          <LoadingState message="Loading scan history…" rows={6} />
        ) : error ? (
          <ErrorState message={error} onRetry={loadScans} />
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={History}
            title="No scans match your filters"
            description="Adjust your filters or upload an artifact to run a new zero-execution security scan."
          />
        ) : (
          <>
            <PaginationControl
              currentPage={currentPage}
              totalItems={filtered.length}
              pageSize={pageSize}
              onPageChange={setCurrentPage}
              onPageSizeChange={setPageSize}
              itemLabel="scans"
              position="top"
            />
            <div style={{ overflowX: 'auto' }}>
              <table className="table">
                <thead>
                  <tr>
                    <th style={{ width: 46 }}>#</th>
                    <th style={{ width: 38 }}>Cmp</th>
                    <th>Scan ID</th>
                    <th>Artifact</th>
                    <th>Type</th>
                    <th>Status</th>
                    <th>Risk Level</th>
                    <th>Score</th>
                    <th>Findings</th>
                    <th>Duration</th>
                    <th>Started</th>
                    <th style={{ textAlign: 'right' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {paginated.map((s, idx) => {
                    const rowNum = (currentPage - 1) * pageSize + idx + 1;
                    const checked = compareIds.includes(s.id);
                    const fname = s.artifact?.original_filename || s.artifact_name || 'Artifact';
                    return (
                      <tr key={s.id}>
                        <td className="font-mono tabular-nums" style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--color-text-muted)' }}>
                          {rowNum}
                        </td>
                        <td>
                          <input
                            type="checkbox"
                            checked={checked}
                            disabled={s.status !== 'COMPLETED'}
                            onChange={() => toggleCompare(s.id)}
                            title="Select up to 2 completed scans to compare"
                          />
                        </td>
                        <td className="font-mono" style={{ fontSize: '0.74rem', color: 'var(--color-text-muted)' }}>
                          {s.id.slice(0, 8)}
                        </td>
                        <td style={{ fontWeight: 600 }}>{fname}</td>
                        <td><TypeBadge type={s.scan_type} /></td>
                        <td><StatusBadge status={s.status} /></td>
                        <td><RiskBadge level={s.risk_level} compact /></td>
                        <td className="font-mono tabular-nums" style={{ fontWeight: 700 }}>{formatScore(s.risk_score)} pts</td>
                        <td className="tabular-nums">{s.findings_count ?? (s.findings ? s.findings.length : '—')}</td>
                        <td className="font-mono" style={{ fontSize: '0.76rem', color: 'var(--color-text-muted)' }}>
                          {formatDuration(s.started_at, s.completed_at)}
                        </td>
                        <td style={{ fontSize: '0.76rem', color: 'var(--color-text-muted)' }}>{formatDateTime(s.started_at)}</td>
                        <td style={{ textAlign: 'right' }}>
                          <div style={{ display: 'inline-flex', gap: '0.35rem' }}>
                            <button type="button" className="btn btn-ghost" style={{ padding: '0.28rem 0.55rem', fontSize: '0.75rem' }} onClick={() => navigate(`/scans/${s.id}`)}>
                              <Eye size={13} /> Open
                            </button>
                            {canMutate && s.artifact_id && (
                              <button type="button" className="btn btn-ghost" style={{ padding: '0.28rem 0.5rem', fontSize: '0.75rem' }} title="Rescan artifact" onClick={() => handleRescan(s.artifact_id)}>
                                <Play size={13} />
                              </button>
                            )}
                            {canMutate && (
                              <button type="button" className="btn btn-ghost" style={{ padding: '0.28rem 0.5rem', color: '#ef4444' }} title="Delete scan" onClick={() => setDeleteTarget(s)}>
                                <Trash2 size={13} />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <PaginationControl
              currentPage={currentPage}
              totalItems={filtered.length}
              pageSize={pageSize}
              onPageChange={setCurrentPage}
              itemLabel="scans"
              position="bottom"
            />
          </>
        )}
      </SectionPanel>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete Scan Record"
        subtitle="Permanently remove this scan and stored artifact file."
        danger
        busy={deleting}
        confirmLabel="Delete Permanently"
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
      >
        <p style={{ fontSize: '0.84rem', color: 'var(--color-text-muted)', lineHeight: 1.5 }}>
          Delete scan <span className="font-mono">{deleteTarget?.id?.slice(0, 8)}</span>? This action cannot be undone.
        </p>
      </ConfirmModal>
    </PageShell>
  );
}
