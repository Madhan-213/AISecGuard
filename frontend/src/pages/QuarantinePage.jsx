/**
 * AISecGuard — Quarantine Management Workspace
 * Displays quarantined artifacts, quarantine audit event reasons/history,
 * findings links, confirmed release workflow, and authorized deletion.
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  CheckCircle2,
  Eye,
  FileSearch,
  History,
  Layers,
  Lock,
  Percent,
  RefreshCw,
  ShieldAlert,
  Trash2,
  Unlock,
} from 'lucide-react';
import { apiErrorMessage, artifactsApi, scansApi } from '../api/client';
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
  TypeBadge,
  formatDateTime,
} from '../components/ui/AnalystUI';

export default function QuarantinePage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const toast = useToast();
  const { user } = useAuth();
  const canMutate = user?.role !== 'AUDITOR';
  const preselectedArtifact = searchParams.get('artifact');

  const [allArtifacts, setAllArtifacts] = useState([]);
  const [scansByArtifact, setScansByArtifact] = useState({});
  const [eventsByArtifact, setEventsByArtifact] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const [modal, setModal] = useState(null); // { mode: 'quarantine' | 'release', artifact }
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);

  const [historyModal, setHistoryModal] = useState(null); // { artifact, events }
  const [deleteTarget, setDeleteTarget] = useState(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [artRes, scanRes] = await Promise.all([
        artifactsApi.list({ limit: 200 }),
        scansApi.list({ limit: 200 }),
      ]);
      const arts = artRes.data?.artifacts || [];
      setAllArtifacts(arts);

      const scanMap = {};
      for (const s of scanRes.data?.scans || []) {
        if (!scanMap[s.artifact_id]) scanMap[s.artifact_id] = s;
      }
      setScansByArtifact(scanMap);

      const qArts = arts.filter((a) => a.status === 'QUARANTINED');
      const evtEntries = await Promise.allSettled(
        qArts.map((a) => artifactsApi.events(a.id).then((r) => [a.id, r.data || []]))
      );
      const evtMap = {};
      for (const res of evtEntries) {
        if (res.status === 'fulfilled') evtMap[res.value[0]] = res.value[1];
      }
      setEventsByArtifact(evtMap);

      if (preselectedArtifact && canMutate) {
        const target = arts.find((a) => a.id === preselectedArtifact);
        if (target && target.status !== 'QUARANTINED') {
          setModal({ mode: 'quarantine', artifact: target });
        }
      }
    } catch (err) {
      setError(apiErrorMessage(err, 'Unable to load quarantine inventory.'));
    } finally {
      setLoading(false);
    }
  }, [preselectedArtifact, canMutate]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const quarantined = useMemo(
    () => allArtifacts.filter((a) => a.status === 'QUARANTINED'),
    [allArtifacts]
  );

  const paginated = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return quarantined.slice(start, start + pageSize);
  }, [quarantined, currentPage, pageSize]);

  const handleConfirmAction = async () => {
    if (!modal || !reason.trim()) {
      toast.error('Please enter a justification reason for the audit trail.');
      return;
    }
    setBusy(true);
    try {
      if (modal.mode === 'quarantine') {
        await artifactsApi.quarantine(modal.artifact.id, reason.trim());
        deviceCache.quarantineArtifact(modal.artifact.id, reason.trim());
        toast.success(`Quarantined '${modal.artifact.original_filename}'.`);
      } else {
        await artifactsApi.release(modal.artifact.id, reason.trim());
        deviceCache.releaseArtifact(modal.artifact.id, reason.trim());
        toast.success(`Released '${modal.artifact.original_filename}' from quarantine.`);
      }
      setModal(null);
      setReason('');
      await loadData();
    } catch (err) {
      toast.error(apiErrorMessage(err, 'Quarantine operation failed.'));
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setBusy(true);
    try {
      await artifactsApi.delete(deleteTarget.id);
      toast.success(`Deleted '${deleteTarget.original_filename}'.`);
      setDeleteTarget(null);
      await loadData();
    } catch (err) {
      toast.error(apiErrorMessage(err, 'Failed to delete quarantined artifact.'));
    } finally {
      setBusy(false);
    }
  };

  const quarantineRate = allArtifacts.length ? Math.round((quarantined.length / allArtifacts.length) * 100) : 0;

  return (
    <PageShell>
      <PageHeader
        icon={Lock}
        title="Quarantine Management"
        subtitle="Containment vault isolating hazardous artifacts. Downloads are blocked server-side until formally released."
        tone="#ef4444"
        actions={
          <button type="button" className="btn btn-ghost" onClick={loadData} style={{ fontSize: '0.8rem' }}>
            <RefreshCw size={14} className={loading ? 'spin' : undefined} /> Refresh
          </button>
        }
      />

      <div className="asg-notice" style={{ background: 'rgba(239,68,68,0.06)', borderColor: 'rgba(239,68,68,0.24)' }}>
        <ShieldAlert size={16} style={{ color: '#ef4444', flexShrink: 0, marginTop: 1 }} />
        <div style={{ fontSize: '0.8rem', color: 'var(--color-text-muted)', lineHeight: 1.5 }}>
          <strong style={{ color: 'var(--color-text)' }}>Containment Policy Active:</strong> Quarantined artifacts are relocated to isolated storage (`uploads/quarantine/`), blocked from download (`HTTP 403`), and prevented from Ed25519 approval signing.
        </div>
      </div>

      <div className="asg-kpi-grid">
        <KpiCard icon={Lock} label="Quarantined Artifacts" value={quarantined.length} hint="Isolated in containment vault" tone="#ef4444" />
        <KpiCard icon={Layers} label="Total Workspace Artifacts" value={allArtifacts.length} hint="Active + quarantined inventory" tone="#3b82f6" />
        <KpiCard icon={Percent} label="Containment Rate" value={`${quarantineRate}%`} hint="Percentage currently isolated" tone={quarantineRate > 0 ? '#f59e0b' : '#10b981'} />
      </div>

      <SectionPanel title={`Isolated Artifacts (${quarantined.length})`} noPadding>
        {loading ? (
          <LoadingState message="Loading quarantine vault…" rows={4} />
        ) : error ? (
          <ErrorState message={error} onRetry={loadData} />
        ) : quarantined.length === 0 ? (
          <EmptyState
            icon={CheckCircle2}
            title="Zero Quarantined Artifacts"
            description="No artifacts are currently held in quarantine containment."
            tone="#10b981"
          />
        ) : (
          <>
            <PaginationControl
              currentPage={currentPage}
              totalItems={quarantined.length}
              pageSize={pageSize}
              onPageChange={setCurrentPage}
              onPageSizeChange={(sz) => {
                setPageSize(sz);
                setCurrentPage(1);
              }}
              itemLabel="quarantined artifacts"
              position="top"
            />
            <div style={{ overflowX: 'auto' }}>
              <table className="table">
                <thead>
                  <tr>
                    <th style={{ width: 46 }}>#</th>
                    <th>Artifact</th>
                    <th>Type</th>
                    <th>Risk Level</th>
                    <th>Quarantine Reason</th>
                    <th>Quarantined At</th>
                    <th style={{ textAlign: 'right' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {paginated.map((art, idx) => {
                    const latestScan = scansByArtifact[art.id];
                    const events = eventsByArtifact[art.id] || [];
                    const latestQ = [...events].reverse().find((e) => e.action === 'QUARANTINE');
                    return (
                      <tr key={art.id}>
                        <td className="font-mono tabular-nums" style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--color-text-muted)' }}>
                          {(currentPage - 1) * pageSize + idx + 1}
                        </td>
                        <td style={{ fontWeight: 600 }}>{art.original_filename}</td>
                        <td><TypeBadge type={art.artifact_type} /></td>
                        <td>{latestScan ? <RiskBadge level={latestScan.risk_level} compact /> : '—'}</td>
                        <td style={{ fontSize: '0.78rem', color: 'var(--color-text-muted)', maxWidth: 280 }}>
                          {latestQ?.reason || 'Manually or policy quarantined'}
                        </td>
                        <td style={{ fontSize: '0.76rem', color: 'var(--color-text-muted)' }}>
                          {formatDateTime(latestQ?.timestamp || art.uploaded_at)}
                        </td>
                        <td style={{ textAlign: 'right' }}>
                          <div style={{ display: 'inline-flex', gap: '0.35rem' }}>
                            {latestScan && (
                              <button type="button" className="btn btn-ghost" style={{ padding: '0.28rem 0.55rem', fontSize: '0.74rem' }} onClick={() => navigate(`/scans/${latestScan.id}`)}>
                                <FileSearch size={13} /> Findings
                              </button>
                            )}
                            <button type="button" className="btn btn-ghost" style={{ padding: '0.28rem 0.55rem', fontSize: '0.74rem' }} onClick={() => setHistoryModal({ artifact: art, events })}>
                              <History size={13} /> History
                            </button>
                            <button type="button" className="btn btn-ghost" style={{ padding: '0.28rem 0.5rem' }} onClick={() => navigate(`/artifacts/${art.id}`)}>
                              <Eye size={13} />
                            </button>
                            {canMutate && (
                              <>
                                <button
                                  type="button"
                                  className="btn btn-secondary"
                                  style={{ padding: '0.28rem 0.6rem', fontSize: '0.74rem', color: '#10b981' }}
                                  onClick={() => {
                                    setModal({ mode: 'release', artifact: art });
                                    setReason('');
                                  }}
                                >
                                  <Unlock size={13} /> Release
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-ghost"
                                  style={{ padding: '0.28rem 0.5rem', color: '#ef4444' }}
                                  onClick={() => setDeleteTarget(art)}
                                >
                                  <Trash2 size={13} />
                                </button>
                              </>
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
              totalItems={quarantined.length}
              pageSize={pageSize}
              onPageChange={setCurrentPage}
              itemLabel="quarantined artifacts"
              position="bottom"
            />
          </>
        )}
      </SectionPanel>

      {/* Quarantine / Release Confirmation Modal */}
      <ConfirmModal
        open={Boolean(modal)}
        title={modal?.mode === 'quarantine' ? 'Quarantine Artifact' : 'Release Artifact from Quarantine'}
        subtitle={modal?.artifact?.original_filename}
        danger={modal?.mode === 'quarantine'}
        busy={busy}
        confirmLabel={modal?.mode === 'quarantine' ? 'Confirm Quarantine' : 'Authorize Release'}
        onClose={() => { setModal(null); setReason(''); }}
        onConfirm={handleConfirmAction}
      >
        <label className="label" htmlFor="quarantine-reason">Audit Justification *</label>
        <textarea
          id="quarantine-reason"
          className="input"
          rows={3}
          placeholder={modal?.mode === 'quarantine' ? 'State security rationale for isolation…' : 'Document remediation verification before releasing…'}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
        />
      </ConfirmModal>

      {/* Quarantine History Modal */}
      <ConfirmModal
        open={Boolean(historyModal)}
        title={`Quarantine History · ${historyModal?.artifact?.original_filename}`}
        subtitle="Immutable chain-of-custody events"
        confirmLabel="Done"
        onClose={() => setHistoryModal(null)}
        onConfirm={() => setHistoryModal(null)}
      >
        {historyModal?.events?.length ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem', maxHeight: 260, overflowY: 'auto' }}>
            {historyModal.events.map((ev) => (
              <div key={ev.id} style={{ padding: '0.6rem 0.75rem', borderRadius: 8, border: '1px solid var(--color-border)', background: 'var(--color-card-subtle-bg)', fontSize: '0.78rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700 }}>
                  <span>{ev.action}</span>
                  <span style={{ color: 'var(--color-text-muted)', fontWeight: 500 }}>{formatDateTime(ev.timestamp)}</span>
                </div>
                <div style={{ color: 'var(--color-text-muted)', marginTop: 4 }}>{ev.reason}</div>
                {ev.actor_email && <div style={{ fontSize: '0.72rem', color: 'var(--color-text-muted)', marginTop: 2 }}>Actor: {ev.actor_email}</div>}
              </div>
            ))}
          </div>
        ) : (
          <div style={{ fontSize: '0.82rem', color: 'var(--color-text-muted)' }}>No quarantine audit records available.</div>
        )}
      </ConfirmModal>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete Quarantined Artifact"
        subtitle={deleteTarget?.original_filename}
        danger
        busy={busy}
        confirmLabel="Delete Permanently"
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
      >
        <p style={{ fontSize: '0.84rem', color: 'var(--color-text-muted)' }}>
          Permanently erase this quarantined file and its scan records?
        </p>
      </ConfirmModal>
    </PageShell>
  );
}
