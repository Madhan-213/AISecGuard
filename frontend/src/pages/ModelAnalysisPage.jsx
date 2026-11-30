/**
 * AISecGuard — Model Security Analysis Workspace
 * Static inspection view for AI models (.pkl, .pt, .pth, .safetensors, .onnx, .h5, .joblib, .bin, .zip).
 * Never deserializes or executes untrusted model files.
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Cpu,
  Eye,
  FileCode,
  Play,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Terminal,
  UploadCloud,
} from 'lucide-react';
import { apiErrorMessage, artifactsApi, findingsApi, scansApi, systemApi } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import PaginationControl from '../components/PaginationControl';
import {
  CopyHashButton,
  EmptyState,
  ErrorState,
  KpiCard,
  LoadingState,
  PageHeader,
  PageShell,
  RiskBadge,
  SectionPanel,
  SeverityBadge,
  StaticAnalysisBanner,
  StatusBadge,
  formatBytes,
  formatScore,
} from '../components/ui/AnalystUI';

function getFormatSafety(ext) {
  const e = (ext || '').toLowerCase();
  if (e === '.safetensors') return { label: 'SafeTensors (Zero-Exec Header)', color: '#10b981' };
  if (e === '.onnx') return { label: 'ONNX Protobuf Graph', color: '#0ea5e9' };
  if (e === '.pt' || e === '.pth') return { label: 'PyTorch Archive (ZIP + Pickle check)', color: '#f97316' };
  if (e === '.pkl' || e === '.pickle' || e === '.joblib') return { label: 'Pickle Serialization (High Risk Format)', color: '#ef4444' };
  if (e === '.zip') return { label: 'HF / Archive Bundle', color: '#6366f1' };
  return { label: e || 'Model Binary', color: '#64748b' };
}

export default function ModelAnalysisPage() {
  const navigate = useNavigate();
  const toast = useToast();
  const { user } = useAuth();
  const canScan = user?.role !== 'AUDITOR';

  const [models, setModels] = useState([]);
  const [scansByArtifact, setScansByArtifact] = useState({});
  const [modelFindings, setModelFindings] = useState([]);
  const [supportedExts, setSupportedExts] = useState(['.pkl', '.joblib', '.h5', '.pt', '.pth', '.onnx', '.bin', '.safetensors', '.zip']);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [searchQuery, setSearchQuery] = useState('');
  const [severityFilter, setSeverityFilter] = useState('ALL');
  const [selectedFinding, setSelectedFinding] = useState(null);
  const [modelsPage, setModelsPage] = useState(1);
  const [modelsPageSize, setModelsPageSize] = useState(10);
  const [findingsPage, setFindingsPage] = useState(1);
  const [findingsPageSize, setFindingsPageSize] = useState(10);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [artRes, scanRes, findRes, sysRes] = await Promise.all([
        artifactsApi.list({ artifact_type: 'MODEL', limit: 200 }),
        scansApi.list({ scan_type: 'MODEL', limit: 200 }),
        findingsApi.list({ limit: 250 }),
        systemApi.info().catch(() => null),
      ]);

      const arts = artRes.data?.artifacts || [];
      setModels(arts);

      const latestMap = {};
      for (const s of scanRes.data?.scans || []) {
        if (!latestMap[s.artifact_id]) latestMap[s.artifact_id] = s;
      }
      setScansByArtifact(latestMap);

      const modelScanIds = new Set((scanRes.data?.scans || []).map((s) => s.id));
      const relevantFindings = (findRes.data?.findings || []).filter(
        (f) => modelScanIds.has(f.scan_id) || (f.rule_id || '').startsWith('MODEL-')
      );
      setModelFindings(relevantFindings);

      const modelScanner = sysRes?.data?.scanners?.find((s) => s.artifact_type === 'MODEL');
      if (modelScanner?.extensions?.length) setSupportedExts(modelScanner.extensions);
    } catch (err) {
      setError(apiErrorMessage(err, 'Failed to load model analysis workspace.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleScan = async (artifactId) => {
    try {
      toast.info('Triggering zero-execution model scan…');
      const res = await scansApi.create(artifactId);
      navigate(`/scans/${res.data.id}/progress`);
    } catch (err) {
      toast.error(apiErrorMessage(err, 'Unable to start model scan.'));
    }
  };

  const filteredModels = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return models.filter((m) => {
      const latest = scansByArtifact[m.id];
      if (severityFilter !== 'ALL' && (latest?.risk_level || '').toUpperCase() !== severityFilter) return false;
      if (!q) return true;
      return m.original_filename?.toLowerCase().includes(q) || m.sha256?.toLowerCase().includes(q);
    });
  }, [models, scansByArtifact, searchQuery, severityFilter]);

  useEffect(() => {
    setModelsPage(1);
  }, [searchQuery, severityFilter, modelsPageSize]);

  const paginatedModels = useMemo(() => {
    const start = (modelsPage - 1) * modelsPageSize;
    return filteredModels.slice(start, start + modelsPageSize);
  }, [filteredModels, modelsPage, modelsPageSize]);

  const paginatedModelFindings = useMemo(() => {
    const start = (findingsPage - 1) * findingsPageSize;
    return modelFindings.slice(start, start + findingsPageSize);
  }, [modelFindings, findingsPage, findingsPageSize]);

  const opcodeFindings = modelFindings.filter((f) => ['MODEL-001', 'MODEL-002', 'MODEL-003', 'MODEL-012'].includes(f.rule_id));
  const quarantinedCount = models.filter((m) => m.status === 'QUARANTINED').length;
  const highCritCount = models.filter((m) => ['CRITICAL', 'HIGH'].includes((scansByArtifact[m.id]?.risk_level || '').toUpperCase())).length;

  return (
    <PageShell>
      <PageHeader
        icon={Cpu}
        title="Model Security Analysis"
        subtitle="Static Pickle opcode disassembly, PyTorch ZIP inspection, SafeTensors header checks, and ONNX graph validation."
        tone="#6366f1"
        actions={
          <>
            <button type="button" className="btn btn-ghost" onClick={loadData} style={{ fontSize: '0.8rem' }}>
              <RefreshCw size={14} className={loading ? 'spin' : undefined} /> Refresh
            </button>
            {canScan && (
              <button type="button" className="btn btn-primary" onClick={() => navigate('/upload')} style={{ fontSize: '0.8rem' }}>
                <UploadCloud size={15} /> Scan Model
              </button>
            )}
          </>
        }
      />

      <StaticAnalysisBanner>
        <strong style={{ color: 'var(--color-text)' }}>Never Deserialized:</strong> Pickle, Joblib, and PyTorch archives are disassembled statically via Python <code className="font-mono">pickletools</code> without calling <code className="font-mono">pickle.load()</code> or <code className="font-mono">torch.load()</code>. Supported extensions: <span className="font-mono">{supportedExts.join(', ')}</span>.
      </StaticAnalysisBanner>

      <div className="asg-kpi-grid">
        <KpiCard icon={Cpu} label="Ingested Models" value={models.length} hint={`${supportedExts.length} supported formats`} tone="#6366f1" />
        <KpiCard icon={Terminal} label="Serialization / Opcode Flags" value={opcodeFindings.length} hint="MODEL-001/002/003/012 findings" tone="#ef4444" />
        <KpiCard icon={ShieldAlert} label="High / Critical Models" value={highCritCount} hint="Latest scan HIGH or CRITICAL" tone="#f97316" />
        <KpiCard icon={ShieldCheck} label="Quarantined Models" value={quarantinedCount} hint="Isolated in vault" tone="#dc2626" />
      </div>

      {/* Filters */}
      <div className="asg-toolbar">
        <div className="asg-filter-pills">
          {['ALL', 'CRITICAL', 'HIGH', 'MEDIUM', 'LOW'].map((s) => (
            <button key={s} type="button" onClick={() => setSeverityFilter(s)} className={`asg-pill ${severityFilter === s ? 'asg-pill--active' : ''}`}>
              {s === 'ALL' ? 'All Risk Tiers' : s}
            </button>
          ))}
        </div>
        <div style={{ position: 'relative', width: 280, maxWidth: '100%' }}>
          <Search size={14} style={{ position: 'absolute', left: '0.75rem', top: '50%', transform: 'translateY(-50%)', color: 'var(--color-text-muted)' }} />
          <input
            type="text"
            className="input"
            placeholder="Search model filename or SHA-256…"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            style={{ paddingLeft: '2.1rem', paddingTop: '0.38rem', paddingBottom: '0.38rem', fontSize: '0.8rem' }}
          />
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1.45fr) minmax(min(100%, 300px), 1fr)', gap: '1.25rem', alignItems: 'start' }} className="dashboard-main-grid">
        <SectionPanel title={`Model Artifacts (${filteredModels.length})`} subtitle="Latest scan status, format resilience, and integrity hash" noPadding>
          {loading ? (
            <LoadingState message="Loading model inventory…" rows={5} />
          ) : error ? (
            <ErrorState message={error} onRetry={loadData} />
          ) : filteredModels.length === 0 ? (
            <EmptyState
              icon={Cpu}
              title="No model artifacts found"
              description="Upload a .pkl, .pt, .pth, .safetensors, .onnx, or .zip bundle to inspect serialization risks."
            />
          ) : (
            <>
              <PaginationControl
                currentPage={modelsPage}
                totalItems={filteredModels.length}
                pageSize={modelsPageSize}
                onPageChange={setModelsPage}
                onPageSizeChange={setModelsPageSize}
                itemLabel="models"
                position="top"
              />
              <div style={{ overflowX: 'auto' }}>
                <table className="table">
                  <thead>
                    <tr>
                      <th style={{ width: 46 }}>#</th>
                      <th>Model File</th>
                      <th>Format Safety</th>
                      <th>SHA-256</th>
                      <th>Risk</th>
                      <th>Status</th>
                      <th style={{ textAlign: 'right' }}>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {paginatedModels.map((m, idx) => {
                      const latest = scansByArtifact[m.id];
                      const safety = getFormatSafety(m.file_extension);
                      return (
                        <tr key={m.id}>
                          <td className="font-mono tabular-nums" style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--color-text-muted)' }}>
                            {(modelsPage - 1) * modelsPageSize + idx + 1}
                          </td>
                        <td>
                          <div style={{ fontWeight: 600 }}>{m.original_filename}</div>
                          <div style={{ fontSize: '0.72rem', color: 'var(--color-text-muted)' }}>
                            {formatBytes(m.file_size)} · {m.file_extension}
                          </div>
                        </td>
                        <td>
                          <span style={{ fontSize: '0.75rem', fontWeight: 600, color: safety.color }}>{safety.label}</span>
                        </td>
                        <td><CopyHashButton value={m.sha256} truncateLen={10} /></td>
                        <td>
                          {latest ? (
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                              <RiskBadge level={latest.risk_level} compact />
                              <span className="font-mono" style={{ fontSize: '0.72rem', fontWeight: 700 }}>{formatScore(latest.risk_score)}</span>
                            </div>
                          ) : (
                            <span style={{ fontSize: '0.74rem', color: 'var(--color-text-muted)' }}>Not scanned</span>
                          )}
                        </td>
                        <td><StatusBadge status={m.status} /></td>
                        <td style={{ textAlign: 'right' }}>
                          <div style={{ display: 'inline-flex', gap: '0.35rem' }}>
                            {latest && (
                              <button type="button" className="btn btn-ghost" style={{ padding: '0.28rem 0.55rem', fontSize: '0.74rem' }} onClick={() => navigate(`/scans/${latest.id}`)}>
                                <Eye size={13} /> Report
                              </button>
                            )}
                            {canScan && (
                              <button type="button" className="btn btn-secondary" style={{ padding: '0.28rem 0.55rem', fontSize: '0.74rem' }} onClick={() => handleScan(m.id)}>
                                <Play size={12} /> Scan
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
                currentPage={modelsPage}
                totalItems={filteredModels.length}
                pageSize={modelsPageSize}
                onPageChange={setModelsPage}
                itemLabel="models"
                position="bottom"
              />
            </>
          )}
        </SectionPanel>

        <SectionPanel title={`Model Findings Feed (${modelFindings.length})`} subtitle="Opcode, callable, and format serialization indicators" noPadding>
          {modelFindings.length === 0 ? (
            <EmptyState icon={ShieldCheck} title="No model findings" description="Scanned models have not triggered serialization or opcode rules." tone="#10b981" />
          ) : (
            <>
              <PaginationControl
                currentPage={findingsPage}
                totalItems={modelFindings.length}
                pageSize={findingsPageSize}
                onPageChange={setFindingsPage}
                onPageSizeChange={(sz) => {
                  setFindingsPageSize(sz);
                  setFindingsPage(1);
                }}
                itemLabel="findings"
                position="top"
              />
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem', padding: '0.85rem' }}>
                {paginatedModelFindings.map((f, idx) => {
                  const active = selectedFinding?.id === f.id;
                  const rowNum = (findingsPage - 1) * findingsPageSize + idx + 1;
                  return (
                    <div
                      key={f.id}
                      onClick={() => setSelectedFinding(active ? null : f)}
                      style={{
                        padding: '0.7rem 0.85rem',
                        borderRadius: 9,
                        border: `1px solid ${active ? 'var(--color-primary)' : 'var(--color-border)'}`,
                        background: 'var(--color-card-subtle-bg)',
                        cursor: 'pointer',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                          <span className="font-mono" style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--color-text-muted)' }}>#{rowNum}</span>
                          <span className="font-mono" style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--color-primary)' }}>{f.rule_id}</span>
                        </div>
                        <SeverityBadge level={f.severity} compact />
                      </div>
                    <div style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--color-text)', marginTop: 4 }}>{f.title}</div>
                    {active && (
                      <div style={{ marginTop: '0.6rem', paddingTop: '0.6rem', borderTop: '1px solid var(--color-border)', fontSize: '0.76rem' }}>
                        <p style={{ color: 'var(--color-text-muted)', marginBottom: 6 }}>{f.description}</p>
                        {f.evidence && (
                          <pre style={{ background: 'var(--color-code-bg)', padding: '0.5rem', borderRadius: 6, overflowX: 'auto', fontSize: '0.72rem', marginBottom: 6 }}>
                            {f.evidence}
                          </pre>
                        )}
                        {f.recommendation && <div style={{ color: '#10b981', fontWeight: 600 }}>{f.recommendation}</div>}
                        {f.scan_id && (
                          <button type="button" className="btn btn-ghost" style={{ marginTop: 6, fontSize: '0.72rem', padding: '0.2rem 0.5rem' }} onClick={(e) => { e.stopPropagation(); navigate(`/scans/${f.scan_id}`); }}>
                            <FileCode size={12} /> Open Scan Report
                          </button>
                        )}
                      </div>
                    )}
                    </div>
                  );
                })}
              </div>
              <PaginationControl
                currentPage={findingsPage}
                totalItems={modelFindings.length}
                pageSize={findingsPageSize}
                onPageChange={setFindingsPage}
                itemLabel="findings"
                position="bottom"
              />
            </>
          )}
        </SectionPanel>
      </div>
    </PageShell>
  );
}
