/**
 * AISecGuard — Phase 1: Dedicated Finding Investigation Workspace
 * Route: /investigations/:findingId
 * Connects to live finding, scan, artifact, provenance, status, chronological notes,
 * remediation & verification workflows, and immutable audit timeline APIs.
 */

import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  BadgeCheck,
  Calendar,
  CheckCircle2,
  ExternalLink,
  FileSearch,
  Fingerprint,
  GitBranch,
  Layers,
  MessageSquare,
  RefreshCw,
  Send,
  ShieldAlert,
  ShieldCheck,
  Wrench,
} from 'lucide-react';
import { apiErrorMessage, investigationsApi } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import EvidenceViewer from '../components/investigations/EvidenceViewer';
import InvestigationTimeline from '../components/investigations/InvestigationTimeline';
import {
  CopyHashButton,
  ErrorState,
  InvestigationStatusBadge,
  KpiCard,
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
  formatScore,
} from '../components/ui/AnalystUI';

const INVESTIGATION_STATUS_OPTIONS = [
  { value: 'OPEN', label: 'Open' },
  { value: 'UNDER_INVESTIGATION', label: 'Under Investigation' },
  { value: 'REMEDIATION_REQUIRED', label: 'Remediation Required' },
  { value: 'RESOLVED', label: 'Resolved' },
  { value: 'FALSE_POSITIVE', label: 'False Positive' },
];

const VERIFICATION_META = {
  UNVERIFIED: { label: 'Unverified', color: '#64748b', hint: 'Run a re-scan after fixing the artifact to verify.' },
  PENDING_RESCAN: { label: 'Verification Scan Running', color: '#3b82f6', hint: 'Awaiting completion of verification re-scan.' },
  VERIFIED: { label: 'Verified Resolved', color: '#10b981', hint: 'Confirmed by subsequent scan: finding no longer detected.' },
  STILL_DETECTED: { label: 'Still Detected', color: '#ef4444', hint: 'Latest re-scan still triggered this rule.' },
};

const REMEDIATION_META = {
  NOT_STARTED: { label: 'Not Started', color: '#64748b' },
  REQUIRED: { label: 'Remediation Required', color: '#f97316' },
  COMPLETED: { label: 'Remediation Marked Complete', color: '#10b981' },
};

