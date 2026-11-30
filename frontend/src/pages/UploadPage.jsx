/**
 * AISecGuard — Upload & Static Security Scan Workflow
 * Single unified Upload & Scan method:
 *   1. Select / Drop Artifact -> Display complete file metadata & full SHA-256 inside the upload card
 *   2. Bottom-center Scan button -> Upload & dispatch 7-stage server-side static scan
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useDropzone } from 'react-dropzone';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Cpu,
  Eye,
  FileCode,
  History,
  Loader2,
  Play,
  Plus,
  RotateCcw,
  ShieldCheck,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import { apiErrorMessage, artifactsApi, scansApi, systemApi } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { deviceCache } from '../utils/deviceCache';
import {
  CopyHashButton,
  PageHeader,
  PageShell,
  RiskBadge,
  SectionPanel,
  StaticAnalysisBanner,
  TypeBadge,
  formatBytes,
  formatDateTime,
  formatScore,
} from '../components/ui/AnalystUI';

const FALLBACK_INFO = {
  max_upload_mb: 100,
  scanners: [
    { artifact_type: 'MODEL', name: 'ModelScanner', extensions: ['.pkl', '.joblib', '.h5', '.pt', '.pth', '.onnx', '.bin', '.safetensors', '.zip'] },
    { artifact_type: 'DATASET', name: 'DatasetScanner', extensions: ['.csv', '.json', '.parquet', '.jsonl'] },
    { artifact_type: 'DEPENDENCY', name: 'DependencyScanner', extensions: ['.txt', '.toml'] },
  ],
};

const STEPS = [
  { num: 1, title: 'Upload', desc: 'Select & inspect artifact' },
  { num: 2, title: 'Scan', desc: '7-stage static inspection' },
  { num: 3, title: 'Results', desc: 'Risk score & report' },
];

function extOf(name) {
  const i = name.lastIndexOf('.');
  return i === -1 ? '' : name.slice(i).toLowerCase();
}

async function computeFileSha256(file) {
  if (!window.crypto?.subtle || file.size > 100 * 1024 * 1024) return null;
  try {
    const buf = await file.arrayBuffer();
    const digest = await window.crypto.subtle.digest('SHA-256', buf);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  } catch {
    return null;
  }
}

let nextId = 0;

export default function UploadPage() {
  const navigate = useNavigate();
  const toast = useToast();
  const { user } = useAuth();
  const isAuditor = user?.role === 'AUDITOR';

  const [info, setInfo] = useState(FALLBACK_INFO);
  const [items, setItems] = useState([]);
  const [recentScans, setRecentScans] = useState([]);
  const [running, setRunning] = useState(false);

  const refreshRecentScans = useCallback(() => {
    scansApi.list({ limit: 5 }).then((r) => setRecentScans(r.data?.scans || [])).catch(() => {});
  }, []);

  useEffect(() => {
    let active = true;
    systemApi
      .info()
      .then((r) => {
        if (active && r.data) setInfo(r.data);
      })
      .catch(() => {});
    scansApi
      .list({ limit: 5 })
      .then((r) => {
        if (active) setRecentScans(r.data?.scans || []);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const extToType = useMemo(() => {
    const map = {};
    (info.scanners || []).forEach((s) => {
      (s.extensions || []).forEach((e) => {
        map[e.toLowerCase()] = s.artifact_type;
      });
    });
    return map;
  }, [info]);

  const scannerByType = useMemo(() => {
    const map = {};
    (info.scanners || []).forEach((s) => {
      map[s.artifact_type] = s;
    });
    return map;
  }, [info]);

  const onDrop = useCallback(
    async (files) => {
      const maxBytes = (info.max_upload_mb || 100) * 1024 * 1024;
      const newItems = await Promise.all(
        files.map(async (file) => {
          const ext = extOf(file.name);
          const type = extToType[ext];
          let error = null;
          if (!type) {
            error = `Unsupported file extension ${ext || '(none)'}.`;
          } else if (file.size === 0) {
            error = 'File is empty (0 bytes) and cannot be scanned.';
          } else if (file.size > maxBytes) {
            error = `File (${formatBytes(file.size)}) exceeds active ${info.max_upload_mb} MB policy limit.`;
          }

          if (error) toast.warning(`${file.name}: ${error}`);
          const clientSha256 = error ? null : await computeFileSha256(file);
          return {
            id: ++nextId,
            file,
            ext: ext || '(none)',
            type,
            clientSha256,
            serverArtifact: null,
            uploadedBytes: 0,
            totalBytes: file.size,
            status: error ? 'invalid' : 'queued',
            stageLabel: error ? 'Validation failed' : 'Ready to upload & scan',
            error,
            scan: null,
          };
        })
      );
      setItems((prev) => [...prev, ...newItems]);
    },
    [extToType, info.max_upload_mb, toast]
  );

  const { getRootProps, getInputProps, isDragActive, open } = useDropzone({
    onDrop,
    multiple: true,
    disabled: running || isAuditor,
  });

  const queued = items.filter((it) => it.status === 'queued');
  const completed = items.filter((it) => it.status === 'done');
  const failedOrInvalid = items.filter((it) => it.status === 'error' || it.status === 'invalid');

  const activeStep = running ? 2 : completed.length > 0 && queued.length === 0 ? 3 : 1;

  const updateItem = (id, patch) => setItems((prev) => prev.map((it) => (it.id === id ? { ...it, ...patch } : it)));

  const retryItem = (id) => {
    updateItem(id, { status: 'queued', error: null, uploadedBytes: 0, stageLabel: 'Ready to retry upload & scan' });
  };

  const startScans = async () => {
    if (isAuditor) {
      toast.error('Auditor accounts have read-only permissions.');
      return;
    }
    if (queued.length === 0) return;

    setRunning(true);
    const singleFile = queued.length === 1;

    for (const item of queued) {
      try {
        updateItem(item.id, {
          status: 'running',
          uploadedBytes: 0,
          stageLabel: 'Uploading payload securely to isolated storage…',
          error: null,
        });

        let uploaded = item.serverArtifact;
        if (!uploaded) {
          const form = new FormData();
          form.append('file', item.file);

          const uploadRes = await artifactsApi.upload(form, (progressEvent) => {
            if (progressEvent?.loaded != null) {
              updateItem(item.id, {
                uploadedBytes: progressEvent.loaded,
                totalBytes: progressEvent.total || item.file.size,
                stageLabel: `Uploading (${formatBytes(progressEvent.loaded)} / ${formatBytes(progressEvent.total || item.file.size)})…`,
              });
            }
          });
          uploaded = uploadRes.data;
          updateItem(item.id, {
            serverArtifact: uploaded,
            uploadedBytes: item.file.size,
            stageLabel: 'Upload complete · Server SHA-256 recorded',
          });
        }

        updateItem(item.id, { stageLabel: 'Dispatching static security scan job…' });
        const scan = (await scansApi.create(uploaded.id)).data;
        deviceCache.saveScan(scan);
        updateItem(item.id, { status: 'done', stageLabel: 'Scan dispatched', scan });

        if (singleFile) {
          navigate(`/scans/${scan.id}/progress`);
          return;
        }
      } catch (err) {
        const msg = apiErrorMessage(err, 'Upload or scan dispatch failed.');
        updateItem(item.id, { status: 'error', stageLabel: 'Failed', error: msg });
        toast.error(`${item.file.name}: ${msg}`);
      }
    }

    setRunning(false);
    refreshRecentScans();
  };

  return (
    <PageShell maxWidth={1240}>
      <PageHeader
        icon={UploadCloud}
        title="Upload & Static Security Scan"
        subtitle="Inspect AI models, training datasets, and dependency manifests using static byte & opcode analysis."
        tone="#4f46e5"
      />

      <StaticAnalysisBanner />

      {isAuditor && (
        <div className="alert-warning" style={{ marginBottom: '1.25rem' }}>
          <AlertTriangle size={16} />
          <span>Your account role is <strong>AUDITOR</strong> (read-only). Uploading or triggering new scans requires ANALYST or ADMIN permissions.</span>
        </div>
      )}

      {/* ── 3-Step Progress Stepper: Upload -> Scan -> Results ── */}
      <div
        className="asg-panel"
        style={{
          padding: '0.9rem 1.25rem',
          marginBottom: '1.35rem',
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 190px), 1fr))',
          gap: '0.75rem',
        }}
      >
        {STEPS.map((s) => {
          const isDone = activeStep > s.num;
          const isCurrent = activeStep === s.num;
          return (
            <div key={s.num} style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', opacity: activeStep < s.num ? 0.5 : 1 }}>
              <span
                style={{
                  width: 28,
                  height: 28,
                  borderRadius: '50%',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: '0.76rem',
                  fontWeight: 700,
                  flexShrink: 0,
                  background: isDone ? '#10b981' : isCurrent ? 'var(--color-primary)' : 'var(--color-btn-ghost-bg)',
                  color: isDone || isCurrent ? '#ffffff' : 'var(--color-text-muted)',
                  border: isDone || isCurrent ? 'none' : '1px solid var(--color-border)',
                }}
              >
                {isDone ? <CheckCircle2 size={14} /> : s.num}
              </span>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--color-text)' }}>{s.title}</div>
                <div style={{ fontSize: '0.7rem', color: 'var(--color-text-muted)' }}>{s.desc}</div>
              </div>
            </div>
          );
        })}
      </div>

      {/* ── Main Two-Column Grid ────────────────────────────────── */}
      <div className="upload-main-grid">
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem', minWidth: 0 }}>
          {/* Unified Upload & Scan Card */}
          <SectionPanel
            icon={UploadCloud}
            title="Upload & Scan Artifact"
            subtitle={`Supported formats up to ${info.max_upload_mb} MB per file (enforced server-side)`}
            action={
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                {failedOrInvalid.length > 0 && !running && (
                  <button
                    type="button"
                    className="btn btn-ghost"
                    style={{ fontSize: '0.74rem', padding: '0.25rem 0.6rem' }}
                    onClick={() => setItems((prev) => prev.filter((x) => x.status !== 'invalid' && x.status !== 'error'))}
                  >
                    Clear Failed ({failedOrInvalid.length})
                  </button>
                )}
                {items.length > 0 && !running && (
                  <button
                    type="button"
                    className="btn btn-ghost"
                    style={{ fontSize: '0.74rem', padding: '0.25rem 0.6rem' }}
                    onClick={() => setItems([])}
                  >
                    Clear All
                  </button>
                )}
              </div>
            }
          >
            {/* Empty State: Full Dropzone */}
            {items.length === 0 ? (
              <div
                {...getRootProps()}
                style={{
                  border: `2px dashed ${isDragActive ? 'var(--color-primary)' : 'var(--color-border)'}`,
                  borderRadius: 12,
                  padding: '2.5rem 1.5rem',
                  textAlign: 'center',
                  background: isDragActive ? 'var(--color-primary-light)' : 'var(--color-card-subtle-bg)',
                  cursor: running || isAuditor ? 'not-allowed' : 'pointer',
                  transition: 'all 0.18s ease',
                }}
              >
                <input {...getInputProps()} />
                <div
                  style={{
                    width: 52,
                    height: 52,
                    borderRadius: 12,
                    background: 'var(--color-primary-light)',
                    color: 'var(--color-primary)',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    marginBottom: '0.85rem',
                  }}
                >
                  <UploadCloud size={26} />
                </div>
                <div style={{ fontSize: '0.98rem', fontWeight: 700, color: 'var(--color-text)' }}>
                  {isDragActive ? 'Drop files to select…' : 'Drag & drop AI artifacts here, or click to browse'}
                </div>
                <p style={{ fontSize: '0.78rem', color: 'var(--color-text-muted)', marginTop: '0.35rem' }}>
                  Select a model, dataset, or dependency file to view its full details and start scanning.
                </p>
                <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: '0.35rem', marginTop: '1rem' }}>
                  {(info.scanners || []).map((s) => (
                    <span
                      key={s.artifact_type}
                      style={{
                        fontSize: '0.7rem',
                        padding: '0.22rem 0.58rem',
                        borderRadius: 6,
                        background: 'var(--color-surface)',
                        border: '1px solid var(--color-border)',
                        color: 'var(--color-text-muted)',
                        fontFamily: 'JetBrains Mono, monospace',
                      }}
                    >
                      {s.artifact_type}: {s.extensions.join(', ')}
                    </span>
                  ))}
                </div>
              </div>
            ) : (
              /* Selected Files View: Complete details displayed inside the upload card */
              <div
                {...getRootProps({ onClick: (e) => e.stopPropagation() })}
                style={{
                  border: `2px dashed ${isDragActive ? 'var(--color-primary)' : 'var(--color-border)'}`,
                  borderRadius: 12,
                  padding: '1.15rem',
                  background: isDragActive ? 'var(--color-primary-light)' : 'var(--color-card-subtle-bg)',
                  transition: 'all 0.18s ease',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.85rem',
                }}
              >
                <input {...getInputProps()} />

                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem' }}>
                  <div style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--color-text)' }}>
                    Selected Artifact{items.length > 1 ? `s (${items.length})` : ''}
                  </div>
                  {!running && !isAuditor && (
                    <button
                      type="button"
                      className="btn btn-secondary"
                      style={{ fontSize: '0.74rem', padding: '0.3rem 0.7rem' }}
                      onClick={open}
                    >
                      <Plus size={13} /> Add / Select Another File
                    </button>
                  )}
                </div>

                {items.map((item) => {
                  const uploadPct =
                    item.totalBytes > 0 && item.uploadedBytes > 0
                      ? Math.min(100, Math.round((item.uploadedBytes / item.totalBytes) * 100))
                      : 0;
                  const activeHash = item.serverArtifact?.sha256 || item.clientSha256;
                  const matchedScanner = item.type ? scannerByType[item.type] : null;

                  return (
                    <div
                      key={item.id}
                      style={{
                        padding: '1rem 1.1rem',
                        borderRadius: 10,
                        border: `1px solid ${item.error ? 'rgba(239,68,68,0.45)' : item.status === 'done' ? 'rgba(16,185,129,0.4)' : 'var(--color-border)'}`,
                        background: 'var(--color-surface)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '0.75rem',
                      }}
                    >
                      {/* Top Header: Full Filename + Action Icons */}
                      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '0.75rem' }}>
                        <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.7rem', minWidth: 0, flex: 1 }}>
                          <div
                            style={{
                              width: 38,
                              height: 38,
                              borderRadius: 9,
                              background: item.error ? 'rgba(239,68,68,0.12)' : 'var(--color-primary-light)',
                              color: item.error ? '#ef4444' : 'var(--color-primary)',
                              display: 'inline-flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              flexShrink: 0,
                              marginTop: 2,
                            }}
                          >
                            <FileCode size={20} />
                          </div>
                          <div style={{ minWidth: 0, flex: 1 }}>
                            <div
                              style={{
                                fontSize: '0.92rem',
                                fontWeight: 700,
                                color: 'var(--color-text)',
                                wordBreak: 'break-word',
                                lineHeight: 1.35,
                              }}
                            >
                              {item.file.name}
                            </div>
                            <div style={{ fontSize: '0.75rem', color: item.error ? '#ef4444' : 'var(--color-text-muted)', marginTop: 3 }}>
                              {item.error || item.stageLabel}
                            </div>
                          </div>
                        </div>

                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexShrink: 0 }}>
                          {item.status === 'running' && <Loader2 size={16} className="spin" style={{ color: 'var(--color-primary)' }} />}
                          {item.status === 'error' && !running && (
                            <button type="button" className="btn btn-secondary" style={{ fontSize: '0.73rem', padding: '0.26rem 0.6rem' }} onClick={() => retryItem(item.id)}>
                              <RotateCcw size={12} /> Retry
                            </button>
                          )}
                          {item.status === 'done' && item.scan && (
                            <>
                              <RiskBadge level={item.scan.risk_level} compact />
                              <span className="font-mono" style={{ fontSize: '0.75rem', fontWeight: 700 }}>{formatScore(item.scan.risk_score)} pts</span>
                              <button type="button" className="btn btn-secondary" style={{ fontSize: '0.74rem', padding: '0.28rem 0.6rem' }} onClick={() => navigate(`/scans/${item.scan.id}/progress`)}>
                                Track / Report <ArrowRight size={12} />
                              </button>
                            </>
                          )}
                          {!running && (
                            <button
                              type="button"
                              onClick={() => setItems((prev) => prev.filter((x) => x.id !== item.id))}
                              aria-label="Remove file"
                              title="Remove file"
                              style={{ background: 'none', border: 'none', color: 'var(--color-text-muted)', cursor: 'pointer', padding: 4 }}
                            >
                              <Trash2 size={15} />
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Complete File Metadata Grid */}
                      <div
                        style={{
                          display: 'grid',
                          gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 155px), 1fr))',
                          gap: '0.6rem',
                          padding: '0.65rem 0.8rem',
                          borderRadius: 8,
                          background: 'var(--color-card-subtle-bg)',
                          border: '1px solid var(--color-border-subtle)',
                        }}
                      >
                        <div>
                          <div style={{ fontSize: '0.66rem', fontWeight: 700, textTransform: 'uppercase', color: 'var(--color-text-muted)', marginBottom: 3 }}>
                            Artifact Type
                          </div>
                          <div>{item.type ? <TypeBadge type={item.type} /> : <span style={{ fontSize: '0.78rem', color: '#ef4444', fontWeight: 600 }}>Unsupported</span>}</div>
                        </div>

                        <div>
                          <div style={{ fontSize: '0.66rem', fontWeight: 700, textTransform: 'uppercase', color: 'var(--color-text-muted)', marginBottom: 3 }}>
                            File Extension
                          </div>
                          <div className="font-mono" style={{ fontSize: '0.79rem', fontWeight: 600, color: 'var(--color-text)' }}>
                            {item.ext}
                          </div>
                        </div>

                        <div>
                          <div style={{ fontSize: '0.66rem', fontWeight: 700, textTransform: 'uppercase', color: 'var(--color-text-muted)', marginBottom: 3 }}>
                            File Size
                          </div>
                          <div style={{ fontSize: '0.79rem', fontWeight: 600, color: 'var(--color-text)' }}>
                            {formatBytes(item.file.size)} <span style={{ fontSize: '0.7rem', color: 'var(--color-text-muted)' }}>({item.file.size.toLocaleString()} bytes)</span>
                          </div>
                        </div>

                        <div>
                          <div style={{ fontSize: '0.66rem', fontWeight: 700, textTransform: 'uppercase', color: 'var(--color-text-muted)', marginBottom: 3 }}>
                            Static Scanner
                          </div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.3rem', fontSize: '0.78rem', fontWeight: 600, color: 'var(--color-text)' }}>
                            <Cpu size={13} style={{ color: 'var(--color-primary)', flexShrink: 0 }} />
                            <span>{matchedScanner?.name || 'Not applicable'}</span>
                          </div>
                        </div>
                      </div>

                      {/* Complete 64-char SHA-256 Digest */}
                      {activeHash && (
                        <div
                          style={{
                            padding: '0.55rem 0.8rem',
                            borderRadius: 8,
                            background: 'var(--color-card-subtle-bg)',
                            border: '1px solid var(--color-border-subtle)',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: '0.6rem',
                            flexWrap: 'wrap',
                          }}
                        >
                          <div style={{ minWidth: 0, flex: 1 }}>
                            <div style={{ fontSize: '0.66rem', fontWeight: 700, textTransform: 'uppercase', color: 'var(--color-text-muted)', marginBottom: 2 }}>
                              {item.serverArtifact ? 'Server Verified SHA-256 Digest' : 'Complete Local SHA-256 Digest'}
                            </div>
                            <div className="font-mono" style={{ fontSize: '0.74rem', color: 'var(--color-text)', wordBreak: 'break-all' }}>
                              {activeHash}
                            </div>
                          </div>
                          <CopyHashButton value={activeHash} truncateLen={12} />
                        </div>
                      )}

                      {/* Real Byte Upload Progress Bar while transferring */}
                      {item.status === 'running' && uploadPct > 0 && uploadPct < 100 && (
                        <div style={{ height: 6, borderRadius: 999, background: 'var(--color-border-subtle)', overflow: 'hidden' }}>
                          <div style={{ height: '100%', width: `${uploadPct}%`, background: 'var(--color-primary)', transition: 'width 0.15s ease' }} />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {/* Bottom-Center Scan Action Bar */}
            <div
              style={{
                marginTop: '1.35rem',
                paddingTop: '1.1rem',
                borderTop: '1px solid var(--color-border)',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '0.65rem',
              }}
            >
              <button
                type="button"
                id="btn-start-scan"
                className="btn btn-primary"
                disabled={running || isAuditor || queued.length === 0}
                onClick={startScans}
                style={{
                  minWidth: 240,
                  padding: '0.72rem 1.75rem',
                  fontSize: '0.9rem',
                  justifyContent: 'center',
                }}
              >
                {running ? <Loader2 size={16} className="spin" /> : <Play size={16} />}
                <span>
                  {running
                    ? 'Uploading & Scanning…'
                    : queued.length > 1
                      ? `Scan ${queued.length} Artifacts`
                      : 'Start Static Scan'}
                </span>
              </button>
              <div style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)', textAlign: 'center' }}>
                {queued.length === 0
                  ? 'Select a supported artifact above to enable static scanning.'
                  : `${queued.length} artifact${queued.length > 1 ? 's' : ''} ready · Executes Integrity + Static Scanner + Lineage + Risk Engine without code execution.`}
              </div>
            </div>
          </SectionPanel>

          {/* Batch Summary when multiple files finish */}
          {completed.length > 0 && (
            <SectionPanel icon={CheckCircle2} title="Scan Results Summary" subtitle="Click any scan to open its live progress or full report" noPadding>
              <div style={{ overflowX: 'auto' }}>
                <table className="table">
                  <thead>
                    <tr>
                      <th>Artifact</th>
                      <th>Type</th>
                      <th>Risk Level</th>
                      <th>Score</th>
                      <th style={{ textAlign: 'right' }}>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {completed.map((it) => (
                      <tr key={it.id}>
                        <td style={{ fontWeight: 600 }}>{it.file.name}</td>
                        <td><TypeBadge type={it.type} /></td>
                        <td><RiskBadge level={it.scan?.risk_level} compact /></td>
                        <td className="font-mono tabular-nums" style={{ fontWeight: 700 }}>{formatScore(it.scan?.risk_score)} pts</td>
                        <td style={{ textAlign: 'right' }}>
                          <button type="button" className="btn btn-secondary" style={{ fontSize: '0.75rem', padding: '0.28rem 0.6rem' }} onClick={() => navigate(`/scans/${it.scan?.id}`)}>
                            <Eye size={13} /> Open Report
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </SectionPanel>
          )}
        </div>

        {/* Right Sidebar: Real Pipeline Phases & Recent Scans */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem', minWidth: 0 }}>
          <SectionPanel icon={ShieldCheck} title="7-Stage Static Pipeline" subtitle="Executed server-side without code execution">
            <ol style={{ margin: 0, paddingLeft: '1.15rem', display: 'flex', flexDirection: 'column', gap: '0.5rem', fontSize: '0.77rem', color: 'var(--color-text-muted)' }}>
              <li><strong style={{ color: 'var(--color-text)' }}>Scan Queued:</strong> Extension, size ({info.max_upload_mb} MB cap), UUID storage.</li>
              <li><strong style={{ color: 'var(--color-text)' }}>Provenance &amp; Integrity:</strong> SHA-256 baseline, expected hash, substitution checks.</li>
              <li><strong style={{ color: 'var(--color-text)' }}>Static Scanner:</strong> Pickle opcodes, dataframe stats, or CVE/typosquat parsing.</li>
              <li><strong style={{ color: 'var(--color-text)' }}>Lineage Checks:</strong> Upstream quarantine &amp; dataset drift propagation.</li>
              <li><strong style={{ color: 'var(--color-text)' }}>Risk Calculation:</strong> Deterministic severity-weighted point aggregation.</li>
              <li><strong style={{ color: 'var(--color-text)' }}>Finding Persistence:</strong> Save findings, audit log, and auto-quarantine policies.</li>
              <li><strong style={{ color: 'var(--color-text)' }}>Scan Completed:</strong> ReportLab PDF, JSON, &amp; ML-BOM exports ready.</li>
            </ol>
          </SectionPanel>

          <SectionPanel
            icon={History}
            title="Recent Scans"
            action={
              <button type="button" className="btn btn-ghost" onClick={() => navigate('/scans')} style={{ fontSize: '0.74rem', padding: '0.25rem 0.55rem' }}>
                All
              </button>
            }
          >
            {recentScans.length === 0 ? (
              <div style={{ fontSize: '0.8rem', color: 'var(--color-text-muted)', textAlign: 'center', padding: '1rem 0' }}>
                No prior scans found.
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
                {recentScans.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => navigate(s.status === 'RUNNING' ? `/scans/${s.id}/progress` : `/scans/${s.id}`)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '0.5rem',
                      padding: '0.55rem 0.7rem',
                      borderRadius: 8,
                      border: '1px solid var(--color-border)',
                      background: 'var(--color-card-subtle-bg)',
                      cursor: 'pointer',
                      textAlign: 'left',
                      width: '100%',
                    }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: '0.79rem', fontWeight: 600, color: 'var(--color-text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {s.artifact?.original_filename || `Scan ${s.id.slice(0, 8)}`}
                      </div>
                      <div style={{ fontSize: '0.7rem', color: 'var(--color-text-muted)' }}>
                        {formatDateTime(s.started_at)}
                      </div>
                    </div>
                    <RiskBadge level={s.risk_level} compact />
                  </button>
                ))}
              </div>
            )}
          </SectionPanel>
        </div>
      </div>
    </PageShell>
  );
}
