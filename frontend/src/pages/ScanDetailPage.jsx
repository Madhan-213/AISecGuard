/**
 * AISecGuard — Scan Detail & Remediation Report
 * Uses tokenStorage for authenticated report exports and integrates SupplyChainPanel.
 */

import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  ChevronDown,
  ChevronRight,
  Download,
  FileCode,
  FileSearch,
  Lock,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { apiErrorMessage, artifactsApi, scansApi, tokenStorage } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import SupplyChainPanel from '../components/supply/SupplyChainPanel';
import PaginationControl from '../components/PaginationControl';
import { deviceCache } from '../utils/deviceCache';
import {
  ConfirmModal,
  CopyHashButton,
  EmptyState,
  ErrorState,
  InvestigationStatusBadge,
  LoadingState,
  PageHeader,
  PageShell,
  RiskBadge,
  SectionPanel,
  SeverityBadge,
  StatusBadge,
  TypeBadge,
  formatBytes,
  formatDateTime,
} from '../components/ui/AnalystUI';

const SEVERITY_ORDER = ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW', 'INFORMATIONAL'];

function FindingAccordionItem({ finding, rowNumber, onInvestigate }) {
  const [open, setOpen] = useState(false);
  return (
    <div
      style={{
        border: '1px solid var(--color-border)',
        borderRadius: 10,
        marginBottom: '0.75rem',
        background: open ? 'var(--color-surface)' : 'var(--color-card-subtle-bg)',
        overflow: 'hidden',
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '0.6rem',
          padding: '0.55rem 0.9rem',
        }}
      >
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          style={{
            flex: 1,
            display: 'flex',
            alignItems: 'center',
            gap: '0.65rem',
            flexWrap: 'wrap',
            padding: '0.3rem 0.15rem',
            background: 'transparent',
            border: 'none',
            color: 'var(--color-text)',
            cursor: 'pointer',
            textAlign: 'left',
            minWidth: 0,
          }}
        >
          {open ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
          {rowNumber != null && (
            <span className="font-mono tabular-nums" style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--color-text-muted)' }}>
              #{rowNumber}
            </span>
          )}
          <SeverityBadge level={finding.severity} compact />
          <InvestigationStatusBadge status={finding.investigation_status} compact />
          {finding.rule_id && (
            <span className="font-mono" style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--color-primary)' }}>
              {finding.rule_id}
            </span>
          )}
          <span style={{ fontWeight: 600, fontSize: '0.88rem' }}>{finding.title}</span>
        </button>

        <button
          type="button"
          className="btn btn-secondary"
          onClick={() => onInvestigate(finding.id)}
          style={{ fontSize: '0.74rem', padding: '0.32rem 0.7rem', flexShrink: 0 }}
        >
          <FileSearch size={13} />
          <span>Investigate</span>
        </button>
      </div>

      {open && (
        <div style={{ padding: '1rem 1.05rem', borderTop: '1px solid var(--color-border)' }}>
          <p style={{ fontSize: '0.84rem', color: 'var(--color-text-muted)', lineHeight: 1.55, marginBottom: '0.85rem' }}>
            {finding.description}
          </p>

          {finding.evidence && (
            <div style={{ marginBottom: '0.85rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.7rem', fontWeight: 700, color: 'var(--color-text-muted)', textTransform: 'uppercase', marginBottom: '0.35rem' }}>
                <FileCode size={13} />
                <span>Static Evidence</span>
              </div>
              <pre style={{ background: 'var(--color-code-bg)', border: '1px solid var(--color-border)', borderRadius: 8, padding: '0.75rem', fontSize: '0.76rem', color: 'var(--color-text)', overflowX: 'auto', whiteSpace: 'pre-wrap' }}>
                {finding.evidence}
              </pre>
            </div>
          )}

          {finding.recommendation && (
            <div style={{ background: 'rgba(16,185,129,0.08)', border: '1px solid rgba(16,185,129,0.25)', borderRadius: 8, padding: '0.75rem 0.9rem', marginBottom: '0.85rem' }}>
              <div style={{ fontSize: '0.7rem', fontWeight: 700, color: '#10b981', textTransform: 'uppercase', marginBottom: 4 }}>
                Recommended Remediation
              </div>
              <p style={{ fontSize: '0.82rem', color: 'var(--color-text)', margin: 0, lineHeight: 1.45 }}>
                {finding.recommendation}
              </p>
            </div>
          )}

          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => onInvestigate(finding.id)}
              style={{ fontSize: '0.76rem', padding: '0.38rem 0.85rem' }}
            >
              <FileSearch size={13} />
              <span>Open Investigation Workspace</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export default function ScanDetailPage() {
  const { scanId } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const { user } = useAuth();
  const canMutate = user?.role !== 'AUDITOR';

  const [scan, setScan] = useState(() => deviceCache.getScan(scanId));
  const [artifact, setArtifact] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [exportingFormat, setExportingFormat] = useState(null);
  const [exportError, setExportError] = useState('');
  const [severityFilter, setSeverityFilter] = useState('ALL');
  const [findingsPage, setFindingsPage] = useState(1);
  const [findingsPageSize, setFindingsPageSize] = useState(10);
  const [rerunning, setRerunning] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    let active = true;
    scansApi
      .get(scanId)
      .then((res) => {
        if (!active) return null;
        setScan(res.data);
        deviceCache.saveScan(res.data);
        return artifactsApi.get(res.data.artifact_id);
      })
      .then((artRes) => {
        if (active && artRes?.data) {
          setArtifact(artRes.data);
          deviceCache.saveArtifact(artRes.data);
        }
      })
      .catch((err) => {
        if (active) setError(apiErrorMessage(err, 'Unable to load scan report.'));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [scanId]);

  useEffect(() => {
    if (!scan?.status || !['RUNNING', 'QUEUED'].includes(scan.status)) return undefined;
    const timer = window.setInterval(() => {
      scansApi.get(scanId).then((res) => setScan(res.data)).catch(() => {});
    }, 1000);
    return () => window.clearInterval(timer);
  }, [scan?.status, scanId]);

  const handleExport = async (format) => {
    setExportingFormat(format);
    setExportError('');
    const url = scansApi.reportUrl(scanId, format);
    const token = tokenStorage.read('access_token');
    try {
      const res = await fetch(url, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
      if (!res.ok) {
        const detail = await res.text().catch(() => '');
        throw new Error(detail || `Report generation returned HTTP ${res.status}`);
      }
      const blob = await res.blob();
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `aisecguard_report_${scanId.slice(0, 8)}.${format}`;
      a.click();
      URL.revokeObjectURL(a.href);
      toast.success(`Exported ${format.toUpperCase()} report.`);
    } catch (err) {
      const msg = apiErrorMessage(err, `Failed to export ${format.toUpperCase()} report.`);
      setExportError(msg);
      toast.error(msg);
    } finally {
      setExportingFormat(null);
    }
  };

  const handleRerunScan = async () => {
    if (!scan?.artifact_id || rerunning) return;
    setRerunning(true);
    try {
      const res = await scansApi.create(scan.artifact_id);
      toast.success('Re-scan dispatched.');
      navigate(`/scans/${res.data.id}/progress`);
    } catch (err) {
      toast.error(apiErrorMessage(err, 'Failed to trigger re-scan.'));
      setRerunning(false);
    }
  };

  const handleDelete = async () => {
    setDeleting(true);
    try {
      await scansApi.delete(scanId, true);
      deviceCache.deleteScan(scanId);
      toast.success('Scan deleted permanently.');
      navigate('/scans');
    } catch (err) {
      toast.error(apiErrorMessage(err, 'Delete failed.'));
      setDeleting(false);
    }
  };

  if (loading && !scan) {
    return (
      <PageShell maxWidth={1120}>
        <SectionPanel><LoadingState message="Loading inspection report…" rows={6} /></SectionPanel>
      </PageShell>
    );
  }

  if (error && !scan) {
    return (
      <PageShell maxWidth={900}>
        <SectionPanel>
          <ErrorState message={error} onRetry={() => window.location.reload()} />
        </SectionPanel>
      </PageShell>
    );
  }

  const findings = scan?.findings || [];
  const severityCounts = Object.fromEntries(
    SEVERITY_ORDER.map((sev) => [sev, findings.filter((f) => f.severity === sev).length])
  );
  const filteredFindings = severityFilter === 'ALL'
    ? findings
    : findings.filter((f) => f.severity === severityFilter);
  const sortedFindings = [...filteredFindings].sort(
    (a, b) => SEVERITY_ORDER.indexOf(a.severity) - SEVERITY_ORDER.indexOf(b.severity)
  );
  const totalFindingPages = Math.max(1, Math.ceil(sortedFindings.length / findingsPageSize));
  const safeFindingsPage = Math.min(findingsPage, totalFindingPages);
  const paginatedScanFindings = sortedFindings.slice(
    (safeFindingsPage - 1) * findingsPageSize,
    safeFindingsPage * findingsPageSize
  );

  return (
    <PageShell maxWidth={1140}>
      <PageHeader
        icon={ShieldCheck}
        title={artifact?.original_filename || 'Security Inspection Report'}
        subtitle={`Scan ID: ${scan.id}`}
        badge={<StatusBadge status={scan.status} />}
        actions={
          <>
            <button type="button" className="btn btn-ghost" onClick={() => navigate('/scans')} style={{ fontSize: '0.8rem' }}>
              <ArrowLeft size={14} /> Scans
            </button>
            <button type="button" id="btn-export-json" className="btn btn-secondary" disabled={exportingFormat !== null || scan.status !== 'COMPLETED'} onClick={() => handleExport('json')} style={{ fontSize: '0.8rem' }}>
              <Download size={14} /> {exportingFormat === 'json' ? 'Exporting…' : 'JSON'}
            </button>
            <button type="button" id="btn-export-pdf" className="btn btn-secondary" disabled={exportingFormat !== null || scan.status !== 'COMPLETED'} onClick={() => handleExport('pdf')} style={{ fontSize: '0.8rem' }}>
              <Download size={14} /> {exportingFormat === 'pdf' ? 'Compiling…' : 'PDF Report'}
            </button>
            {canMutate && artifact && artifact.status !== 'QUARANTINED' && (
              <button type="button" id="btn-quarantine" className="btn btn-danger" onClick={() => navigate(`/quarantine?artifact=${scan.artifact_id}`)} style={{ fontSize: '0.8rem' }}>
                <Lock size={14} /> Quarantine
              </button>
            )}
            {canMutate && (
              <button type="button" id="btn-delete-scan" className="btn btn-ghost" style={{ color: '#ef4444', fontSize: '0.8rem' }} onClick={() => setShowDeleteModal(true)}>
                <Trash2 size={14} /> Delete
              </button>
            )}
          </>
        }
      />

      {/* Failure Recovery Notice when scan did not complete */}
      {scan.status === 'FAILED' && (
        <div
          className="alert-error"
          style={{
            marginBottom: '1.25rem',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '0.75rem',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
            <ShieldAlert size={18} />
            <div>
              <strong>Scan Failed:</strong>{' '}
              <span>{scan.error_message || scan.progress_message || 'The static analysis pipeline terminated before completion.'}</span>
            </div>
          </div>
          {canMutate && scan.artifact_id && (
            <button type="button" className="btn btn-secondary" onClick={handleRerunScan} disabled={rerunning} style={{ fontSize: '0.76rem' }}>
              <RefreshCw size={13} className={rerunning ? 'spin' : undefined} /> Re-run Scan
            </button>
          )}
        </div>
      )}

      {exportError && (
        <div className="alert-error" style={{ marginBottom: '1.15rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem' }}>
          <span>Report export failed: {exportError}</span>
          <button type="button" className="btn btn-ghost" style={{ fontSize: '0.74rem' }} onClick={() => setExportError('')}>Dismiss</button>
        </div>
      )}

      {/* Risk & Metadata Top Grid */}
      <div className="scan-detail-top-grid">
        <SectionPanel title="Risk Assessment" subtitle="Backend Risk Engine threat scoring">
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', padding: '0.75rem 0' }}>
            <div style={{ fontSize: '2.6rem', fontWeight: 900, color: 'var(--color-text)', lineHeight: 1 }} className="font-mono tabular-nums">
              {scan.risk_score ?? 0}
            </div>
            <div style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--color-text-muted)', textTransform: 'uppercase', marginTop: 4, marginBottom: '0.9rem' }}>
              Weighted Points (Crit=10 · High=6 · Med=3 · Low=1)
            </div>
            <RiskBadge level={scan.risk_level} />
            <p style={{ fontSize: '0.71rem', color: 'var(--color-text-muted)', marginTop: '0.85rem', lineHeight: 1.45, marginBottom: 0 }}>
              Calculated by the server-side Risk Engine from heuristic severity indicators, not proof of exploitability.
            </p>
          </div>
        </SectionPanel>

        <SectionPanel title="Artifact Metadata & Finding Breakdown" subtitle="Cryptographic fingerprint, timing, and severity distribution">
          {artifact ? (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 160px), 1fr))', gap: '0.85rem', fontSize: '0.82rem' }}>
              <div>
                <div style={{ fontSize: '0.72rem', color: 'var(--color-text-muted)' }}>Artifact Type</div>
                <div style={{ marginTop: 4 }}><TypeBadge type={artifact.artifact_type} /></div>
              </div>
              <div>
                <div style={{ fontSize: '0.72rem', color: 'var(--color-text-muted)' }}>Lifecycle Status</div>
                <div style={{ marginTop: 4 }}><StatusBadge status={artifact.status} /></div>
              </div>
              <div>
                <div style={{ fontSize: '0.72rem', color: 'var(--color-text-muted)' }}>Payload Size</div>
                <div style={{ fontWeight: 600, marginTop: 4 }}>{formatBytes(artifact.file_size)}</div>
              </div>
              <div>
                <div style={{ fontSize: '0.72rem', color: 'var(--color-text-muted)' }}>Completed At</div>
                <div style={{ fontWeight: 600, marginTop: 4 }}>{formatDateTime(scan.completed_at)}</div>
              </div>
              <div style={{ gridColumn: '1 / -1' }}>
                <div style={{ fontSize: '0.72rem', color: 'var(--color-text-muted)', marginBottom: 4 }}>SHA-256 Digest</div>
                <CopyHashButton value={artifact.sha256} truncateLen={0} />
              </div>
              <div style={{ gridColumn: '1 / -1', paddingTop: '0.55rem', borderTop: '1px solid var(--color-border)', display: 'flex', flexWrap: 'wrap', gap: '0.45rem', alignItems: 'center' }}>
                <span style={{ fontSize: '0.7rem', fontWeight: 700, color: 'var(--color-text-muted)', textTransform: 'uppercase', marginRight: 4 }}>
                  Total ({findings.length}):
                </span>
                {SEVERITY_ORDER.map((sev) => (
                  <button
                    key={sev}
                    type="button"
                    onClick={() => setSeverityFilter((curr) => (curr === sev ? 'ALL' : sev))}
                    className={`asg-pill ${severityFilter === sev ? 'asg-pill--active' : ''}`}
                    style={{ fontSize: '0.7rem', padding: '0.2rem 0.55rem' }}
                  >
                    {sev === 'INFORMATIONAL' ? 'INFO' : sev}: {severityCounts[sev] || 0}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div style={{ fontSize: '0.82rem', color: 'var(--color-text-muted)' }}>Loading artifact details…</div>
          )}
        </SectionPanel>
      </div>

      {/* Supply Chain Panel (Signature, Lineage, EU AI Act Compliance, ML-BOM) */}
      <SupplyChainPanel
        artifact={artifact}
        scan={scan}
        onChanged={() => artifactsApi.get(scan.artifact_id).then((res) => setArtifact(res.data)).catch(() => {})}
      />

      {/* Findings List */}
      <SectionPanel
        title={`Security Findings (${findings.length})`}
        subtitle="Expand any finding to inspect static evidence and prescribed mitigation"
        action={
          <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
            {SEVERITY_ORDER.map((sev) => {
              const count = findings.filter((f) => f.severity === sev).length;
              return count > 0 ? <SeverityBadge key={sev} level={sev} compact /> : null;
            })}
          </div>
        }
      >
        {sortedFindings.length === 0 ? (
          <EmptyState
            icon={ShieldCheck}
            title="Zero Findings Detected"
            description="Static analysis did not identify anomalies in this artifact. Static analysis indicators do not guarantee absence of all threats."
            tone="#10b981"
          />
        ) : (
          <>
            <PaginationControl
              currentPage={safeFindingsPage}
              totalItems={sortedFindings.length}
              pageSize={findingsPageSize}
              onPageChange={setFindingsPage}
              onPageSizeChange={(sz) => {
                setFindingsPageSize(sz);
                setFindingsPage(1);
              }}
              itemLabel="findings"
              position="top"
              style={{ marginBottom: '0.85rem', borderRadius: 8, border: '1px solid var(--color-border)' }}
            />
            {paginatedScanFindings.map((f, idx) => (
              <FindingAccordionItem
                key={f.id}
                finding={f}
                rowNumber={(safeFindingsPage - 1) * findingsPageSize + idx + 1}
                onInvestigate={(fid) => navigate(`/investigations/${fid}`)}
              />
            ))}
            <PaginationControl
              currentPage={safeFindingsPage}
              totalItems={sortedFindings.length}
              pageSize={findingsPageSize}
              onPageChange={setFindingsPage}
              itemLabel="findings"
              position="bottom"
              style={{ marginTop: '0.5rem', borderRadius: 8, border: '1px solid var(--color-border)' }}
            />
          </>
        )}
      </SectionPanel>

      <ConfirmModal
        open={showDeleteModal}
        title="Delete Scan & Artifact"
        subtitle="Permanently removes this scan record and stored file."
        danger
        busy={deleting}
        confirmLabel="Delete Permanently"
        onClose={() => setShowDeleteModal(false)}
        onConfirm={handleDelete}
      >
        <p style={{ fontSize: '0.84rem', color: 'var(--color-text-muted)' }}>
          Remove scan <span className="font-mono">{scanId.slice(0, 8)}</span> permanently?
        </p>
      </ConfirmModal>
    </PageShell>
  );
}