export default function InvestigationPage() {
  const { findingId } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const { user } = useAuth();
  const canMutate = user?.role !== 'AUDITOR';

  const [workspace, setWorkspace] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Status workflow state
  const [selectedStatus, setSelectedStatus] = useState('OPEN');
  const [statusReason, setStatusReason] = useState('');
  const [savingStatus, setSavingStatus] = useState(false);

  // Notes state
  const [noteInput, setNoteInput] = useState('');
  const [savingNote, setSavingNote] = useState(false);
  const [noteError, setNoteError] = useState('');

  // Remediation state
  const [remediationSummary, setRemediationSummary] = useState('');
  const [savingRemediation, setSavingRemediation] = useState(false);
  const [verifying, setVerifying] = useState(false);

  const hydrate = (data) => {
    setWorkspace(data);
    setSelectedStatus(data?.investigation?.status || 'OPEN');
    setRemediationSummary(data?.investigation?.remediation_summary || '');
  };

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    investigationsApi
      .get(findingId)
      .then((res) => {
        if (active) hydrate(res.data);
      })
      .catch((err) => {
        if (active) setError(apiErrorMessage(err, 'Unable to load investigation workspace.'));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [findingId]);

  const reloadWorkspace = async () => {
    try {
      const res = await investigationsApi.get(findingId);
      hydrate(res.data);
    } catch (err) {
      toast.error(apiErrorMessage(err, 'Failed to refresh investigation state.'));
    }
  };

  const handleSaveStatus = async (e) => {
    e.preventDefault();
    if (!canMutate || savingStatus) return;
    setSavingStatus(true);
    try {
      const res = await investigationsApi.updateStatus(findingId, {
        status: selectedStatus,
        reason: statusReason.trim() || null,
      });
      hydrate(res.data);
      setStatusReason('');
      toast.success('Investigation status updated and saved.');
    } catch (err) {
      toast.error(apiErrorMessage(err, 'Failed to update investigation status.'));
    } finally {
      setSavingStatus(false);
    }
  };

  const handleAddNote = async (e) => {
    e.preventDefault();
    if (!canMutate || savingNote) return;
    const trimmed = noteInput.trim();
    if (!trimmed) {
      setNoteError('Please write an investigation note before submitting.');
      return;
    }
    setSavingNote(true);
    setNoteError('');
    try {
      await investigationsApi.addNote(findingId, trimmed);
      setNoteInput('');
      await reloadWorkspace();
      toast.success('Analyst note added.');
    } catch (err) {
      const msg = apiErrorMessage(err, 'Failed to save analyst note.');
      setNoteError(msg);
      toast.error(msg);
    } finally {
      setSavingNote(false);
    }
  };

  const handleRemediationAction = async (nextStatus) => {
    if (!canMutate || savingRemediation) return;
    setSavingRemediation(true);
    try {
      const res = await investigationsApi.updateRemediation(findingId, {
        remediation_status: nextStatus,
        summary: remediationSummary.trim() || null,
      });
      hydrate(res.data);
      toast.success(
        nextStatus === 'REQUIRED'
          ? 'Marked remediation as required.'
          : 'Remediation marked complete. Run verification re-scan to confirm.'
      );
    } catch (err) {
      toast.error(apiErrorMessage(err, 'Failed to update remediation status.'));
    } finally {
      setSavingRemediation(false);
    }
  };

  const handleRequestVerification = async () => {
    if (!canMutate || verifying) return;
    setVerifying(true);
    try {
      const res = await investigationsApi.verify(findingId, true);
      if (res.data?.workspace) {
        hydrate(res.data.workspace);
      } else {
        await reloadWorkspace();
      }
      toast.success(res.data?.message || 'Verification scan completed.');
    } catch (err) {
      toast.error(apiErrorMessage(err, 'Verification re-scan failed.'));
    } finally {
      setVerifying(false);
    }
  };

  if (loading && !workspace) {
    return (
      <PageShell maxWidth={1220}>
        <SectionPanel>
          <LoadingState message="Loading investigation workspace…" rows={7} />
        </SectionPanel>
      </PageShell>
    );
  }

  if (error || !workspace) {
    return (
      <PageShell maxWidth={900}>
        <SectionPanel>
          <ErrorState
            message={error || 'Finding could not be located.'}
            onRetry={() => window.location.reload()}
          />
          <div style={{ display: 'flex', justifyContent: 'center', marginTop: '0.5rem' }}>
            <button type="button" className="btn btn-secondary" onClick={() => navigate('/vulnerabilities')}>
              <ArrowLeft size={14} /> Back to Findings
            </button>
          </div>
        </SectionPanel>
      </PageShell>
    );
  }

  const { finding, evidence_context: evidenceContext, scan, artifact, provenance, investigation, notes, timeline } = workspace;
  const remMeta = REMEDIATION_META[investigation.remediation_status] || REMEDIATION_META.NOT_STARTED;
  const verMeta = VERIFICATION_META[investigation.verification_status] || VERIFICATION_META.UNVERIFIED;

  return (
    <PageShell maxWidth={1240}>
      {/* Inline Workspace Breadcrumb + Action Header */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap', fontSize: '0.76rem', color: 'var(--color-text-muted)', marginBottom: '0.6rem' }}>
        <Link to="/vulnerabilities" style={{ color: 'var(--color-text-muted)', textDecoration: 'none' }}>Findings</Link>
        <span>/</span>
        <Link to={`/scans/${scan.id}`} style={{ color: 'var(--color-text-muted)', textDecoration: 'none' }}>Scan {scan.id.slice(0, 8)}</Link>
        <span>/</span>
        <span style={{ color: 'var(--color-text)', fontWeight: 600 }}>Investigation {finding.id.slice(0, 8)}</span>
      </div>

      <PageHeader
        icon={FileSearch}
        title={finding.title}
        subtitle={`Finding ID: ${finding.id} · Rule: ${finding.rule_id || finding.finding_type}`}
        tone="#3b82f6"
        badge={
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
            <SeverityBadge level={finding.severity} />
            <InvestigationStatusBadge status={investigation.status} />
          </div>
        }
        actions={
          <>
            <button type="button" className="btn btn-ghost" onClick={() => navigate('/vulnerabilities')} style={{ fontSize: '0.8rem' }}>
              <ArrowLeft size={14} /> Back to Findings
            </button>
            <button type="button" className="btn btn-secondary" onClick={() => navigate(`/scans/${scan.id}`)} style={{ fontSize: '0.8rem' }}>
              <ExternalLink size={14} /> View Scan Report
            </button>
          </>
        }
      />

      {/* Summary KPI Cards */}
      <div className="asg-kpi-grid">
        <KpiCard
          icon={AlertTriangle}
          label="Finding Severity"
          value={finding.severity}
          hint={`Rule ${finding.rule_id || finding.finding_type}`}
          tone={finding.severity === 'CRITICAL' ? '#ef4444' : finding.severity === 'HIGH' ? '#f97316' : '#eab308'}
        />
        <KpiCard
          icon={ShieldAlert}
          label="Scan Risk Score"
          value={`${formatScore(scan.risk_score)} pts`}
          hint={`Scan risk level: ${scan.risk_level}`}
          tone="#6366f1"
        />
        <KpiCard
          icon={BadgeCheck}
          label="Investigation Status"
          value={(INVESTIGATION_STATUS_OPTIONS.find((o) => o.value === investigation.status)?.label) || investigation.status}
          hint={investigation.updated_by_email ? `Updated by ${investigation.updated_by_email}` : 'Ready for analyst triage'}
          tone="#3b82f6"
        />
        <KpiCard
          icon={Calendar}
          label="Detection Date"
          value={formatDateTime(finding.created_at)}
          hint={`Artifact: ${artifact.original_filename}`}
          tone="#10b981"
        />
      </div>

      {/* Main Content — Two Columns */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'minmax(0, 1.35fr) minmax(min(100%, 320px), 1fr)',
          gap: '1.25rem',
          alignItems: 'start',
          marginBottom: '1.25rem',
        }}
        className="dashboard-main-grid"
      >
        {/* Left Column: Finding Description, Detection Details & Technical Evidence */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem', minWidth: 0 }}>
          <SectionPanel
            icon={ShieldAlert}
            title="Finding Description & Detection Details"
            subtitle="Rule taxonomy, threat narrative, and originating scan context"
          >
            <p style={{ fontSize: '0.86rem', color: 'var(--color-text)', lineHeight: 1.6, margin: '0 0 1rem' }}>
              {finding.description}
            </p>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 165px), 1fr))',
                gap: '0.8rem',
                paddingTop: '0.85rem',
                borderTop: '1px solid var(--color-border)',
                fontSize: '0.78rem',
              }}
            >
              <div>
                <div style={{ fontSize: '0.68rem', color: 'var(--color-text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>Detection Rule</div>
                <div className="font-mono" style={{ fontWeight: 700, color: 'var(--color-primary)', marginTop: 3 }}>
                  {finding.rule_id || 'N/A'}
                </div>
              </div>
              <div>
                <div style={{ fontSize: '0.68rem', color: 'var(--color-text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>Finding Type</div>
                <div style={{ fontWeight: 600, marginTop: 3 }}>{finding.finding_type}</div>
              </div>
              <div>
                <div style={{ fontSize: '0.68rem', color: 'var(--color-text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>Related Scan</div>
                <div className="font-mono" style={{ fontWeight: 600, marginTop: 3 }}>
                  <Link to={`/scans/${scan.id}`} style={{ color: 'var(--color-primary)', textDecoration: 'none' }}>
                    {scan.id.slice(0, 12)}…
                  </Link>
                </div>
              </div>
              <div>
                <div style={{ fontSize: '0.68rem', color: 'var(--color-text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>Opened At</div>
                <div style={{ fontWeight: 600, marginTop: 3 }}>{formatDateTime(investigation.opened_at || finding.created_at)}</div>
              </div>
            </div>
          </SectionPanel>

          <EvidenceViewer evidenceContext={evidenceContext} />
        </div>

        {/* Right Column: Affected Artifact, Scan Info, Integrity & Provenance, Workflow Status */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem', minWidth: 0 }}>
          {/* Investigation Status Update Card */}
          <SectionPanel
            icon={BadgeCheck}
            title="Investigation Status Workflow"
            subtitle="Separate from finding severity and scan status"
          >
            <form onSubmit={handleSaveStatus} style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
              <div>
                <label htmlFor="investigation-status-select" style={{ display: 'block', fontSize: '0.74rem', fontWeight: 700, color: 'var(--color-text-muted)', marginBottom: 4 }}>
                  Workflow Status
                </label>
                <select
                  id="investigation-status-select"
                  className="input"
                  value={selectedStatus}
                  onChange={(e) => setSelectedStatus(e.target.value)}
                  disabled={!canMutate || savingStatus}
                >
                  {INVESTIGATION_STATUS_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>{opt.label}</option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="investigation-status-reason" style={{ display: 'block', fontSize: '0.74rem', fontWeight: 700, color: 'var(--color-text-muted)', marginBottom: 4 }}>
                  Transition Context (optional)
                </label>
                <input
                  id="investigation-status-reason"
                  type="text"
                  className="input"
                  placeholder="e.g., Confirmed eval() call in weights header"
                  value={statusReason}
                  onChange={(e) => setStatusReason(e.target.value)}
                  disabled={!canMutate || savingStatus}
                  maxLength={500}
                />
              </div>
              {canMutate ? (
                <button type="submit" id="btn-save-investigation-status" className="btn btn-primary" disabled={savingStatus}>
                  {savingStatus ? 'Saving Status…' : 'Update Investigation Status'}
                </button>
              ) : (
                <div style={{ fontSize: '0.76rem', color: 'var(--color-text-muted)' }}>
                  Auditor accounts have read-only access to investigation workflows.
                </div>
              )}
            </form>
          </SectionPanel>

          {/* Affected Artifact & Scan Metadata */}
          <SectionPanel
            icon={Layers}
            title="Affected Artifact & Scan Details"
            subtitle={artifact.original_filename}
          >
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.8rem', fontSize: '0.8rem', marginBottom: '0.9rem' }}>
              <div>
                <div style={{ fontSize: '0.68rem', color: 'var(--color-text-muted)' }}>Artifact Type</div>
                <div style={{ marginTop: 4 }}><TypeBadge type={artifact.artifact_type} /></div>
              </div>
              <div>
                <div style={{ fontSize: '0.68rem', color: 'var(--color-text-muted)' }}>Artifact Status</div>
                <div style={{ marginTop: 4 }}><StatusBadge status={artifact.status} /></div>
              </div>
              <div>
                <div style={{ fontSize: '0.68rem', color: 'var(--color-text-muted)' }}>File Size</div>
                <div style={{ fontWeight: 600, marginTop: 4 }}>{formatBytes(artifact.file_size)} ({artifact.file_extension})</div>
              </div>
              <div>
                <div style={{ fontSize: '0.68rem', color: 'var(--color-text-muted)' }}>Upload Date</div>
                <div style={{ fontWeight: 600, marginTop: 4 }}>{formatDateTime(artifact.uploaded_at)}</div>
              </div>
              <div>
                <div style={{ fontSize: '0.68rem', color: 'var(--color-text-muted)' }}>Scan Status</div>
                <div style={{ marginTop: 4 }}><StatusBadge status={scan.status} /></div>
              </div>
              <div>
                <div style={{ fontSize: '0.68rem', color: 'var(--color-text-muted)' }}>Scan Risk Level</div>
                <div style={{ marginTop: 4 }}><RiskBadge level={scan.risk_level} compact /></div>
              </div>
            </div>

            <div style={{ marginBottom: '0.85rem' }}>
              <div style={{ fontSize: '0.68rem', color: 'var(--color-text-muted)', marginBottom: 4 }}>SHA-256 Fingerprint</div>
              <CopyHashButton value={artifact.sha256} truncateLen={16} />
            </div>

            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
              <button type="button" className="btn btn-ghost" style={{ fontSize: '0.76rem' }} onClick={() => navigate(`/artifacts/${artifact.id}`)}>
                <Layers size={13} /> View Artifact Details
              </button>
              <button type="button" className="btn btn-ghost" style={{ fontSize: '0.76rem' }} onClick={() => navigate(`/scans/${scan.id}`)}>
                <ExternalLink size={13} /> Open Scan Report
              </button>
              <button type="button" className="btn btn-ghost" style={{ fontSize: '0.76rem' }} onClick={() => navigate(`/supply-chain?artifact=${artifact.id}`)}>
                <GitBranch size={13} /> Inspect Lineage ({provenance.lineage_parent_count}↑ / {provenance.lineage_child_count}↓)
              </button>
            </div>
          </SectionPanel>

          {/* Integrity & Provenance */}
          <SectionPanel
            icon={Fingerprint}
            title="Integrity & Provenance"
            subtitle="Baseline digest comparison and Ed25519 approval seal"
          >
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem', fontSize: '0.79rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.5rem' }}>
                <span style={{ color: 'var(--color-text-muted)' }}>Expected Hash Match</span>
                <span style={{ fontWeight: 700, color: provenance.expected_hash_matches === true ? '#10b981' : provenance.expected_hash_matches === false ? '#ef4444' : 'var(--color-text-muted)' }}>
                  {provenance.expected_hash_matches === true
                    ? 'Matched Baseline'
                    : provenance.expected_hash_matches === false
                      ? 'Mismatch Detected'
                      : 'No Expected Hash Provided'}
                </span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.5rem' }}>
                <span style={{ color: 'var(--color-text-muted)' }}>Ed25519 Signature</span>
                <span style={{ fontWeight: 700, color: provenance.signature_present ? (provenance.signature_valid ? '#10b981' : '#ef4444') : 'var(--color-text-muted)' }}>
                  {provenance.signature_present
                    ? (provenance.signature_valid ? `Valid (${provenance.signed_by || 'Signed'})` : 'Invalid / Tampered')
                    : 'Not Signed'}
                </span>
              </div>
              {provenance.source_url && (
                <div>
                  <div style={{ fontSize: '0.68rem', color: 'var(--color-text-muted)' }}>Declared Source</div>
                  <div className="font-mono" style={{ fontSize: '0.73rem', wordBreak: 'break-all', marginTop: 2 }}>
                    {provenance.source_url}
                  </div>
                </div>
              )}
            </div>
          </SectionPanel>
        </div>
      </div>

      {/* Remediation Panel */}
      <SectionPanel
        icon={Wrench}
        title="Remediation & Verification"
        subtitle="Prescribed mitigation, action tracking, and re-scan verification"
        style={{ marginBottom: '1.25rem' }}
      >
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 300px), 1fr))',
            gap: '1.1rem',
            alignItems: 'start',
          }}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
            <div style={{ padding: '0.9rem', borderRadius: 10, background: 'rgba(16, 185, 129, 0.08)', border: '1px solid rgba(16, 185, 129, 0.25)' }}>
              <div style={{ fontSize: '0.7rem', fontWeight: 700, textTransform: 'uppercase', color: '#10b981', marginBottom: 4 }}>
                Scanner Recommended Action
              </div>
              <p style={{ margin: 0, fontSize: '0.84rem', color: 'var(--color-text)', lineHeight: 1.55 }}>
                {finding.recommendation || 'Inspect the evidence snippet, isolate untrusted artifacts, regenerate clean artifacts from verified sources, and run a follow-up scan.'}
              </p>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
              <div style={{ padding: '0.75rem', borderRadius: 10, border: '1px solid var(--color-border)', background: 'var(--color-card-subtle-bg)' }}>
                <div style={{ fontSize: '0.68rem', fontWeight: 700, textTransform: 'uppercase', color: 'var(--color-text-muted)' }}>Remediation Status</div>
                <div style={{ fontSize: '0.84rem', fontWeight: 700, color: remMeta.color, marginTop: 4 }}>
                  {remMeta.label}
                </div>
              </div>
              <div style={{ padding: '0.75rem', borderRadius: 10, border: '1px solid var(--color-border)', background: 'var(--color-card-subtle-bg)' }}>
                <div style={{ fontSize: '0.68rem', fontWeight: 700, textTransform: 'uppercase', color: 'var(--color-text-muted)' }}>Verification Status</div>
                <div style={{ fontSize: '0.84rem', fontWeight: 700, color: verMeta.color, marginTop: 4 }}>
                  {verMeta.label}
                </div>
                <div style={{ fontSize: '0.7rem', color: 'var(--color-text-muted)', marginTop: 2 }}>
                  {verMeta.hint}
                </div>
              </div>
            </div>

            {investigation.verification_scan_id && (
              <div style={{ fontSize: '0.76rem', color: 'var(--color-text-muted)' }}>
                Latest verification scan:{' '}
                <Link to={`/scans/${investigation.verification_scan_id}`} className="font-mono" style={{ color: 'var(--color-primary)', fontWeight: 700 }}>
                  {investigation.verification_scan_id.slice(0, 12)}…
                </Link>
                {investigation.verified_at ? ` · Checked ${formatDateTime(investigation.verified_at)}` : ''}
              </div>
            )}
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            <div>
              <label htmlFor="remediation-summary-input" style={{ display: 'block', fontSize: '0.74rem', fontWeight: 700, color: 'var(--color-text-muted)', marginBottom: 4 }}>
                Remediation Action Summary
              </label>
              <textarea
                id="remediation-summary-input"
                className="input"
                rows={3}
                placeholder="Document remediation steps taken (e.g., Converted model weights to .safetensors / upgraded package)…"
                value={remediationSummary}
                onChange={(e) => setRemediationSummary(e.target.value)}
                disabled={!canMutate || savingRemediation}
                maxLength={2000}
              />
            </div>

            {canMutate && (
              <div style={{ display: 'flex', gap: '0.55rem', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  id="btn-remediation-required"
                  className="btn btn-secondary"
                  disabled={savingRemediation}
                  onClick={() => handleRemediationAction('REQUIRED')}
                >
                  Mark Remediation Required
                </button>
                <button
                  type="button"
                  id="btn-remediation-completed"
                  className="btn btn-primary"
                  disabled={savingRemediation}
                  onClick={() => handleRemediationAction('COMPLETED')}
                >
                  <CheckCircle2 size={14} /> Mark Remediation Completed
                </button>
                <button
                  type="button"
                  id="btn-request-verification"
                  className="btn btn-ghost"
                  disabled={verifying}
                  onClick={handleRequestVerification}
                >
                  <RefreshCw size={14} className={verifying ? 'spin' : undefined} />
                  <span>{verifying ? 'Running Verification Scan…' : 'Request Re-scan Verification'}</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </SectionPanel>

      {/* Below Main Content: Analyst Notes & Chronological Timeline */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 340px), 1fr))',
          gap: '1.25rem',
          alignItems: 'start',
        }}
      >
        {/* Chronological Analyst Notes */}
        <SectionPanel
          icon={MessageSquare}
          title={`Analyst Notes (${notes.length})`}
          subtitle="Append-only investigation log with user attribution & timestamps"
        >
          {notes.length === 0 ? (
            <div style={{ fontSize: '0.8rem', color: 'var(--color-text-muted)', padding: '0.6rem 0 1rem' }}>
              No analyst notes added yet. Record triage observations below.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', marginBottom: '1rem', maxHeight: 380, overflowY: 'auto' }}>
              {notes.map((n) => (
                <div
                  key={n.id}
                  style={{
                    padding: '0.8rem 0.9rem',
                    borderRadius: 10,
                    border: '1px solid var(--color-border)',
                    background: 'var(--color-card-subtle-bg)',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap', marginBottom: 4 }}>
                    <span style={{ fontSize: '0.76rem', fontWeight: 700, color: 'var(--color-text)' }}>
                      {n.author_name || n.author_email || 'Analyst'}
                      {n.author_email && n.author_name && n.author_name !== n.author_email ? ` (${n.author_email})` : ''}
                    </span>
                    <span className="font-mono" style={{ fontSize: '0.68rem', color: 'var(--color-text-muted)' }}>
                      {formatDateTime(n.created_at)}
                    </span>
                  </div>
                  <p style={{ margin: 0, fontSize: '0.82rem', color: 'var(--color-text)', lineHeight: 1.5, whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
                    {n.content}
                  </p>
                </div>
              ))}
            </div>
          )}

          {canMutate ? (
            <form onSubmit={handleAddNote} style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem', paddingTop: '0.75rem', borderTop: '1px solid var(--color-border)' }}>
              <label htmlFor="analyst-note-input" style={{ fontSize: '0.74rem', fontWeight: 700, color: 'var(--color-text-muted)' }}>
                Add Investigation Note
              </label>
              <textarea
                id="analyst-note-input"
                className="input"
                rows={3}
                placeholder="Write analysis findings, triage rationale, or mitigation plan…"
                value={noteInput}
                onChange={(e) => {
                  setNoteInput(e.target.value);
                  if (noteError) setNoteError('');
                }}
                disabled={savingNote}
                maxLength={5000}
              />
              {noteError && (
                <div style={{ fontSize: '0.76rem', color: '#ef4444', fontWeight: 600 }}>
                  {noteError}
                </div>
              )}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
                <span style={{ fontSize: '0.7rem', color: 'var(--color-text-muted)' }}>
                  Notes are append-only and saved chronologically.
                </span>
                <button type="submit" id="btn-submit-note" className="btn btn-primary" disabled={savingNote || !noteInput.trim()}>
                  <Send size={13} /> {savingNote ? 'Saving…' : 'Save Note'}
                </button>
              </div>
            </form>
          ) : (
            <div style={{ fontSize: '0.76rem', color: 'var(--color-text-muted)', paddingTop: '0.75rem', borderTop: '1px solid var(--color-border)' }}>
              Auditor accounts cannot add or modify analyst notes.
            </div>
          )}
        </SectionPanel>

        {/* Chronological Timeline */}
        <InvestigationTimeline timeline={timeline} />
      </div>

      {/* Zero-Execution / Static Safety Reminder */}
      <div style={{ marginTop: '1.25rem', padding: '0.75rem 1rem', borderRadius: 10, border: '1px solid var(--color-border)', background: 'var(--color-card-subtle-bg)', fontSize: '0.75rem', color: 'var(--color-text-muted)', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
        <ShieldCheck size={15} style={{ color: '#10b981', flexShrink: 0 }} />
        <span>All evidence displayed here is read-only text captured during static inspection. Uploaded artifacts are never executed or unpickled inside the Investigation Workspace.</span>
      </div>
    </PageShell>
  );
}
