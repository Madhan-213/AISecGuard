/**
 * AISecGuard — Phase 3: Real-Time Stage-Based Scan Progress Monitor
 * Uses fetch() ReadableStream SSE with Authorization: Bearer headers (no access token in URL),
 * automatic reconnection with DB fallback polling, honest 7-stage completion without fake percentages,
 * stage timestamps from persisted phase_history, and failure recovery actions.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  Activity,
  ArrowLeft,
  ArrowRight,
  BarChart3,
  CheckCircle2,
  Database,
  Fingerprint,
  GitBranch,
  Loader2,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Wifi,
  WifiOff,
  XCircle,
  Zap,
} from 'lucide-react';
import { apiErrorMessage, scansApi, tokenStorage } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import {
  PageHeader,
  PageShell,
  RiskBadge,
  SectionPanel,
  StaticAnalysisBanner,
  formatDateTime,
} from '../components/ui/AnalystUI';

const STAGES = [
  { key: 'QUEUED', label: '1. Scan Queued', icon: Zap, desc: 'Job scheduled and artifact validated' },
  { key: 'PROVENANCE_CHECK', label: '2. Provenance & Integrity Verification', icon: Fingerprint, desc: 'Comparing SHA-256 against upload baseline and expected digest' },
  { key: 'SCANNER_RUNNING', label: '3. Static Scanner Execution', icon: Search, desc: 'Inspecting model opcodes, dataset statistics, or dependencies (zero execution)' },
  { key: 'LINEAGE_CHECK', label: '4. Lineage Checks', icon: GitBranch, desc: 'Evaluating upstream supply-chain risk and dataset version diffs' },
  { key: 'RISK_CALC', label: '5. Risk Calculation', icon: BarChart3, desc: 'Aggregating severity weights in Risk Engine' },
  { key: 'PERSISTING_FINDINGS', label: '6. Finding Persistence', icon: Database, desc: 'Persisting findings and evaluating containment policies' },
  { key: 'COMPLETED', label: '7. Scan Completed', icon: CheckCircle2, desc: 'Analysis finalized and security report available' },
];

const STAGE_INDEX = Object.fromEntries(STAGES.map((s, i) => [s.key, i]));

export default function ScanProgressPage() {
  const { scanId } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const { user } = useAuth();
  const canMutate = user?.role !== 'AUDITOR';

  const [scanRecord, setScanRecord] = useState(null);
  const [currentPhase, setCurrentPhase] = useState('QUEUED');
  const [message, setMessage] = useState('Connecting to scan progress stream…');
  const [phaseHistory, setPhaseHistory] = useState([]);
  const [riskLevel, setRiskLevel] = useState(null);
  const [riskScore, setRiskScore] = useState(null);
  const [connState, setConnState] = useState('CONNECTING'); // CONNECTING | CONNECTED | RECONNECTING | SYNCED_DB | CLOSED
  const [done, setDone] = useState(false);
  const [failed, setFailed] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [retryingScan, setRetryingScan] = useState(false);
  const [elapsedMs, setElapsedMs] = useState(0);

  const abortedRef = useRef(false);

  const syncFromScanRecord = useCallback((scanData) => {
    if (!scanData) return false;
    setScanRecord(scanData);
    if (Array.isArray(scanData.phase_history) && scanData.phase_history.length > 0) {
      setPhaseHistory(scanData.phase_history);
    }
    if (scanData.current_phase) {
      setCurrentPhase(scanData.current_phase);
    }
    if (scanData.progress_message) {
      setMessage(scanData.progress_message);
    }
    if (scanData.risk_level) setRiskLevel(scanData.risk_level);
    if (scanData.risk_score !== undefined && scanData.risk_score !== null) {
      setRiskScore(scanData.risk_score);
    }

    if (scanData.status === 'COMPLETED') {
      setCurrentPhase('COMPLETED');
      setDone(true);
      setConnState('CLOSED');
      return true;
    }
    if (scanData.status === 'FAILED') {
      setFailed(true);
      setErrorMsg(scanData.error_message || scanData.progress_message || 'Scan failed or was interrupted.');
      setConnState('CLOSED');
      return true;
    }
    return false;
  }, []);

  const handleAbort = async () => {
    abortedRef.current = true;
    setFailed(true);
    setConnState('CLOSED');
    setErrorMsg('Scan cancelled by analyst.');
    try {
      await scansApi.cancel(scanId);
    } catch {
      // already finished or handled cleanly
    }
    toast.info('Scan cancellation requested.');
  };

  const handleRetryScan = async () => {
    if (!scanRecord?.artifact_id || retryingScan) return;
    setRetryingScan(true);
    try {
      const res = await scansApi.create(scanRecord.artifact_id);
      toast.success('New scan dispatched.');
      navigate(`/scans/${res.data.id}/progress`);
    } catch (err) {
      toast.error(apiErrorMessage(err, 'Unable to re-run scan.'));
    } finally {
      setRetryingScan(false);
    }
  };

  useEffect(() => {
    if (done || failed) return undefined;
    const start = Date.now();
    const timer = window.setInterval(() => setElapsedMs(Date.now() - start), 200);
    return () => window.clearInterval(timer);
  }, [done, failed]);

  useEffect(() => {
    if (!scanId) return undefined;
    abortedRef.current = false;
    const controller = new AbortController();
    let reconnectAttempt = 0;
    let redirectTimer = null;

    const handleSsePayload = (data) => {
      const phase = data.phase || 'QUEUED';
      setCurrentPhase(phase);
      if (data.message) setMessage(data.message);
      if (Array.isArray(data.phase_history) && data.phase_history.length > 0) {
        setPhaseHistory(data.phase_history);
      }
      if (data.risk_level) setRiskLevel(data.risk_level);
      if (data.risk_score !== undefined) setRiskScore(data.risk_score);

      if (phase === 'COMPLETED') {
        setDone(true);
        setConnState('CLOSED');
        toast.success('Security scan completed.');
        redirectTimer = window.setTimeout(() => {
          if (!abortedRef.current) navigate(`/scans/${scanId}`);
        }, 1000);
        return true;
      }
      if (phase === 'FAILED') {
        setFailed(true);
        setConnState('CLOSED');
        const msg = data.error_message || data.message || 'Scan failed or was cancelled.';
        setErrorMsg(msg);
        toast.error(msg);
        return true;
      }
      return false;
    };

    const connectStream = async () => {
      // Step 1: Hydrate initial state directly from persistent DB endpoint first
      try {
        const res = await scansApi.get(scanId);
        if (controller.signal.aborted) return;
        const terminal = syncFromScanRecord(res.data);
        if (terminal) {
          if (res.data.status === 'COMPLETED') {
            redirectTimer = window.setTimeout(() => {
              if (!controller.signal.aborted) navigate(`/scans/${scanId}`);
            }, 900);
          }
          return;
        }
      } catch (initErr) {
        if (controller.signal.aborted) return;
        setFailed(true);
        setConnState('CLOSED');
        setErrorMsg(apiErrorMessage(initErr, 'Scan record could not be loaded.'));
        return;
      }

      // Step 2: Stream live updates via fetch() ReadableStream with Bearer header (no URL token exposure)
      while (!controller.signal.aborted && !abortedRef.current) {
        setConnState(reconnectAttempt > 0 ? 'RECONNECTING' : 'CONNECTING');
        try {
          const token = tokenStorage.read('access_token');
          const res = await fetch(scansApi.statusStreamUrl(scanId), {
            headers: token ? { Authorization: `Bearer ${token}` } : {},
            signal: controller.signal,
          });
          if (!res.ok || !res.body) {
            throw new Error(`Stream HTTP ${res.status}`);
          }
          setConnState('CONNECTED');
          reconnectAttempt = 0;

          const reader = res.body.getReader();
          const decoder = new TextDecoder();
          let buffer = '';

          while (!controller.signal.aborted && !abortedRef.current) {
            const { value, done: streamDone } = await reader.read();
            if (streamDone) break;
            buffer += decoder.decode(value, { stream: true });
            const chunks = buffer.split('\n\n');
            buffer = chunks.pop() || '';
            for (const chunk of chunks) {
              const line = chunk
                .split('\n')
                .find((l) => l.startsWith('data:'));
              if (!line) continue;
              const rawJson = line.slice(5).trim();
              if (!rawJson) continue;
              try {
                const payload = JSON.parse(rawJson);
                if (handleSsePayload(payload)) return;
              } catch {
                // ignore malformed chunk
              }
            }
          }
        } catch {
          if (controller.signal.aborted || abortedRef.current) return;
        }

        // Check persistent DB state on disconnect / stream close before reconnecting
        try {
          const check = await scansApi.get(scanId);
          if (controller.signal.aborted) return;
          const terminal = syncFromScanRecord(check.data);
          if (terminal) {
            setConnState('SYNCED_DB');
            if (check.data.status === 'COMPLETED') {
              redirectTimer = window.setTimeout(() => {
                if (!controller.signal.aborted) navigate(`/scans/${scanId}`);
              }, 900);
            }
            return;
          }
        } catch {
          // ignore transient error while retrying
        }

        reconnectAttempt += 1;
        if (reconnectAttempt > 5) {
          setConnState('SYNCED_DB');
          setFailed(true);
          setErrorMsg('Lost connection to the scan progress stream. Check Scan History or retry.');
          return;
        }
        await new Promise((r) => window.setTimeout(r, Math.min(3000, reconnectAttempt * 800)));
      }
    };

    connectStream();

    return () => {
      abortedRef.current = true;
      controller.abort();
      if (redirectTimer) window.clearTimeout(redirectTimer);
    };
  }, [scanId, navigate, toast, syncFromScanRecord]);

  const currentIdx = STAGE_INDEX[currentPhase] ?? (failed ? -1 : 0);
  const completedStages = done ? STAGES.length : Math.max(0, currentIdx);
  const historyByPhase = Object.fromEntries((phaseHistory || []).map((h) => [h.phase, h]));

  return (
    <PageShell maxWidth={900}>
      <PageHeader
        icon={failed ? ShieldAlert : done ? ShieldCheck : Activity}
        title={failed ? 'Scan Failed or Cancelled' : done ? 'Static Security Scan Complete' : 'Running Static Security Scan'}
        subtitle={`Scan ID: ${scanId}`}
        tone={failed ? '#ef4444' : done ? '#10b981' : '#3b82f6'}
        badge={
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.35rem',
              padding: '0.2rem 0.55rem',
              borderRadius: 999,
              fontSize: '0.7rem',
              fontWeight: 700,
              border: '1px solid var(--color-border)',
              background: 'var(--color-card-subtle-bg)',
              color: connState === 'CONNECTED' ? '#10b981' : connState === 'RECONNECTING' ? '#f59e0b' : 'var(--color-text-muted)',
            }}
          >
            {connState === 'RECONNECTING' ? <WifiOff size={12} /> : <Wifi size={12} />}
            {connState === 'CONNECTED'
              ? 'Live SSE Connected'
              : connState === 'RECONNECTING'
                ? 'Reconnecting Stream…'
                : connState === 'SYNCED_DB'
                  ? 'Synced from Database'
                  : connState === 'CLOSED'
                    ? (done ? 'Completed' : 'Disconnected')
                    : 'Connecting…'}
          </span>
        }
        actions={
          !done && !failed ? (
            <button type="button" id="btn-abort-scan" className="btn btn-danger" onClick={handleAbort} style={{ fontSize: '0.8rem' }}>
              <XCircle size={14} /> Abort Scan
            </button>
          ) : (
            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
              <button type="button" className="btn btn-ghost" onClick={() => navigate('/upload')} style={{ fontSize: '0.8rem' }}>
                <ArrowLeft size={14} /> Back to Upload
              </button>
              {failed && canMutate && scanRecord?.artifact_id && (
                <button type="button" className="btn btn-secondary" onClick={handleRetryScan} disabled={retryingScan} style={{ fontSize: '0.8rem' }}>
                  <RefreshCw size={14} className={retryingScan ? 'spin' : undefined} /> Re-run Scan
                </button>
              )}
              <button type="button" className="btn btn-primary" onClick={() => navigate(`/scans/${scanId}`)} style={{ fontSize: '0.8rem' }}>
                Open Scan Record <ArrowRight size={14} />
              </button>
            </div>
          )
        }
      />

      <StaticAnalysisBanner />

      {failed && errorMsg && (
        <div className="alert-error" style={{ marginBottom: '1.25rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.75rem' }}>
          <span><strong>Scan did not complete:</strong> {errorMsg}</span>
          {canMutate && scanRecord?.artifact_id && (
            <button type="button" className="btn btn-secondary" onClick={handleRetryScan} disabled={retryingScan} style={{ fontSize: '0.76rem' }}>
              <RefreshCw size={13} /> Retry Scan
            </button>
          )}
        </div>
      )}

      {/* Stage-Based Pipeline Progress (No fake percentages) */}
      <SectionPanel
        title="Backend Pipeline Stages"
        subtitle={message || 'Waiting for stage updates…'}
        action={
          <span className="font-mono tabular-nums" style={{ fontSize: '0.76rem', fontWeight: 700, color: 'var(--color-text-muted)' }}>
            Stage {done ? STAGES.length : Math.min(completedStages + 1, STAGES.length)} of {STAGES.length} · {(elapsedMs / 1000).toFixed(1)}s
          </span>
        }
        style={{ marginBottom: '1.25rem' }}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
          {STAGES.map((stage, idx) => {
            const hist = historyByPhase[stage.key];
            const isCompleted = done || hist?.status === 'completed' || (currentIdx > idx && !failed);
            const isCurrent = !done && !failed && (currentPhase === stage.key || currentIdx === idx);
            const isStageFailed = failed && !isCompleted && (hist?.status === 'failed' || currentIdx === idx);
            const Icon = stage.icon;
            return (
              <div
                key={stage.key}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '0.85rem',
                  padding: '0.75rem 0.95rem',
                  borderRadius: 10,
                  border: `1px solid ${isStageFailed ? 'rgba(239,68,68,0.45)' : isCurrent ? 'var(--color-primary)' : 'var(--color-border)'}`,
                  background: isStageFailed ? 'rgba(239,68,68,0.08)' : isCurrent ? 'var(--color-primary-light)' : 'var(--color-card-subtle-bg)',
                  opacity: !isCompleted && !isCurrent && !isStageFailed ? 0.52 : 1,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.8rem', minWidth: 0, flex: 1 }}>
                  <span style={{ color: isStageFailed ? '#ef4444' : isCompleted ? '#10b981' : isCurrent ? 'var(--color-primary)' : 'var(--color-text-muted)', flexShrink: 0 }}>
                    {isStageFailed ? <XCircle size={18} /> : isCompleted ? <CheckCircle2 size={18} /> : isCurrent ? <Loader2 size={18} className="spin" /> : <Icon size={18} />}
                  </span>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: '0.84rem', fontWeight: 700, color: 'var(--color-text)' }}>{stage.label}</div>
                    <div style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)' }}>
                      {isCurrent && message ? message : hist?.message || stage.desc}
                    </div>
                  </div>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', flexShrink: 0, gap: 2 }}>
                  <span style={{ fontSize: '0.68rem', fontWeight: 700, textTransform: 'uppercase', color: isStageFailed ? '#ef4444' : isCompleted ? '#10b981' : isCurrent ? 'var(--color-primary)' : 'var(--color-text-muted)' }}>
                    {isStageFailed ? 'Failed' : isCompleted ? 'Completed' : isCurrent ? 'Running' : 'Pending'}
                  </span>
                  {hist?.timestamp && (
                    <span className="font-mono" style={{ fontSize: '0.67rem', color: 'var(--color-text-muted)' }}>
                      {formatDateTime(hist.timestamp)}
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </SectionPanel>

      {done && !failed && riskLevel && (
        <SectionPanel title="Assessment Result">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '1rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
              <RiskBadge level={riskLevel} />
              {riskScore !== null && (
                <span className="font-mono tabular-nums" style={{ fontWeight: 800, fontSize: '1.15rem' }}>
                  {riskScore} pts
                </span>
              )}
            </div>
            <button type="button" className="btn btn-primary" onClick={() => navigate(`/scans/${scanId}`)}>
              View Detailed Findings &amp; Report <ArrowRight size={14} />
            </button>
          </div>
        </SectionPanel>
      )}
    </PageShell>
  );
}
