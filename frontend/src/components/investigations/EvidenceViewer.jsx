/**
 * AISecGuard — Read-Only Technical Evidence Viewer
 * Safely displays detection evidence, formatted JSON or scanner text,
 * affected component/reference, metadata, and SHA-256 hashes without executing files.
 */

import { useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  FileCode,
  Fingerprint,
  Info,
} from 'lucide-react';
import { CopyHashButton, SectionPanel } from '../ui/AnalystUI';

export default function EvidenceViewer({ evidenceContext }) {
  const [expanded, setExpanded] = useState(true);
  const [copied, setCopied] = useState(false);

  if (!evidenceContext) return null;

  const {
    has_evidence: hasEvidence,
    evidence_format: evidenceFormat,
    formatted_evidence: formattedEvidence,
    summary,
    affected_component: affectedComponent,
    safe_file_reference: safeFileRef,
    scanner_rule: scannerRule,
    hashes = [],
    metadata = {},
  } = evidenceContext;

  const handleCopyEvidence = () => {
    if (!formattedEvidence) return;
    navigator.clipboard?.writeText(formattedEvidence).catch(() => {});
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  return (
    <SectionPanel
      icon={FileCode}
      title="Technical Evidence Viewer"
      subtitle="Read-only static inspection output — untrusted uploads are never executed or deserialized"
      action={
        hasEvidence ? (
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={handleCopyEvidence}
              style={{ fontSize: '0.75rem', padding: '0.28rem 0.6rem' }}
            >
              {copied ? <Check size={13} style={{ color: '#10b981' }} /> : <Copy size={13} />}
              <span>{copied ? 'Copied' : 'Copy Evidence'}</span>
            </button>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => setExpanded((prev) => !prev)}
              style={{ fontSize: '0.75rem', padding: '0.28rem 0.6rem' }}
            >
              {expanded ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
              <span>{expanded ? 'Collapse' : 'Expand'}</span>
            </button>
          </div>
        ) : null
      }
    >
      {/* Key Evidence Attributes */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 200px), 1fr))',
          gap: '0.85rem',
          marginBottom: '1rem',
          padding: '0.85rem',
          borderRadius: 10,
          border: '1px solid var(--color-border)',
          background: 'var(--color-card-subtle-bg)',
        }}
      >
        <div>
          <div style={{ fontSize: '0.68rem', fontWeight: 700, textTransform: 'uppercase', color: 'var(--color-text-muted)' }}>
            Affected File / Component
          </div>
          <div style={{ fontSize: '0.82rem', fontWeight: 600, color: 'var(--color-text)', marginTop: 3, wordBreak: 'break-word' }}>
            {affectedComponent || '—'}
          </div>
        </div>
        <div>
          <div style={{ fontSize: '0.68rem', fontWeight: 700, textTransform: 'uppercase', color: 'var(--color-text-muted)' }}>
            Safe Storage Reference
          </div>
          <div className="font-mono" style={{ fontSize: '0.76rem', color: 'var(--color-text)', marginTop: 3, wordBreak: 'break-all' }}>
            {safeFileRef || '—'}
          </div>
        </div>
        <div>
          <div style={{ fontSize: '0.68rem', fontWeight: 700, textTransform: 'uppercase', color: 'var(--color-text-muted)' }}>
            Detection Rule &amp; Engine
          </div>
          <div className="font-mono" style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--color-primary)', marginTop: 3 }}>
            {scannerRule || 'N/A'} · {metadata.scanner_type || 'STATIC'}
          </div>
        </div>
      </div>

      {/* Evidence Summary */}
      <div style={{ marginBottom: '0.9rem' }}>
        <div style={{ fontSize: '0.7rem', fontWeight: 700, textTransform: 'uppercase', color: 'var(--color-text-muted)', marginBottom: 4 }}>
          Evidence Summary
        </div>
        <div style={{ fontSize: '0.82rem', color: 'var(--color-text)', lineHeight: 1.5 }}>
          {summary}
        </div>
      </div>

      {/* Formatted Scanner Output / Missing Evidence State */}
      {hasEvidence ? (
        <div style={{ marginBottom: '1rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 }}>
            <span style={{ fontSize: '0.7rem', fontWeight: 700, textTransform: 'uppercase', color: 'var(--color-text-muted)' }}>
              Raw / Formatted Scanner Output ({evidenceFormat.toUpperCase()})
            </span>
          </div>
          {expanded ? (
            <pre
              data-testid="technical-evidence-output"
              style={{
                margin: 0,
                background: 'var(--color-code-bg)',
                border: '1px solid var(--color-border)',
                borderRadius: 10,
                padding: '0.9rem',
                fontSize: '0.76rem',
                lineHeight: 1.55,
                color: 'var(--color-text)',
                overflowX: 'auto',
                whiteSpace: 'pre-wrap',
                wordBreak: 'break-word',
                maxHeight: 360,
              }}
            >
              {formattedEvidence}
            </pre>
          ) : (
            <div
              style={{
                padding: '0.65rem 0.85rem',
                borderRadius: 8,
                border: '1px dashed var(--color-border)',
                fontSize: '0.76rem',
                color: 'var(--color-text-muted)',
              }}
            >
              Evidence output collapsed — click Expand to inspect full scanner trace.
            </div>
          )}
        </div>
      ) : (
        <div
          style={{
            padding: '0.9rem',
            borderRadius: 10,
            border: '1px dashed var(--color-border)',
            background: 'var(--color-card-subtle-bg)',
            display: 'flex',
            alignItems: 'center',
            gap: '0.55rem',
            fontSize: '0.8rem',
            color: 'var(--color-text-muted)',
            marginBottom: '1rem',
          }}
        >
          <Info size={16} />
          <span>No raw technical evidence snippet was recorded for this finding.</span>
        </div>
      )}

      {/* Hash Digests & Metadata Tags */}
      {hashes.length > 0 && (
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.7rem', fontWeight: 700, textTransform: 'uppercase', color: 'var(--color-text-muted)', marginBottom: 6 }}>
            <Fingerprint size={13} />
            <span>Cryptographic Hash Values</span>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
            {hashes.map((hash) => (
              <CopyHashButton key={hash} value={hash} truncateLen={0} />
            ))}
          </div>
        </div>
      )}
    </SectionPanel>
  );
}
