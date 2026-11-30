/**
 * AISecGuard — Artifact Registry Page
 * Centralized inventory with search, type/risk filters, sorting, pagination,
 * deep-linked artifact detail modal, latest scan linkage, and authenticated downloads.
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  Download,
  Eye,
  Layers,
  Lock,
  Play,
  RefreshCw,
  Search,
  Trash2,
  UploadCloud,
  X,
} from 'lucide-react';
import { apiClient, apiErrorMessage, artifactsApi, scansApi } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import PaginationControl from '../components/PaginationControl';
import {
  ConfirmModal,
  CopyHashButton,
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
  formatBytes,
  formatDateTime,
  formatScore,
} from '../components/ui/AnalystUI';

export default function ArtifactRegistryPage() {
  const navigate = useNavigate();
  const { artifactId } = useParams();
  const toast = useToast();
  const { user } = useAuth();
  const canMutate = user?.role !== 'AUDITOR';

  const [artifacts, setArtifacts] = useState([]);
  const [scansByArtifact, setScansByArtifact] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [activeTab, setActiveTab] = useState('ALL'); // ALL, MODEL, DATASET, DEPENDENCY
  const [riskFilter, setRiskFilter] = useState('ALL');
  const [sortBy, setSortBy] = useState('NEWEST'); // NEWEST, NAME, SIZE
  const [searchQuery, setSearchQuery] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const [selectedArtifact, setSelectedArtifact] = useState(null);
  const [artifactScans, setArtifactScans] = useState([]);
  const [loadingScans, setLoadingScans] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [artRes, scanRes] = await Promise.all([
        artifactsApi.list({ limit: 200 }),
        scansApi.list({ limit: 200 }),
      ]);
      setArtifacts(artRes.data?.artifacts || []);
      const map = {};
      for (const s of scanRes.data?.scans || []) {
        if (!map[s.artifact_id]) map[s.artifact_id] = s;
      }
      setScansByArtifact(map);
    } catch (err) {
      setError(apiErrorMessage(err, 'Failed to load artifact registry.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const openDetails = useCallback(async (artifact) => {
    setSelectedArtifact(artifact);
    setLoadingScans(true);
    try {
      const res = await scansApi.list({ artifact_id: artifact.id, limit: 20 });
      setArtifactScans(res.data?.scans || []);
    } catch {
      setArtifactScans([]);
    } finally {
      setLoadingScans(false);
    }
  }, []);

  useEffect(() => {
    if (!artifactId) return;
    const found = artifacts.find((a) => a.id === artifactId);
    if (found) {
      openDetails(found);
    } else if (!loading) {
      artifactsApi.get(artifactId).then((r) => openDetails(r.data)).catch(() => {});
    }
  }, [artifactId, artifacts, loading, openDetails]);

  const handleDownload = async (artifact) => {
    if (artifact.status === 'QUARANTINED') {
      toast.error('Quarantined artifacts are blocked from download.');
      return;
    }
    try {
      const res = await apiClient.get(`/api/v1/artifacts/${artifact.id}/download`, { responseType: 'blob' });
      const url = URL.createObjectURL(res.data);
      const a = document.createElement('a');
      a.href = url;
      a.download = artifact.original_filename;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      toast.error(apiErrorMessage(err, 'Download blocked or unavailable.'));
    }
  };

  const handleTriggerScan = async (id) => {
    try {
      toast.info('Starting security scan…');
      const res = await scansApi.create(id);
      navigate(`/scans/${res.data.id}/progress`);
    } catch (err) {
      toast.error(apiErrorMessage(err, 'Failed to start scan.'));
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await artifactsApi.delete(deleteTarget.id);
      setArtifacts((prev) => prev.filter((a) => a.id !== deleteTarget.id));
      if (selectedArtifact?.id === deleteTarget.id) setSelectedArtifact(null);
      toast.success(`Artifact '${deleteTarget.original_filename}' deleted.`);
      setDeleteTarget(null);
    } catch (err) {
      toast.error(apiErrorMessage(err, 'Failed to delete artifact.'));
    } finally {
      setDeleting(false);
    }
  };

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = artifacts.filter((a) => {
      if (activeTab !== 'ALL' && (a.artifact_type || '').toUpperCase() !== activeTab) return false;
      const latest = scansByArtifact[a.id];
      if (riskFilter !== 'ALL' && (latest?.risk_level || '').toUpperCase() !== riskFilter) return false;
      if (!q) return true;
      return (
        a.original_filename?.toLowerCase().includes(q) ||
        a.sha256?.toLowerCase().includes(q) ||
        a.artifact_type?.toLowerCase().includes(q)
      );
    });

    if (sortBy === 'NAME') list.sort((a, b) => (a.original_filename || '').localeCompare(b.original_filename || ''));
    else if (sortBy === 'SIZE') list.sort((a, b) => (b.file_size || 0) - (a.file_size || 0));
    return list;
  }, [artifacts, scansByArtifact, activeTab, riskFilter, searchQuery, sortBy]);

  useEffect(() => {
    setCurrentPage(1);
  }, [activeTab, riskFilter, searchQuery, sortBy, pageSize]);

  const paginated = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filtered.slice(start, start + pageSize);
  }, [filtered, currentPage, pageSize]);

  const stats = useMemo(() => {
    let models = 0;
    let datasets = 0;
    let deps = 0;
    let quarantined = 0;
    for (const a of artifacts) {
      const t = (a.artifact_type || '').toUpperCase();
      if (t === 'MODEL') models++;
      else if (t === 'DATASET') datasets++;
      else if (t === 'DEPENDENCY') deps++;
      if (a.status === 'QUARANTINED') quarantined++;
    }
    return { total: artifacts.length, models, datasets, deps, quarantined };
  }, [artifacts]);

  return (
    <PageShell>
      <PageHeader
        icon={Layers}
        title="Artifact Registry"
        subtitle="Centralized inventory of uploaded models, datasets, and dependency manifests with ownership and quarantine enforcement."
        tone="#4f46e5"
        actions={
          <>
            <button type="button" className="btn btn-ghost" onClick={loadData} style={{ fontSize: '0.8rem' }}>
              <RefreshCw size={14} className={loading ? 'spin' : undefined} /> Refresh
            </button>
            {canMutate && (
              <button type="button" className="btn btn-primary" onClick={() => navigate('/upload')} style={{ fontSize: '0.8rem' }}>
                <UploadCloud size={15} /> Upload Artifact
              </button>
            )}
          </>
        }
      />

      <div className="asg-kpi-grid">
        <KpiCard icon={Layers} label="Total Artifacts" value={stats.total} hint="Registered in workspace" tone="#4f46e5" />
        <KpiCard icon={Layers} label="Models" value={stats.models} hint="Serialized weights & graphs" tone="#6366f1" onClick={() => setActiveTab('MODEL')} />
        <KpiCard icon={Layers} label="Datasets & Deps" value={stats.datasets + stats.deps} hint={`${stats.datasets} datasets · ${stats.deps} manifests`} tone="#0ea5e9" />
        <KpiCard icon={Lock} label="Quarantined" value={stats.quarantined} hint="Downloads blocked" tone="#ef4444" onClick={() => navigate('/quarantine')} />
      </div>

      {/* Filters & Sort */}
      <div className="asg-toolbar">
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
          <div className="asg-filter-pills">
            {['ALL', 'MODEL', 'DATASET', 'DEPENDENCY'].map((tab) => (
              <button key={tab} type="button" onClick={() => setActiveTab(tab)} className={`asg-pill ${activeTab === tab ? 'asg-pill--active' : ''}`}>
                {tab === 'ALL' ? 'All Assets' : tab}
              </button>
            ))}
          </div>
          <select className="input" style={{ width: 'auto', padding: '0.35rem 0.65rem', fontSize: '0.78rem' }} value={riskFilter} onChange={(e) => setRiskFilter(e.target.value)} aria-label="Filter by risk">
            <option value="ALL">All Risk Levels</option>
            <option value="CRITICAL">Critical</option>
            <option value="HIGH">High</option>
            <option value="MEDIUM">Medium</option>
            <option value="LOW">Low</option>
          </select>
          <select className="input" style={{ width: 'auto', padding: '0.35rem 0.65rem', fontSize: '0.78rem' }} value={sortBy} onChange={(e) => setSortBy(e.target.value)} aria-label="Sort artifacts">
            <option value="NEWEST">Sort: Upload Date</option>
            <option value="NAME">Sort: Name</option>
            <option value="SIZE">Sort: File Size</option>
          </select>
        </div>

        <div style={{ position: 'relative', width: 270, maxWidth: '100%' }}>
          <Search size={14} style={{ position: 'absolute', left: '0.75rem', top: '50%', transform: 'translateY(-50%)', color: 'var(--color-text-muted)' }} />
          <input
            type="text"
            className="input"
            placeholder="Search filename or SHA-256…"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            style={{ paddingLeft: '2.1rem', paddingTop: '0.38rem', paddingBottom: '0.38rem', fontSize: '0.8rem' }}
          />
        </div>
      </div>

      <SectionPanel noPadding>
        {loading ? (
          <LoadingState message="Loading artifact registry…" rows={6} />
        ) : error ? (
          <ErrorState message={error} onRetry={loadData} />
        ) : filtered.length === 0 ? (
          <EmptyState icon={Layers} title="No matching artifacts" description="Upload a model, dataset, or dependency file or clear your filters." />
        ) : (
          <>
            <PaginationControl
              currentPage={currentPage}
              totalItems={filtered.length}
              pageSize={pageSize}
              onPageChange={setCurrentPage}
              onPageSizeChange={setPageSize}
              itemLabel="artifacts"
              position="top"
            />
            <div style={{ overflowX: 'auto' }}>
              <table className="table">
                <thead>
                  <tr>
                    <th style={{ width: 46 }}>#</th>
                    <th>Artifact Name</th>
                    <th>Type</th>
                    <th>Size</th>
                    <th>SHA-256 Fingerprint</th>
                    <th>Latest Risk</th>
                    <th>Status</th>
                    <th>Uploaded</th>
                    <th style={{ textAlign: 'right' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {paginated.map((art, idx) => {
                    const rowNum = (currentPage - 1) * pageSize + idx + 1;
                    const latest = scansByArtifact[art.id];
                    const isQuarantined = art.status === 'QUARANTINED';
                    return (
                      <tr key={art.id}>
                        <td className="font-mono tabular-nums" style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--color-text-muted)' }}>
                          {rowNum}
                        </td>
                        <td style={{ fontWeight: 600 }}>{art.original_filename}</td>
                        <td><TypeBadge type={art.artifact_type} /></td>
                        <td className="tabular-nums">{formatBytes(art.file_size)}</td>
                        <td><CopyHashButton value={art.sha256} truncateLen={10} /></td>
                        <td>{latest ? <RiskBadge level={latest.risk_level} compact /> : <span style={{ fontSize: '0.74rem', color: 'var(--color-text-muted)' }}>—</span>}</td>
                        <td><StatusBadge status={art.status} /></td>
                        <td style={{ fontSize: '0.76rem', color: 'var(--color-text-muted)' }}>{formatDateTime(art.uploaded_at)}</td>
                        <td style={{ textAlign: 'right' }}>
                          <div style={{ display: 'inline-flex', gap: '0.3rem' }}>
                            <button type="button" className="btn btn-ghost" style={{ padding: '0.28rem 0.55rem', fontSize: '0.74rem' }} onClick={() => openDetails(art)}>
                              <Eye size={13} /> Details
                            </button>
                            {!isQuarantined && (
                              <button type="button" className="btn btn-ghost" style={{ padding: '0.28rem 0.5rem' }} title="Download original file" onClick={() => handleDownload(art)}>
                                <Download size={13} />
                              </button>
                            )}
                            {canMutate && (
                              <button type="button" className="btn btn-ghost" style={{ padding: '0.28rem 0.5rem', color: 'var(--color-primary)' }} title="Run new scan" onClick={() => handleTriggerScan(art.id)}>
                                <Play size={13} />
                              </button>
                            )}
                            {canMutate && (
                              <button type="button" className="btn btn-ghost" style={{ padding: '0.28rem 0.5rem', color: '#ef4444' }} title="Delete artifact" onClick={() => setDeleteTarget(art)}>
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
              itemLabel="artifacts"
              position="bottom"
            />
          </>
        )}
      </SectionPanel>

      {/* Artifact Detail Modal */}
      {selectedArtifact && (
        <div
          style={{ position: 'fixed', inset: 0, zIndex: 1100, background: 'var(--color-modal-backdrop)', backdropFilter: 'blur(6px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem' }}
          onClick={() => setSelectedArtifact(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{ width: '100%', maxWidth: 680, maxHeight: '88vh', overflowY: 'auto', background: 'var(--color-modal-bg)', border: '1px solid var(--color-border)', borderRadius: 14, padding: '1.5rem' }}
          >
            <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: '1rem' }}>
              <div>
                <h2 style={{ fontSize: '1.15rem', fontWeight: 800, margin: 0 }}>{selectedArtifact.original_filename}</h2>
                <div style={{ display: 'flex', gap: '0.45rem', marginTop: 6 }}>
                  <TypeBadge type={selectedArtifact.artifact_type} />
                  <StatusBadge status={selectedArtifact.status} />
                </div>
              </div>
              <button type="button" onClick={() => setSelectedArtifact(null)} style={{ background: 'none', border: 'none', color: 'var(--color-text-muted)', cursor: 'pointer' }}>
                <X size={18} />
              </button>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem', padding: '0.9rem', borderRadius: 10, background: 'var(--color-card-subtle-bg)', border: '1px solid var(--color-border)', fontSize: '0.8rem', marginBottom: '1rem' }}>
              <div><span style={{ color: 'var(--color-text-muted)' }}>Size:</span> <strong>{formatBytes(selectedArtifact.file_size)}</strong></div>
              <div><span style={{ color: 'var(--color-text-muted)' }}>Uploaded:</span> <strong>{formatDateTime(selectedArtifact.uploaded_at)}</strong></div>
              <div style={{ gridColumn: '1 / -1' }}>
                <div style={{ color: 'var(--color-text-muted)', marginBottom: 4 }}>SHA-256 Digest</div>
                <CopyHashButton value={selectedArtifact.sha256} truncateLen={0} />
              </div>
            </div>

            <h3 style={{ fontSize: '0.88rem', fontWeight: 700, marginBottom: '0.6rem' }}>Scan History</h3>
            {loadingScans ? (
              <LoadingState message="Loading artifact scans…" rows={2} />
            ) : artifactScans.length === 0 ? (
              <div style={{ fontSize: '0.8rem', color: 'var(--color-text-muted)', padding: '1rem 0' }}>No scans recorded for this artifact yet.</div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                {artifactScans.map((sc) => (
                  <div key={sc.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0.65rem 0.85rem', borderRadius: 8, border: '1px solid var(--color-border)', background: 'var(--color-card-subtle-bg)', fontSize: '0.78rem' }}>
                    <div>
                      <span className="font-mono" style={{ fontWeight: 700 }}>{sc.id.slice(0, 8)}</span> · {formatDateTime(sc.started_at)}
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                      <RiskBadge level={sc.risk_level} compact />
                      <span className="font-mono" style={{ fontWeight: 700 }}>{formatScore(sc.risk_score)} pts</span>
                      <button type="button" className="btn btn-secondary" style={{ fontSize: '0.72rem', padding: '0.24rem 0.55rem' }} onClick={() => navigate(`/scans/${sc.id}`)}>
                        Report
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '1.25rem' }}>
              {selectedArtifact.status !== 'QUARANTINED' && (
                <button type="button" className="btn btn-secondary" onClick={() => handleDownload(selectedArtifact)}>
                  <Download size={14} /> Download
                </button>
              )}
              {canMutate && (
                <button type="button" className="btn btn-primary" onClick={() => handleTriggerScan(selectedArtifact.id)}>
                  <Play size={14} /> Run New Scan
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete Artifact"
        subtitle="Deletes the stored file and all associated scan histories."
        danger
        busy={deleting}
        confirmLabel="Delete Permanently"
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
      >
        <p style={{ fontSize: '0.84rem', color: 'var(--color-text-muted)' }}>
          Permanently delete <strong>{deleteTarget?.original_filename}</strong>?
        </p>
      </ConfirmModal>
    </PageShell>
  );
}
