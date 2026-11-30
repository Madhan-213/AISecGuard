/**
 * AISecGuard — Supply Chain Node Inspector Panel (Phase 2)
 * Displays selected artifact metadata, SHA-256 integrity, provenance status,
 * related findings linking directly to Investigation Workspace (/investigations/:findingId),
 * and interactive upstream/downstream traversal controls.
 */

import { useState } from 'react';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpLeft,
  Eye,
  FileSearch,
  Fingerprint,
  GitBranch,
  History,
  Play,
  ShieldAlert,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  CopyHashButton,
  InvestigationStatusBadge,
  RiskBadge,
  SectionPanel,
  SeverityBadge,
  StatusBadge,
  TypeBadge,
  formatScore,
} from '../ui/AnalystUI';

export default function NodeInspectorPanel({
  node,
  upstreamNodes = [],
  downstreamNodes = [],
  traceMode = null, // null | 'UPSTREAM' | 'DOWNSTREAM'
  canScan = true,
  onSelectNode,
  onCenterGraph,
  onTraceUpstream,
  onTraceDownstream,
  onClearTrace,
  onOpenArtifact,
  onOpenScan,
  onInvestigateFinding,
  onRescan,
}) {
  const [relTab, setRelTab] = useState('UPSTREAM');

  if (!node) {
    return (
      <SectionPanel icon={History} title="Node Inspector" subtitle="Select any graph node to inspect details">
        <div style={{ fontSize: '0.82rem', color: 'var(--color-text-muted)', padding: '1rem 0', lineHeight: 1.55 }}>
          Click a model, dataset, or dependency node in the supply chain graph to inspect its SHA-256 fingerprint,
          provenance, latest scan risk score, findings, and upstream/downstream impact path.
        </div>
      </SectionPanel>
    );
  }

  const activeList = relTab === 'UPSTREAM' ? upstreamNodes : downstreamNodes;

  return (
    <SectionPanel
      icon={History}
      title="Selected Node Inspector"
      subtitle={node.name}
      action={
        traceMode ? (
          <button type="button" className="btn btn-ghost" onClick={onClearTrace} style={{ fontSize: '0.72rem', padding: '0.25rem 0.55rem' }}>
            <X size={12} /> Clear Trace
          </button>
        ) : null
      }
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.95rem', fontSize: '0.81rem' }}>
        {/* Type, Lifecycle, Risk Badges */}
        <div>
          <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap', alignItems: 'center' }}>
            <TypeBadge type={node.artifact_type} />
            <StatusBadge status={node.status} />
            {node.risk_level && <RiskBadge level={node.risk_level} compact />}
            {node.risk_score != null && (
              <span className="font-mono" style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--color-text-muted)' }}>
                {formatScore(node.risk_score)} pts
              </span>
            )}
          </div>
        </div>

        {/* SHA-256 & Integrity / Provenance Status */}
        <div style={{ padding: '0.75rem', borderRadius: 10, border: '1px solid var(--color-border)', background: 'var(--color-card-subtle-bg)', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
          <div style={{ fontSize: '0.68rem', fontWeight: 700, textTransform: 'uppercase', color: 'var(--color-text-muted)' }}>
            SHA-256 &amp; Integrity Status
          </div>
          <CopyHashButton value={node.sha256} truncateLen={14} />

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.45rem', marginTop: 2, fontSize: '0.75rem' }}>
            <div>
              <span style={{ color: 'var(--color-text-muted)' }}>Integrity: </span>
              <strong style={{ color: node.integrity_failed ? '#ef4444' : node.integrity_status === 'VERIFIED' ? '#10b981' : 'var(--color-text)' }}>
                {node.integrity_failed ? 'FAILED' : node.integrity_status || 'RECORDED'}
              </strong>
            </div>
            <div>
              <span style={{ color: 'var(--color-text-muted)' }}>Signature: </span>
              <strong style={{ color: node.signed ? '#10b981' : 'var(--color-text-muted)' }}>
                {node.signed ? `Signed (${node.signed_by || 'Verified'})` : 'Unsigned'}
              </strong>
            </div>
          </div>

          {node.missing_provenance && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.73rem', color: '#f59e0b', fontWeight: 600 }}>
              <ShieldAlert size={13} />
              <span>Missing declared source URL or expected SHA-256 baseline.</span>
            </div>
          )}
          {node.source_url && (
            <div className="font-mono" style={{ fontSize: '0.71rem', color: 'var(--color-text-muted)', wordBreak: 'break-all' }}>
              Source: {node.source_url}
            </div>
          )}
        </div>

        {/* Related Security Findings -> Direct Investigation Links */}
        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
            <span style={{ fontSize: '0.7rem', fontWeight: 700, textTransform: 'uppercase', color: 'var(--color-text-muted)', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
              <AlertTriangle size={13} style={{ color: node.findings_count > 0 ? '#ef4444' : '#10b981' }} />
              Security Findings ({node.findings_count ?? 0})
            </span>
            {node.latest_scan_id && (
              <button type="button" className="btn btn-ghost" style={{ fontSize: '0.72rem', padding: '0.18rem 0.45rem' }} onClick={() => onOpenScan(node.latest_scan_id)}>
                Scan Report
              </button>
            )}
          </div>

          {!node.findings || node.findings.length === 0 ? (
            <div style={{ padding: '0.65rem 0.75rem', borderRadius: 8, border: '1px dashed var(--color-border)', fontSize: '0.75rem', color: 'var(--color-text-muted)', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
              <ShieldCheck size={14} style={{ color: '#10b981' }} />
              <span>{node.latest_scan_id ? 'No findings detected in latest scan.' : 'Artifact has not been scanned yet.'}</span>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem', maxHeight: 205, overflowY: 'auto' }}>
              {node.findings.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => onInvestigateFinding(f.id)}
                  style={{
                    textAlign: 'left',
                    padding: '0.55rem 0.7rem',
                    borderRadius: 8,
                    border: '1px solid var(--color-border)',
                    background: 'var(--color-card-subtle-bg)',
                    cursor: 'pointer',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.3rem',
                    color: 'var(--color-text)',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.4rem', flexWrap: 'wrap' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                      <SeverityBadge level={f.severity} compact />
                      {f.rule_id && (
                        <span className="font-mono" style={{ fontSize: '0.69rem', fontWeight: 700, color: 'var(--color-primary)' }}>
                          {f.rule_id}
                        </span>
                      )}
                    </div>
                    <InvestigationStatusBadge status={f.investigation_status} compact />
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.4rem' }}>
                    <span style={{ fontSize: '0.76rem', fontWeight: 600 }}>{f.title}</span>
                    <FileSearch size={13} style={{ color: 'var(--color-primary)', flexShrink: 0 }} />
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Upstream & Downstream Analysis Controls */}
        <div style={{ paddingTop: '0.5rem', borderTop: '1px solid var(--color-border)' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.4rem', flexWrap: 'wrap', marginBottom: 8 }}>
            <div className="asg-filter-pills">
              <button
                type="button"
                className={`asg-pill ${relTab === 'UPSTREAM' ? 'asg-pill--active' : ''}`}
                onClick={() => setRelTab('UPSTREAM')}
                style={{ fontSize: '0.71rem' }}
              >
                <ArrowUpLeft size={11} style={{ marginRight: 3 }} /> Upstream ({upstreamNodes.length})
              </button>
              <button
                type="button"
                className={`asg-pill ${relTab === 'DOWNSTREAM' ? 'asg-pill--active' : ''}`}
                onClick={() => setRelTab('DOWNSTREAM')}
                style={{ fontSize: '0.71rem' }}
              >
                <ArrowDownRight size={11} style={{ marginRight: 3 }} /> Downstream ({downstreamNodes.length})
              </button>
            </div>
            <div style={{ display: 'flex', gap: '0.3rem' }}>
              <button
                type="button"
                className={`btn ${traceMode === 'UPSTREAM' ? 'btn-primary' : 'btn-ghost'}`}
                style={{ fontSize: '0.69rem', padding: '0.2rem 0.5rem' }}
                onClick={() => onTraceUpstream(node.id)}
                disabled={upstreamNodes.length === 0}
              >
                Trace Up
              </button>
              <button
                type="button"
                className={`btn ${traceMode === 'DOWNSTREAM' ? 'btn-primary' : 'btn-ghost'}`}
                style={{ fontSize: '0.69rem', padding: '0.2rem 0.5rem' }}
                onClick={() => onTraceDownstream(node.id)}
                disabled={downstreamNodes.length === 0}
              >
                Trace Down
              </button>
            </div>
          </div>

          {activeList.length === 0 ? (
            <div style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)', padding: '0.35rem 0' }}>
              No {relTab.toLowerCase()} dependencies recorded in current graph.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', maxHeight: 150, overflowY: 'auto' }}>
              {activeList.map((item) => (
                <button
                  key={`${item.edgeId}-${item.node.id}`}
                  type="button"
                  onClick={() => onSelectNode(item.node.id)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '0.5rem',
                    padding: '0.42rem 0.65rem',
                    borderRadius: 7,
                    border: '1px solid var(--color-border)',
                    background: 'var(--color-surface)',
                    cursor: 'pointer',
                    color: 'var(--color-text)',
                    fontSize: '0.75rem',
                  }}
                >
                  <span style={{ fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {item.node.name}
                  </span>
                  <span className="font-mono" style={{ fontSize: '0.67rem', color: 'var(--color-primary)', flexShrink: 0 }}>
                    {item.relation} ({item.depth} hop{item.depth === 1 ? '' : 's'})
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Navigation Quick Actions */}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem', paddingTop: '0.5rem', borderTop: '1px solid var(--color-border)' }}>
          <button type="button" className="btn btn-secondary" style={{ fontSize: '0.75rem', padding: '0.32rem 0.65rem' }} onClick={() => onCenterGraph(node.id)}>
            <GitBranch size={13} /> Focus Subgraph
          </button>
          <button type="button" className="btn btn-secondary" style={{ fontSize: '0.75rem', padding: '0.32rem 0.65rem' }} onClick={() => onOpenArtifact(node.id)}>
            <Eye size={13} /> Artifact Details
          </button>
          <button type="button" className="btn btn-ghost" style={{ fontSize: '0.75rem', padding: '0.32rem 0.65rem' }} onClick={() => onOpenArtifact(node.id, true)}>
            <Fingerprint size={13} /> Integrity
          </button>
          {canScan && (
            <button type="button" className="btn btn-primary" style={{ fontSize: '0.75rem', padding: '0.32rem 0.65rem' }} onClick={() => onRescan(node.id)}>
              <Play size={13} /> Re-Scan
            </button>
          )}
        </div>
      </div>
    </SectionPanel>
  );
}
