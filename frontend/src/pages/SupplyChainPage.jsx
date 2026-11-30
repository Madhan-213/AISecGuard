/**
 * AISecGuard — Phase 2: Advanced Supply Chain Visual Explorer
 * Supports workspace-wide ("All Relationships") & artifact-focused lineage DAGs,
 * multi-dimensional search/filters (type, risk, security posture), interactive upstream/downstream
 * tracing, Graph Overview stats, full-screen investigation mode, and direct navigation to
 * Artifact Details and Phase 1 Investigation Workspace (/investigations/:findingId).
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  Check,
  Copy,
  Cpu,
  GitBranch,
  KeyRound,
  Link2,
  Maximize2,
  Minimize2,
  Plus,
  RefreshCw,
  RotateCcw,
  RotateCw,
  ScrollText,
  Search,
  ShieldAlert,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { apiErrorMessage, artifactsApi, scansApi, supplyChainApi } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import LineageGraph from '../components/supply/LineageGraph';
import NodeInspectorPanel from '../components/supply/NodeInspectorPanel';
import PaginationControl from '../components/PaginationControl';
import {
  EmptyState,
  KpiCard,
  LoadingState,
  PageHeader,
  PageShell,
  SectionPanel,
  StatusBadge,
  formatDateTime,
} from '../components/ui/AnalystUI';

const RELATIONS = {
  TRAINED_ON: { label: 'was trained on', types: ['DATASET', 'MODEL'] },
  FINE_TUNED_FROM: { label: 'was fine-tuned from', types: ['MODEL', 'MODEL'] },
  DERIVED_FROM: { label: 'was derived from', types: ['DATASET', 'DATASET'] },
  DEPENDS_ON: { label: 'depends on', types: ['DEPENDENCY', 'MODEL'] },
};

function traverseDirected(edges, nodeMap, startId, direction) {
  // direction: 'UPSTREAM' (follow parent_id) or 'DOWNSTREAM' (follow child_id)
  const visitedNodes = new Set([startId]);
  const visitedEdges = new Set();
  const ordered = [];
  const queue = [{ id: startId, depth: 0 }];

  while (queue.length > 0) {
    const { id, depth } = queue.shift();
    for (const e of edges) {
      const match = direction === 'UPSTREAM' ? e.child_id === id : e.parent_id === id;
      if (!match) continue;
      const nextId = direction === 'UPSTREAM' ? e.parent_id : e.child_id;
      visitedEdges.add(e.id);
      if (!visitedNodes.has(nextId)) {
        visitedNodes.add(nextId);
        const nodeObj = nodeMap.get(nextId);
        if (nodeObj) {
          ordered.push({ edgeId: e.id, relation: e.relation, depth: depth + 1, node: nodeObj });
        }
        queue.push({ id: nextId, depth: depth + 1 });
      }
    }
  }
  return { nodeIds: visitedNodes, edgeIds: visitedEdges, items: ordered };
}

export default function SupplyChainPage() {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const toast = useToast();
  const { user, isAdmin } = useAuth();
  const canLink = user?.role !== 'AUDITOR';

  const initialArtifact = params.get('artifact') || '';
  const [viewMode, setViewMode] = useState(initialArtifact ? 'FOCUSED' : 'ALL'); // ALL | FOCUSED
  const [focusId, setFocusId] = useState(initialArtifact);
  const [selectedNodeId, setSelectedNodeId] = useState(initialArtifact);
  const [traceMode, setTraceMode] = useState(null); // null | 'UPSTREAM' | 'DOWNSTREAM'
  const [isFullscreen, setIsFullscreen] = useState(false);

  const [artifacts, setArtifacts] = useState([]);
  const [graph, setGraph] = useState(null);
  const [loadingGraph, setLoadingGraph] = useState(true);
  const [audit, setAudit] = useState(null);
  const [activeKey, setActiveKey] = useState(null);
  const [keyring, setKeyring] = useState([]);
  const [showKeyring, setShowKeyring] = useState(false);
  const [edgesPage, setEdgesPage] = useState(1);
  const [edgesPageSize, setEdgesPageSize] = useState(10);
  const [confirmRotate, setConfirmRotate] = useState(false);
  const [rotating, setRotating] = useState(false);
  const [copiedId, setCopiedId] = useState(null);

  // Filters & Search
  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState('ALL');
  const [riskFilter, setRiskFilter] = useState('ALL');
  const [securityFilter, setSecurityFilter] = useState('ALL');

  // Add relationship form
  const [showAddForm, setShowAddForm] = useState(false);
  const [form, setForm] = useState({ child: initialArtifact, relation: 'TRAINED_ON', parent: '', note: '' });
  const [busy, setBusy] = useState(false);

  const byId = useMemo(() => Object.fromEntries(artifacts.map((a) => [a.id, a])), [artifacts]);

  const loadKeys = useCallback(() => {
    supplyChainApi.publicKey().then((r) => setActiveKey(r.data)).catch(() => {});
    supplyChainApi.keys().then((r) => setKeyring(r.data || [])).catch(() => setKeyring([]));
  }, []);

  const verifyAudit = useCallback(() => {
    supplyChainApi.verifyAudit().then((r) => setAudit(r.data)).catch((e) => setAudit({ error: apiErrorMessage(e) }));
  }, []);

  const fetchGraph = useCallback(async (mode, targetId) => {
    setLoadingGraph(true);
    try {
      if (mode === 'FOCUSED' && targetId) {
        const res = await supplyChainApi.lineage(targetId);
        setGraph(res.data);
      } else {
        const res = await supplyChainApi.globalGraph(false);
        setGraph(res.data);
      }
    } catch {
      setGraph(null);
    } finally {
      setLoadingGraph(false);
    }
  }, []);

  useEffect(() => {
    artifactsApi
      .list({ limit: 200 })
      .then((r) => {
        const list = r.data?.artifacts || [];
        setArtifacts(list);
      })
      .catch(() => {});
    loadKeys();
    verifyAudit();
  }, [loadKeys, verifyAudit]);

  useEffect(() => {
    fetchGraph(viewMode, focusId);
  }, [viewMode, focusId, fetchGraph]);

  // Escape exits fullscreen cleanly
  useEffect(() => {
    if (!isFullscreen) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setIsFullscreen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isFullscreen]);

  const focusArtifact = (id) => {
    setTraceMode(null);
    if (!id) {
      setViewMode('ALL');
      setFocusId('');
      setSelectedNodeId('');
      setParams({});
      return;
    }
    setViewMode('FOCUSED');
    setFocusId(id);
    setSelectedNodeId(id);
    setParams({ artifact: id });
  };

  const showAllRelationships = () => {
    setTraceMode(null);
    setViewMode('ALL');
    setFocusId('');
    setParams({});
  };

  const resetFiltersAndView = () => {
    setSearchQuery('');
    setTypeFilter('ALL');
    setRiskFilter('ALL');
    setSecurityFilter('ALL');
    setTraceMode(null);
    setSelectedNodeId('');
  };

  // Filtered Graph Computation (uses real backend graph data)
  const filteredGraph = useMemo(() => {
    if (!graph?.nodes) return { root_id: null, nodes: [], edges: [] };
    const q = searchQuery.trim().toLowerCase();

    const matchingNodes = graph.nodes.filter((n) => {
      if (q && !n.name?.toLowerCase().includes(q) && !n.sha256?.toLowerCase().includes(q)) return false;
      if (typeFilter !== 'ALL' && n.artifact_type !== typeFilter) return false;
      if (riskFilter !== 'ALL') {
        if (riskFilter === 'UNSCANNED' && n.risk_level) return false;
        if (riskFilter !== 'UNSCANNED' && n.risk_level !== riskFilter) return false;
      }
      if (securityFilter === 'WITH_FINDINGS' && (n.findings_count ?? 0) === 0) return false;
      if (securityFilter === 'UNRESOLVED' && (n.unresolved_findings_count ?? 0) === 0) return false;
      if (securityFilter === 'QUARANTINED' && n.status !== 'QUARANTINED') return false;
      if (securityFilter === 'INTEGRITY_FAILED' && !n.integrity_failed) return false;
      if (securityFilter === 'MISSING_PROVENANCE' && !n.missing_provenance) return false;
      if (securityFilter === 'SIGNED' && !n.signed) return false;
      return true;
    });

    const nodeSet = new Set(matchingNodes.map((n) => n.id));
    const filteredEdges = (graph.edges || []).filter((e) => nodeSet.has(e.parent_id) && nodeSet.has(e.child_id));
    return {
      root_id: nodeSet.has(graph.root_id) ? graph.root_id : matchingNodes[0]?.id || null,
      nodes: matchingNodes,
      edges: filteredEdges,
    };
  }, [graph, searchQuery, typeFilter, riskFilter, securityFilter]);

  const nodeMap = useMemo(() => new Map((graph?.nodes || []).map((n) => [n.id, n])), [graph]);

  const selectedNode = useMemo(() => {
    if (!filteredGraph.nodes.length) return null;
    return filteredGraph.nodes.find((n) => n.id === selectedNodeId) || null;
  }, [filteredGraph.nodes, selectedNodeId]);

  const upstreamInfo = useMemo(() => {
    if (!selectedNode || !graph?.edges) return { nodeIds: new Set(), edgeIds: new Set(), items: [] };
    return traverseDirected(graph.edges, nodeMap, selectedNode.id, 'UPSTREAM');
  }, [selectedNode, graph?.edges, nodeMap]);

  const downstreamInfo = useMemo(() => {
    if (!selectedNode || !graph?.edges) return { nodeIds: new Set(), edgeIds: new Set(), items: [] };
    return traverseDirected(graph.edges, nodeMap, selectedNode.id, 'DOWNSTREAM');
  }, [selectedNode, graph?.edges, nodeMap]);

  const traceHighlights = useMemo(() => {
    if (!traceMode || !selectedNode) return { nodes: null, edges: null, up: null, down: null };
    if (traceMode === 'UPSTREAM') {
      return {
        nodes: upstreamInfo.nodeIds,
        edges: upstreamInfo.edgeIds,
        up: upstreamInfo.nodeIds,
        down: null,
      };
    }
    return {
      nodes: downstreamInfo.nodeIds,
      edges: downstreamInfo.edgeIds,
      up: null,
      down: downstreamInfo.nodeIds,
    };
  }, [traceMode, selectedNode, upstreamInfo, downstreamInfo]);

  // Summary metrics derived directly from active backend graph summary
  const summary = useMemo(() => {
    const s = graph?.summary;
    if (s) return s;
    const nodes = filteredGraph.nodes;
    const edges = filteredGraph.edges;
    return {
      total_artifacts: nodes.length,
      total_relationships: edges.length,
      models: nodes.filter((n) => n.artifact_type === 'MODEL').length,
      datasets: nodes.filter((n) => n.artifact_type === 'DATASET').length,
      dependencies: nodes.filter((n) => n.artifact_type === 'DEPENDENCY').length,
      artifacts_with_findings: nodes.filter((n) => (n.findings_count ?? 0) > 0).length,
      high_critical_artifacts: nodes.filter((n) => ['HIGH', 'CRITICAL'].includes(n.risk_level)).length,
      quarantined_artifacts: nodes.filter((n) => n.status === 'QUARANTINED').length,
      integrity_failed_artifacts: nodes.filter((n) => n.integrity_failed).length,
      missing_provenance_artifacts: nodes.filter((n) => n.missing_provenance).length,
    };
  }, [graph?.summary, filteredGraph]);

  // Link creation helpers
  const child = byId[form.child];
  const relationOptions = Object.entries(RELATIONS).filter(([, r]) => !child || r.types[1] === child.artifact_type);
  const parentType = RELATIONS[form.relation]?.types[0];
  const parentOptions = artifacts.filter((a) => a.artifact_type === parentType && a.id !== form.child);

  const chooseChild = (id) => {
    const type = byId[id]?.artifact_type;
    setForm((f) => {
      const fits = !type || RELATIONS[f.relation].types[1] === type;
      const relation = fits ? f.relation : Object.keys(RELATIONS).find((k) => RELATIONS[k].types[1] === type) || 'TRAINED_ON';
      return { ...f, child: id, relation, parent: fits ? f.parent : '' };
    });
  };

  const addLink = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      await supplyChainApi.link(form.parent, form.child, form.relation, form.note);
      toast.success('Lineage link recorded. Re-scan child artifact to propagate upstream checks.');
      setForm((f) => ({ ...f, parent: '', note: '' }));
      setShowAddForm(false);
      focusArtifact(form.child);
    } catch (err) {
      toast.error(apiErrorMessage(err, 'Failed to add lineage link.'));
    } finally {
      setBusy(false);
    }
  };

  const removeLink = async (edgeId) => {
    try {
      await supplyChainApi.unlink(edgeId);
      fetchGraph(viewMode, focusId);
      toast.success('Lineage edge removed.');
    } catch (err) {
      toast.error(apiErrorMessage(err, 'Unable to delete lineage link (Admin required).'));
    }
  };

  const handleRotateKey = async () => {
    setRotating(true);
    try {
      const res = await supplyChainApi.rotateKey();
      toast.success(`Ed25519 key rotated (${res.data.new_key_id}).`);
      loadKeys();
      setConfirmRotate(false);
    } catch (err) {
      toast.error(apiErrorMessage(err, 'Key rotation failed.'));
    } finally {
      setRotating(false);
    }
  };

  const handleRescan = async (id) => {
    try {
      const res = await scansApi.create(id);
      navigate(`/scans/${res.data.id}/progress`);
    } catch (err) {
      toast.error(apiErrorMessage(err, 'Failed to start scan.'));
    }
  };

  const copyPem = (pem, id) => {
    if (!pem) return;
    navigator.clipboard.writeText(pem);
    setCopiedId(id);
    toast.success('Public key PEM copied.');
    window.setTimeout(() => setCopiedId(null), 1800);
  };

  const hasActiveFilters = Boolean(searchQuery || typeFilter !== 'ALL' || riskFilter !== 'ALL' || securityFilter !== 'ALL');

  const explorerBody = (
    <>
      {/* Search & Multi-Dimensional Filters Toolbar */}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '0.65rem',
          padding: '0.8rem 1rem',
          borderRadius: 12,
          border: '1px solid var(--color-border)',
          background: 'var(--color-surface)',
          marginBottom: '1.1rem',
        }}
      >
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.5rem' }}>
          <div className="asg-filter-pills">
            <button
              type="button"
              className={`asg-pill ${viewMode === 'ALL' ? 'asg-pill--active' : ''}`}
              onClick={showAllRelationships}
            >
              All Relationships
            </button>
            <button
              type="button"
              className={`asg-pill ${viewMode === 'FOCUSED' ? 'asg-pill--active' : ''}`}
              onClick={() => {
                if (focusId) setViewMode('FOCUSED');
                else if (artifacts[0]) focusArtifact(artifacts[0].id);
              }}
            >
              Focused Artifact
            </button>
          </div>

          <select
            className="input"
            style={{ width: 'auto', minWidth: 185, padding: '0.35rem 0.6rem', fontSize: '0.77rem' }}
            value={focusId}
            onChange={(e) => focusArtifact(e.target.value)}
            aria-label="Focus artifact"
          >
            <option value="">All linked artifacts…</option>
            {artifacts.map((a) => (
              <option key={a.id} value={a.id}>{a.original_filename} ({a.artifact_type})</option>
            ))}
          </select>

          <select
            className="input"
            style={{ width: 'auto', padding: '0.35rem 0.6rem', fontSize: '0.77rem' }}
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            aria-label="Filter by artifact type"
          >
            <option value="ALL">Type: All</option>
            <option value="MODEL">Models</option>
            <option value="DATASET">Datasets</option>
            <option value="DEPENDENCY">Dependencies</option>
          </select>

          <select
            className="input"
            style={{ width: 'auto', padding: '0.35rem 0.6rem', fontSize: '0.77rem' }}
            value={riskFilter}
            onChange={(e) => setRiskFilter(e.target.value)}
            aria-label="Filter by risk level"
          >
            <option value="ALL">Risk: All</option>
            <option value="CRITICAL">Critical</option>
            <option value="HIGH">High</option>
            <option value="MEDIUM">Medium</option>
            <option value="LOW">Low</option>
            <option value="UNSCANNED">Unscanned</option>
          </select>

          <select
            className="input"
            style={{ width: 'auto', padding: '0.35rem 0.6rem', fontSize: '0.77rem' }}
            value={securityFilter}
            onChange={(e) => setSecurityFilter(e.target.value)}
            aria-label="Filter by security status"
          >
            <option value="ALL">Security: All</option>
            <option value="WITH_FINDINGS">Has Findings</option>
            <option value="UNRESOLVED">Unresolved Findings</option>
            <option value="QUARANTINED">Quarantined</option>
            <option value="INTEGRITY_FAILED">Integrity Failed</option>
            <option value="MISSING_PROVENANCE">Missing Src / Hash</option>
            <option value="SIGNED">Signed</option>
          </select>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
          <div style={{ position: 'relative', width: 220, maxWidth: '100%' }}>
            <Search size={13} style={{ position: 'absolute', left: '0.68rem', top: '50%', transform: 'translateY(-50%)', color: 'var(--color-text-muted)' }} />
            <input
              type="text"
              className="input"
              placeholder="Search node name or SHA-256…"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              style={{ paddingLeft: '1.95rem', paddingTop: '0.35rem', paddingBottom: '0.35rem', fontSize: '0.77rem' }}
            />
          </div>
          {(hasActiveFilters || selectedNodeId || traceMode) && (
            <button type="button" className="btn btn-ghost" onClick={resetFiltersAndView} style={{ fontSize: '0.75rem', padding: '0.32rem 0.6rem' }}>
              <RotateCcw size={13} /> Reset
            </button>
          )}
        </div>
      </div>

      {/* Interactive Graph + Selected Node Inspector */}
      <div className="dashboard-main-grid">
        <SectionPanel
          icon={GitBranch}
          title={viewMode === 'ALL' ? `Workspace Supply Chain (${filteredGraph.nodes.length} nodes · ${filteredGraph.edges.length} links)` : 'Focused Artifact Lineage'}
          subtitle="Click any node to inspect security findings & upstream/downstream blast radius"
        >
          {loadingGraph ? (
            <LoadingState message="Loading supply-chain topology…" rows={6} />
          ) : filteredGraph.nodes.length === 0 ? (
            <EmptyState
              icon={GitBranch}
              title={hasActiveFilters ? 'No matching graph nodes' : 'No supply-chain relationships recorded yet'}
              description={
                hasActiveFilters
                  ? 'Clear active search or security filters to restore the full graph.'
                  : 'Use "Link Artifacts" above to record TRAINED_ON, FINE_TUNED_FROM, DERIVED_FROM, or DEPENDS_ON provenance edges.'
              }
            />
          ) : (
            <LineageGraph
              graph={filteredGraph}
              selectedNodeId={selectedNode?.id || null}
              highlightedNodeIds={traceHighlights.nodes}
              highlightedEdgeIds={traceHighlights.edges}
              upstreamIds={traceHighlights.up}
              downstreamIds={traceHighlights.down}
              allowSingleNode={viewMode === 'ALL' || hasActiveFilters || filteredGraph.nodes.length === 1}
              isFullscreen={isFullscreen}
              onToggleFullscreen={() => setIsFullscreen((f) => !f)}
              onSelect={(node) => {
                setSelectedNodeId(node.id);
                setTraceMode(null);
              }}
              onClearSelection={() => {
                setSelectedNodeId('');
                setTraceMode(null);
              }}
              onInvestigateFinding={(findingId) => navigate(`/investigations/${findingId}`)}
            />
          )}
        </SectionPanel>

        <NodeInspectorPanel
          node={selectedNode}
          upstreamNodes={upstreamInfo.items}
          downstreamNodes={downstreamInfo.items}
          traceMode={traceMode}
          canScan={canLink}
          onSelectNode={(id) => {
            setSelectedNodeId(id);
            setTraceMode(null);
          }}
          onCenterGraph={focusArtifact}
          onTraceUpstream={() => setTraceMode((m) => (m === 'UPSTREAM' ? null : 'UPSTREAM'))}
          onTraceDownstream={() => setTraceMode((m) => (m === 'DOWNSTREAM' ? null : 'DOWNSTREAM'))}
          onClearTrace={() => setTraceMode(null)}
          onOpenArtifact={(id, toIntegrity) => navigate(toIntegrity ? '/integrity' : `/artifacts/${id}`)}
          onOpenScan={(scanId) => navigate(`/scans/${scanId}`)}
          onInvestigateFinding={(findingId) => navigate(`/investigations/${findingId}`)}
          onRescan={handleRescan}
        />
      </div>
    </>
  );

  return (
    <PageShell>
      <PageHeader
        icon={GitBranch}
        title="Supply Chain Visual Explorer"
        subtitle="Inspect end-to-end lineage across datasets, ML models, and dependencies with integrated findings and integrity telemetry."
        tone="#3b82f6"
        actions={
          <>
            <button type="button" className="btn btn-ghost" onClick={() => fetchGraph(viewMode, focusId)} style={{ fontSize: '0.8rem' }}>
              <RefreshCw size={14} className={loadingGraph ? 'spin' : undefined} /> Refresh
            </button>
            <button type="button" className="btn btn-secondary" onClick={() => setIsFullscreen((f) => !f)} style={{ fontSize: '0.8rem' }}>
              {isFullscreen ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
              <span>{isFullscreen ? 'Exit Full Screen' : 'Full Screen'}</span>
            </button>
            {canLink && (
              <button type="button" className="btn btn-primary" onClick={() => setShowAddForm((p) => !p)} style={{ fontSize: '0.8rem' }}>
                <Plus size={15} /> Link Artifacts
              </button>
            )}
          </>
        }
      />

      {/* Graph Overview Summary Cards */}
      <div className="asg-kpi-grid" style={{ marginBottom: '0.9rem' }}>
        <KpiCard icon={GitBranch} label="Artifacts in Graph" value={summary.total_artifacts} hint={`${summary.total_relationships} directed relationship(s)`} tone="#3b82f6" />
        <KpiCard icon={Cpu} label="Models / Data / Deps" value={`${summary.models} / ${summary.datasets} / ${summary.dependencies}`} hint="Artifact composition in view" tone="#6366f1" />
        <KpiCard icon={AlertTriangle} label="Artifacts w/ Findings" value={summary.artifacts_with_findings} hint={`${summary.quarantined_artifacts} quarantined · ${summary.integrity_failed_artifacts} integrity fail`} tone="#f97316" onClick={() => setSecurityFilter('WITH_FINDINGS')} />
        <KpiCard icon={ShieldAlert} label="High / Critical Risk" value={summary.high_critical_artifacts} hint="Requires triage or containment" tone="#ef4444" onClick={() => setRiskFilter('CRITICAL')} />
        <KpiCard
          icon={ScrollText}
          label="Audit Chain & Key"
          value={audit?.valid ? 'Intact' : audit?.error ? 'Error' : audit ? 'Broken' : 'Checking'}
          hint={`${audit?.checked ?? 0} logs · Key ${activeKey?.key_id?.slice(0, 8) || '—'}`}
          tone={audit?.valid ? '#10b981' : '#ef4444'}
          onClick={() => setShowKeyring((p) => !p)}
        />
      </div>

      {/* Keyring / Key Rotation Panel */}
      {showKeyring && (
        <SectionPanel
          icon={KeyRound}
          title="Ed25519 Keyring & Tamper-Evident Audit"
          subtitle="Active and archived verification keys"
          style={{ marginBottom: '1.25rem' }}
          action={
            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
              {activeKey?.public_key_pem && (
                <button type="button" className="btn btn-ghost" style={{ fontSize: '0.76rem' }} onClick={() => copyPem(activeKey.public_key_pem, 'active')}>
                  {copiedId === 'active' ? <Check size={13} /> : <Copy size={13} />} Copy Active PEM
                </button>
              )}
              {isAdmin && !confirmRotate && (
                <button type="button" className="btn btn-secondary" style={{ fontSize: '0.76rem' }} onClick={() => setConfirmRotate(true)}>
                  <RotateCw size={13} /> Rotate Key
                </button>
              )}
              {isAdmin && confirmRotate && (
                <>
                  <button type="button" className="btn btn-primary" style={{ fontSize: '0.76rem' }} onClick={handleRotateKey} disabled={rotating}>
                    <ShieldCheck size={13} /> {rotating ? 'Rotating…' : 'Confirm Rotation'}
                  </button>
                  <button type="button" className="btn btn-ghost" style={{ fontSize: '0.76rem' }} onClick={() => setConfirmRotate(false)}>Cancel</button>
                </>
              )}
            </div>
          }
          noPadding
        >
          <div style={{ overflowX: 'auto' }}>
            <table className="table">
              <thead>
                <tr><th>Key ID</th><th>Status</th><th>Algorithm</th><th>Created</th><th style={{ textAlign: 'right' }}>Public Key</th></tr>
              </thead>
              <tbody>
                {keyring.map((k) => (
                  <tr key={k.key_id}>
                    <td className="font-mono" style={{ fontWeight: 700 }}>{k.key_id}</td>
                    <td><StatusBadge status={k.status} /></td>
                    <td>{k.algorithm}</td>
                    <td>{formatDateTime(k.created_at)}</td>
                    <td style={{ textAlign: 'right' }}>
                      <button type="button" className="btn btn-ghost" style={{ fontSize: '0.74rem', padding: '0.25rem 0.5rem' }} onClick={() => copyPem(k.public_key_pem, k.key_id)}>
                        {copiedId === k.key_id ? <Check size={12} /> : <Copy size={12} />} Copy PEM
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </SectionPanel>
      )}

      {/* Add Lineage Form */}
      {showAddForm && canLink && (
        <SectionPanel icon={Link2} title="Record Supply Chain Relationship" subtitle="Link parent dataset, model, or dependency manifest to downstream artifact" style={{ marginBottom: '1.25rem' }}>
          <form onSubmit={addLink}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 210px), 1fr))', gap: '0.9rem' }}>
              <div>
                <label className="label" htmlFor="link-child">Target Artifact (Child)</label>
                <select id="link-child" className="input" value={form.child} onChange={(e) => chooseChild(e.target.value)}>
                  <option value="">Choose model or dataset…</option>
                  {artifacts.filter((a) => a.artifact_type !== 'DEPENDENCY').map((a) => (
                    <option key={a.id} value={a.id}>{a.original_filename} ({a.artifact_type})</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="label" htmlFor="link-relation">Relationship</label>
                <select id="link-relation" className="input" value={form.relation} onChange={(e) => setForm((f) => ({ ...f, relation: e.target.value, parent: '' }))}>
                  {relationOptions.map(([k, r]) => <option key={k} value={k}>{r.label}</option>)}
                </select>
              </div>
              <div>
                <label className="label" htmlFor="link-parent">Upstream Source ({parentType})</label>
                <select id="link-parent" className="input" value={form.parent} onChange={(e) => setForm((f) => ({ ...f, parent: e.target.value }))}>
                  <option value="">{parentOptions.length ? 'Select parent artifact…' : `No ${parentType} artifacts`}</option>
                  {parentOptions.map((a) => (
                    <option key={a.id} value={a.id}>{a.original_filename}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="label" htmlFor="link-note">Provenance Note</label>
                <input id="link-note" className="input" placeholder="e.g., Fine-tuned epoch 10" value={form.note} onChange={(e) => setForm((f) => ({ ...f, note: e.target.value }))} />
              </div>
            </div>
            <div style={{ display: 'flex', gap: '0.6rem', marginTop: '1rem' }}>
              <button type="submit" className="btn btn-primary" disabled={busy || !form.child || !form.parent}>
                <Link2 size={14} /> {busy ? 'Recording…' : 'Create Lineage Link'}
              </button>
              <button type="button" className="btn btn-ghost" onClick={() => setShowAddForm(false)}>Cancel</button>
            </div>
          </form>
        </SectionPanel>
      )}

      {/* Fullscreen Overlay Wrapper vs Standard Flow */}
      {isFullscreen ? (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 9990,
            background: 'var(--color-bg)',
            padding: '1.15rem 1.35rem',
            overflowY: 'auto',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.85rem', flexWrap: 'wrap', gap: '0.6rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
              <GitBranch size={18} style={{ color: '#3b82f6' }} />
              <strong style={{ fontSize: '1rem' }}>Supply Chain Explorer · Full-Screen Mode</strong>
            </div>
            <button type="button" className="btn btn-secondary" onClick={() => setIsFullscreen(false)} style={{ fontSize: '0.78rem' }}>
              <Minimize2 size={14} /> Return to Page Layout (Esc)
            </button>
          </div>
          {explorerBody}
        </div>
      ) : (
        explorerBody
      )}

      {/* Recorded Edges Table */}
      {filteredGraph.edges.length > 0 && (
        <SectionPanel title={`Recorded Relationships (${filteredGraph.edges.length})`} noPadding>
          <PaginationControl
            currentPage={edgesPage}
            totalItems={filteredGraph.edges.length}
            pageSize={edgesPageSize}
            onPageChange={setEdgesPage}
            onPageSizeChange={(sz) => {
              setEdgesPageSize(sz);
              setEdgesPage(1);
            }}
            itemLabel="relationships"
            position="top"
          />
          <div style={{ overflowX: 'auto' }}>
            <table className="table">
              <thead>
                <tr>
                  <th style={{ width: 46 }}>#</th>
                  <th>Parent Source</th>
                  <th>Relationship</th>
                  <th>Target Child</th>
                  <th>Note</th>
                  {isAdmin && <th style={{ textAlign: 'right' }}>Action</th>}
                </tr>
              </thead>
              <tbody>
                {filteredGraph.edges
                  .slice((edgesPage - 1) * edgesPageSize, edgesPage * edgesPageSize)
                  .map((e, idx) => {
                    const pNode = nodeMap.get(e.parent_id);
                    const cNode = nodeMap.get(e.child_id);
                    return (
                      <tr key={e.id}>
                        <td className="font-mono tabular-nums" style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--color-text-muted)' }}>
                          {(edgesPage - 1) * edgesPageSize + idx + 1}
                        </td>
                        <td>
                          <button type="button" onClick={() => setSelectedNodeId(e.parent_id)} style={{ background: 'none', border: 'none', padding: 0, color: 'var(--color-primary)', fontWeight: 600, cursor: 'pointer' }}>
                            {pNode?.name || e.parent_id.slice(0, 8)}
                          </button>
                        </td>
                        <td>
                          <span style={{ background: 'var(--color-primary-light)', color: 'var(--color-primary)', padding: '0.2rem 0.55rem', borderRadius: 6, fontSize: '0.75rem', fontWeight: 600 }}>
                            {RELATIONS[e.relation]?.label || e.relation}
                          </span>
                        </td>
                        <td>
                          <button type="button" onClick={() => setSelectedNodeId(e.child_id)} style={{ background: 'none', border: 'none', padding: 0, color: 'var(--color-primary)', fontWeight: 600, cursor: 'pointer' }}>
                            {cNode?.name || e.child_id.slice(0, 8)}
                          </button>
                        </td>
                        <td style={{ fontSize: '0.78rem', color: 'var(--color-text-muted)' }}>{e.note || '—'}</td>
                        {isAdmin && (
                          <td style={{ textAlign: 'right' }}>
                            <button type="button" className="btn btn-ghost" style={{ padding: '0.25rem 0.5rem', color: '#ef4444' }} onClick={() => removeLink(e.id)}>
                              <Trash2 size={13} />
                            </button>
                          </td>
                        )}
                      </tr>
                    );
                  })}
              </tbody>
            </table>
          </div>
          <PaginationControl
            currentPage={edgesPage}
            totalItems={filteredGraph.edges.length}
            pageSize={edgesPageSize}
            onPageChange={setEdgesPage}
            itemLabel="relationships"
            position="bottom"
          />
        </SectionPanel>
      )}
    </PageShell>
  );
}
