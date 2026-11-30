/**
 * AISecGuard — Interactive Supply-Chain Lineage Graph (Phase 2 Visual Explorer)
 * Features multi-component DAG layout, distinct node-type glyphs, security/risk/integrity indicators,
 * directional relationship curves, upstream/downstream path highlighting, fit-to-screen, zoom/pan,
 * fullscreen support, and click navigation.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Maximize2,
  Minimize2,
  RotateCcw,
  Scan,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';

const NODE_W = 248;
const NODE_H = 88;
const COL_GAP = 124;
const ROW_GAP = 30;
const PAD = 38;

const RISK_COLOR = {
  CRITICAL: '#ef4444',
  HIGH: '#f97316',
  MEDIUM: '#eab308',
  LOW: '#10b981',
};

const TYPE_META = {
  DATASET: { label: 'Dataset', color: '#10b981' },
  MODEL: { label: 'Model', color: '#3b82f6' },
  DEPENDENCY: { label: 'Dependency', color: '#8b5cf6' },
  PROCESS: { label: 'Process', color: '#f59e0b' },
  DEPLOYMENT: { label: 'Deployment', color: '#0ea5e9' },
};

const RELATION_LABEL = {
  DERIVED_FROM: 'derived from',
  TRAINED_ON: 'trained on',
  FINE_TUNED_FROM: 'fine-tuned from',
  DEPENDS_ON: 'depends on',
};

function layerNodes(graph) {
  const level = new Map();
  const nodeIds = graph.nodes.map((n) => n.id);
  const startSeeds = [];
  if (graph.root_id && nodeIds.includes(graph.root_id)) {
    startSeeds.push(graph.root_id);
  }
  for (const id of nodeIds) {
    if (!startSeeds.includes(id)) startSeeds.push(id);
  }

  for (const seed of startSeeds) {
    if (level.has(seed)) continue;
    level.set(seed, 0);
    const queue = [seed];
    while (queue.length) {
      const current = queue.shift();
      for (const e of graph.edges) {
        if (e.child_id === current && !level.has(e.parent_id)) {
          level.set(e.parent_id, level.get(current) - 1);
          queue.push(e.parent_id);
        }
        if (e.parent_id === current && !level.has(e.child_id)) {
          level.set(e.child_id, level.get(current) + 1);
          queue.push(e.child_id);
        }
      }
    }
  }
  return level;
}

function truncate(text, max) {
  if (!text) return '';
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

function computeLayout(graph) {
  if (!graph || !graph.nodes || graph.nodes.length === 0) return null;
  const level = layerNodes(graph);
  const values = [...level.values()];
  const minLevel = values.length ? Math.min(...values) : 0;

  const columns = new Map();
  for (const node of graph.nodes) {
    const col = (level.get(node.id) ?? 0) - minLevel;
    if (!columns.has(col)) columns.set(col, []);
    columns.get(col).push(node);
  }

  const maxRows = Math.max(...[...columns.values()].map((c) => c.length), 1);
  const height = Math.max(260, PAD * 2 + maxRows * NODE_H + (maxRows - 1) * ROW_GAP);
  const width = Math.max(460, PAD * 2 + columns.size * NODE_W + (columns.size - 1) * COL_GAP);

  const pos = new Map();
  const sortedCols = [...columns.keys()].sort((a, b) => a - b);
  sortedCols.forEach((colKey, visualColIdx) => {
    const colNodes = columns.get(colKey);
    const colHeight = colNodes.length * NODE_H + (colNodes.length - 1) * ROW_GAP;
    const y0 = (height - colHeight) / 2;
    colNodes.forEach((node, i) => {
      pos.set(node.id, {
        x: PAD + visualColIdx * (NODE_W + COL_GAP),
        y: y0 + i * (NODE_H + ROW_GAP),
      });
    });
  });
  return { pos, width, height };
}

function NodeTypeGlyph({ type, x, y, color }) {
  if (type === 'DATASET') {
    return (
      <g transform={`translate(${x}, ${y})`}>
        <ellipse cx="7" cy="4" rx="6" ry="2.4" fill="none" stroke={color} strokeWidth="1.5" />
        <path d="M1 4v6c0 1.3 2.7 2.4 6 2.4s6-1.1 6-2.4V4" fill="none" stroke={color} strokeWidth="1.5" />
        <path d="M1 7c0 1.3 2.7 2.4 6 2.4s6-1.1 6-2.4" fill="none" stroke={color} strokeWidth="1.2" />
      </g>
    );
  }
  if (type === 'DEPENDENCY') {
    return (
      <g transform={`translate(${x}, ${y})`}>
        <polygon points="7,1 13,4.2 13,10.8 7,14 1,10.8 1,4.2" fill="none" stroke={color} strokeWidth="1.5" />
        <polyline points="1,4.2 7,7.5 13,4.2" fill="none" stroke={color} strokeWidth="1.3" />
        <line x1="7" y1="7.5" x2="7" y2="14" stroke={color} strokeWidth="1.3" />
      </g>
    );
  }
  // MODEL or default neural cube
  return (
    <g transform={`translate(${x}, ${y})`}>
      <rect x="2.5" y="2.5" width="9" height="9" rx="2" fill="none" stroke={color} strokeWidth="1.5" />
      <circle cx="7" cy="7" r="1.8" fill={color} />
      <line x1="0" y1="5" x2="2.5" y2="5" stroke={color} strokeWidth="1.3" />
      <line x1="0" y1="9" x2="2.5" y2="9" stroke={color} strokeWidth="1.3" />
      <line x1="11.5" y1="5" x2="14" y2="5" stroke={color} strokeWidth="1.3" />
      <line x1="11.5" y1="9" x2="14" y2="9" stroke={color} strokeWidth="1.3" />
    </g>
  );
}

export default function LineageGraph({
  graph,
  selectedNodeId,
  onSelect,
  onClearSelection,
  onInvestigateFinding,
  highlightedNodeIds = null,
  highlightedEdgeIds = null,
  upstreamIds = null,
  downstreamIds = null,
  allowSingleNode = false,
  isFullscreen = false,
  onToggleFullscreen = null,
}) {
  const containerRef = useRef(null);
  const layout = useMemo(() => computeLayout(graph), [graph]);

  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const dragOrigin = useRef({ x: 0, y: 0, panX: 0, panY: 0 });

  const fitToScreen = useCallback(() => {
    if (!layout || !containerRef.current) {
      setZoom(1);
      setPan({ x: 0, y: 0 });
      return;
    }
    const rect = containerRef.current.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const scaleX = (rect.width - 36) / layout.width;
    const scaleY = (rect.height - 28) / layout.height;
    const nextZoom = Math.max(0.35, Math.min(1.25, +Math.min(scaleX, scaleY).toFixed(2)));
    setZoom(nextZoom);
    setPan({ x: 0, y: 0 });
  }, [layout]);

  useEffect(() => {
    setPan({ x: 0, y: 0 });
    setZoom(1);
  }, [graph?.root_id, graph?.nodes?.length]);

  if (!layout || (graph.nodes.length <= 1 && !allowSingleNode)) {
    return (
      <div style={{ padding: '2.5rem 1rem', textAlign: 'center', color: 'var(--color-text-muted)', fontSize: '0.84rem' }}>
        No parent or child lineage links recorded for this artifact yet. Add a link or switch to All Relationships to visualize upstream/downstream supply chains.
      </div>
    );
  }

  const { pos, width, height } = layout;

  // Connected relationships around active selection or trace mode
  const hasTrace = Boolean(highlightedNodeIds && highlightedNodeIds.size > 0);
  const connectedNodeIds = new Set();
  const connectedEdgeIds = new Set();
  if (hasTrace) {
    highlightedNodeIds.forEach((id) => connectedNodeIds.add(id));
    highlightedEdgeIds?.forEach((id) => connectedEdgeIds.add(id));
  } else if (selectedNodeId) {
    connectedNodeIds.add(selectedNodeId);
    for (const e of graph.edges) {
      if (e.parent_id === selectedNodeId || e.child_id === selectedNodeId) {
        connectedEdgeIds.add(e.id);
        connectedNodeIds.add(e.parent_id);
        connectedNodeIds.add(e.child_id);
      }
    }
  }
  const hasHighlight = connectedNodeIds.size > 0;

  const onPointerDown = (e) => {
    if (e.target.closest('[data-lineage-node]')) return;
    setDragging(true);
    dragOrigin.current = { x: e.clientX, y: e.clientY, panX: pan.x, panY: pan.y };
  };

  const onPointerMove = (e) => {
    if (!dragging) return;
    setPan({
      x: dragOrigin.current.panX + (e.clientX - dragOrigin.current.x),
      y: dragOrigin.current.panY + (e.clientY - dragOrigin.current.y),
    });
  };

  const stopDrag = () => setDragging(false);

  return (
    <div style={{ position: 'relative' }}>
      {/* Zoom, Fit, Selection & Fullscreen Controls */}
      <div
        style={{
          position: 'absolute',
          top: 10,
          right: 10,
          zIndex: 5,
          display: 'flex',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '0.25rem',
          background: 'var(--color-surface)',
          border: '1px solid var(--color-border)',
          borderRadius: 9,
          padding: '0.28rem',
          boxShadow: 'var(--card-shadow)',
        }}
      >
        <button
          type="button"
          className="btn btn-ghost"
          style={{ padding: '0.25rem 0.45rem' }}
          onClick={() => setZoom((z) => Math.min(2.4, +(z + 0.2).toFixed(2)))}
          title="Zoom in"
        >
          <ZoomIn size={14} />
        </button>
        <button
          type="button"
          className="btn btn-ghost"
          style={{ padding: '0.25rem 0.45rem' }}
          onClick={() => setZoom((z) => Math.max(0.35, +(z - 0.2).toFixed(2)))}
          title="Zoom out"
        >
          <ZoomOut size={14} />
        </button>
        <button
          type="button"
          className="btn btn-ghost"
          style={{ padding: '0.25rem 0.5rem', fontSize: '0.72rem' }}
          onClick={fitToScreen}
          title="Fit graph to screen"
        >
          <Scan size={13} />
          <span>Fit</span>
        </button>
        <button
          type="button"
          className="btn btn-ghost"
          style={{ padding: '0.25rem 0.5rem', fontSize: '0.72rem' }}
          onClick={() => {
            setZoom(1);
            setPan({ x: 0, y: 0 });
          }}
          title="Reset zoom and position"
        >
          <RotateCcw size={13} />
          <span>{Math.round(zoom * 100)}%</span>
        </button>
        {(selectedNodeId || hasTrace) && onClearSelection && (
          <button
            type="button"
            className="btn btn-ghost"
            style={{ padding: '0.25rem 0.5rem', fontSize: '0.72rem', color: '#3b82f6' }}
            onClick={onClearSelection}
            title="Clear node selection"
          >
            <X size={13} />
            <span>Clear</span>
          </button>
        )}
        {onToggleFullscreen && (
          <button
            type="button"
            className="btn btn-ghost"
            style={{ padding: '0.25rem 0.5rem', fontSize: '0.72rem' }}
            onClick={onToggleFullscreen}
            title={isFullscreen ? 'Exit full screen' : 'Full screen explorer'}
          >
            {isFullscreen ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
          </button>
        )}
      </div>

      {/* Interactive Pan/Zoom Surface */}
      <div
        ref={containerRef}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={stopDrag}
        onPointerLeave={stopDrag}
        style={{
          overflow: 'hidden',
          borderRadius: 12,
          border: '1px solid var(--color-border)',
          background: 'var(--color-card-subtle-bg)',
          cursor: dragging ? 'grabbing' : 'grab',
          height: isFullscreen ? 'calc(100vh - 280px)' : Math.max(360, Math.min(540, height + 36)),
          minHeight: 340,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          userSelect: 'none',
        }}
      >
        <div
          style={{
            transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
            transformOrigin: 'center center',
            transition: dragging ? 'none' : 'transform 0.14s ease-out',
            display: 'flex',
            justifyContent: 'center',
          }}
        >
          <svg
            viewBox={`0 0 ${width} ${height}`}
            width={width}
            height={height}
            role="img"
            aria-label="Supply-chain lineage graph"
            style={{ display: 'block', maxWidth: 'none' }}
          >
            <defs>
              <marker id="asg-lineage-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                <path d="M0 0L10 5L0 10z" fill="#64748b" />
              </marker>
              <marker id="asg-lineage-arrow-active" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                <path d="M0 0L10 5L0 10z" fill="#3b82f6" />
              </marker>
            </defs>

            {graph.edges.map((e) => {
              const a = pos.get(e.parent_id);
              const b = pos.get(e.child_id);
              if (!a || !b) return null;
              const x1 = a.x + NODE_W;
              const y1 = a.y + NODE_H / 2;
              const x2 = b.x - 4;
              const y2 = b.y + NODE_H / 2;
              const mid = (x1 + x2) / 2;
              const isEdgeActive = connectedEdgeIds.has(e.id);
              const dimmed = hasHighlight && !isEdgeActive;
              return (
                <g key={e.id} style={{ opacity: dimmed ? 0.25 : 1, transition: 'opacity 0.15s ease' }}>
                  <path
                    d={`M${x1} ${y1} C${mid} ${y1}, ${mid} ${y2}, ${x2} ${y2}`}
                    fill="none"
                    stroke={isEdgeActive ? '#3b82f6' : '#64748b'}
                    strokeWidth={isEdgeActive ? '2.5' : '1.6'}
                    markerEnd={isEdgeActive ? 'url(#asg-lineage-arrow-active)' : 'url(#asg-lineage-arrow)'}
                  />
                  <rect
                    x={mid - 48}
                    y={(y1 + y2) / 2 - 17}
                    width="96"
                    height="17"
                    rx="5"
                    fill="var(--color-surface)"
                    stroke={isEdgeActive ? '#3b82f6' : 'var(--color-border)'}
                    strokeWidth={isEdgeActive ? '1.1' : '0.8'}
                  />
                  <text
                    x={mid}
                    y={(y1 + y2) / 2 - 5}
                    textAnchor="middle"
                    fontSize="10"
                    fontWeight="700"
                    fill={isEdgeActive ? '#3b82f6' : 'var(--color-text-muted)'}
                  >
                    {RELATION_LABEL[e.relation] || e.relation}
                  </text>
                </g>
              );
            })}

            {graph.nodes.map((node) => {
              const p = pos.get(node.id);
              if (!p) return null;
              const isRoot = node.id === graph.root_id;
              const isSelected = node.id === selectedNodeId;
              const isUpstream = upstreamIds?.has(node.id);
              const isDownstream = downstreamIds?.has(node.id);
              const isConnected = connectedNodeIds.has(node.id);
              const dimmed = hasHighlight && !isConnected;

              const typeInfo = TYPE_META[node.artifact_type] || { label: node.artifact_type, color: '#64748b' };
              const riskColor =
                node.status === 'QUARANTINED' || node.integrity_failed
                  ? '#ef4444'
                  : RISK_COLOR[node.risk_level] || '#64748b';

              const strokeColor = isSelected
                ? '#3b82f6'
                : isUpstream
                  ? '#f59e0b'
                  : isDownstream
                    ? '#10b981'
                    : isRoot
                      ? 'var(--color-primary)'
                      : 'var(--color-border)';

              const unresolved = node.unresolved_findings_count ?? node.findings_count ?? 0;
              const topFinding = node.findings?.[0];

              return (
                <g
                  key={node.id}
                  data-lineage-node="true"
                  transform={`translate(${p.x} ${p.y})`}
                  onClick={() => onSelect?.(node)}
                  style={{
                    cursor: onSelect ? 'pointer' : 'default',
                    opacity: dimmed ? 0.3 : 1,
                    transition: 'opacity 0.15s ease',
                  }}
                >
                  <title>{`${node.name}\nType: ${node.artifact_type}\nStatus: ${node.status}\nRisk: ${node.risk_level || 'UNSCANNED'}${node.risk_score != null ? ` (${node.risk_score} pts)` : ''}\nFindings: ${node.findings_count ?? 0} (${unresolved} unresolved)\nIntegrity: ${node.integrity_status || (node.signed ? 'SIGNED' : 'RECORDED')}`}</title>

                  {/* Node Card Base */}
                  <rect
                    width={NODE_W}
                    height={NODE_H}
                    rx="11"
                    fill="var(--color-surface)"
                    stroke={strokeColor}
                    strokeWidth={isSelected || isUpstream || isDownstream ? 2.4 : isRoot ? 1.8 : 1.1}
                  />
                  {/* Left Severity / Quarantine Strip */}
                  <rect x="0" y="0" width="6" height={NODE_H} rx="3" fill={riskColor} />

                  {/* Type Icon */}
                  <NodeTypeGlyph type={node.artifact_type} x={15} y={14} color={typeInfo.color} />

                  {/* Artifact Title */}
                  <text x="35" y="25" fontSize="12.5" fontWeight="700" fill="var(--color-text)">
                    {truncate(node.name, 22)}
                  </text>

                  {/* Type & Risk Line */}
                  <text x="15" y="45" fontSize="10.2" fontWeight="600" fill="var(--color-text-muted)">
                    {typeInfo.label} · {node.status === 'QUARANTINED' ? 'QUARANTINED' : node.risk_level || 'UNSCANNED'}
                    {node.risk_score != null ? ` (${node.risk_score} pts)` : ''}
                  </text>

                  {/* Security & Integrity Indicator Chips Row */}
                  <g transform="translate(15, 57)">
                    {unresolved > 0 && (
                      <g
                        onClick={(ev) => {
                          if (topFinding && onInvestigateFinding) {
                            ev.stopPropagation();
                            onInvestigateFinding(topFinding.id);
                          }
                        }}
                        style={{ cursor: topFinding && onInvestigateFinding ? 'pointer' : 'default' }}
                      >
                        <rect x="0" y="0" width="76" height="19" rx="5" fill="rgba(239,68,68,0.14)" stroke="rgba(239,68,68,0.35)" strokeWidth="0.8" />
                        <text x="38" y="13" textAnchor="middle" fontSize="9.5" fontWeight="700" fill="#ef4444">
                          {unresolved} Finding{unresolved === 1 ? '' : 's'}
                        </text>
                      </g>
                    )}
                    {node.integrity_failed && (
                      <g transform={`translate(${unresolved > 0 ? 82 : 0}, 0)`}>
                        <rect x="0" y="0" width="68" height="19" rx="5" fill="rgba(249,115,22,0.14)" stroke="rgba(249,115,22,0.38)" strokeWidth="0.8" />
                        <text x="34" y="13" textAnchor="middle" fontSize="9.5" fontWeight="700" fill="#f97316">
                          Integrity !
                        </text>
                      </g>
                    )}
                    {!node.integrity_failed && node.signed && (
                      <g transform={`translate(${unresolved > 0 ? 82 : 0}, 0)`}>
                        <rect x="0" y="0" width="52" height="19" rx="5" fill="rgba(16,185,129,0.14)" stroke="rgba(16,185,129,0.35)" strokeWidth="0.8" />
                        <text x="26" y="13" textAnchor="middle" fontSize="9.5" fontWeight="700" fill="#10b981">
                          Signed
                        </text>
                      </g>
                    )}
                    {!node.integrity_failed && !node.signed && node.missing_provenance && (
                      <g transform={`translate(${unresolved > 0 ? 82 : 0}, 0)`}>
                        <rect x="0" y="0" width="74" height="19" rx="5" fill="rgba(100,116,139,0.14)" stroke="rgba(100,116,139,0.35)" strokeWidth="0.8" />
                        <text x="37" y="13" textAnchor="middle" fontSize="9.5" fontWeight="700" fill="var(--color-text-muted)">
                          No Src/Hash
                        </text>
                      </g>
                    )}
                  </g>
                </g>
              );
            })}
          </svg>
        </div>
      </div>

      {/* Security & Relationship Legend */}
      <div
        style={{
          marginTop: '0.75rem',
          padding: '0.6rem 0.85rem',
          borderRadius: 10,
          border: '1px solid var(--color-border)',
          background: 'var(--color-surface)',
          display: 'flex',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '0.75rem 1.15rem',
          fontSize: '0.72rem',
          color: 'var(--color-text-muted)',
        }}
      >
        <span style={{ fontWeight: 700, color: 'var(--color-text)' }}>Legend:</span>
        {[
          { label: 'Critical / Quarantined', color: '#ef4444' },
          { label: 'High Risk / Integrity Fail', color: '#f97316' },
          { label: 'Medium Risk', color: '#eab308' },
          { label: 'Low Risk / Signed', color: '#10b981' },
        ].map((item) => (
          <span key={item.label} style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
            <span style={{ width: 8, height: 8, borderRadius: 2, background: item.color }} />
            {item.label}
          </span>
        ))}
        <span style={{ marginLeft: 'auto', fontSize: '0.7rem' }}>
          Arrow direction: <strong>Upstream Source → Downstream Artifact</strong>
        </span>
      </div>
    </div>
  );
}
