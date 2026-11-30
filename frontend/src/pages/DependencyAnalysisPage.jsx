/**
 * AISecGuard — Dependency Analysis Workspace
 * Inspects requirements.txt & pyproject.toml manifests, distinguishing confirmed CVE matches
 * (DEP-007 via bundled DB / OSV.dev) from heuristic typosquatting (DEP-005/006) & unpinned constraints (DEP-003/004).
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  Bug,
  Eye,
  PackageSearch,
  Play,
  RefreshCw,
  Search,
  ShieldAlert,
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
} from '../components/ui/AnalystUI';

function classifyDepFinding(ruleId) {
  if (ruleId === 'DEP-007') return { kind: 'Confirmed CVE Match', color: '#ef4444' };
  if (ruleId === 'DEP-005' || ruleId === 'DEP-006') return { kind: 'Typosquatting Heuristic', color: '#f97316' };
  if (ruleId === 'DEP-003' || ruleId === 'DEP-004') return { kind: 'Version Pinning Risk', color: '#eab308' };
  return { kind: 'Manifest Integrity', color: '#3b82f6' };
}

export default function DependencyAnalysisPage() {
  const navigate = useNavigate();
  const toast = useToast();
  const { user } = useAuth();
  const canScan = user?.role !== 'AUDITOR';

  const [manifests, setManifests] = useState([]);
  const [scansByArtifact, setScansByArtifact] = useState({});
  const [depFindings, setDepFindings] = useState([]);
  const [osvEnabled, setOsvEnabled] = useState(true);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('ALL'); // ALL, CVE, TYPOSQUAT, PINNING
  const [mPage, setMPage] = useState(1);
  const [mPageSize, setMPageSize] = useState(10);
  const [fPage, setFPage] = useState(1);
  const [fPageSize, setFPageSize] = useState(10);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [artRes, scanRes, findRes, sysRes] = await Promise.all([
        artifactsApi.list({ artifact_type: 'DEPENDENCY', limit: 200 }),
        scansApi.list({ scan_type: 'DEPENDENCY', limit: 200 }),
        findingsApi.list({ limit: 250 }),
        systemApi.info().catch(() => null),
      ]);

      setManifests(artRes.data?.artifacts || []);
      const scanMap = {};
      for (const s of scanRes.data?.scans || []) {
        if (!scanMap[s.artifact_id]) scanMap[s.artifact_id] = s;
      }
      setScansByArtifact(scanMap);

      const depScanIds = new Set((scanRes.data?.scans || []).map((s) => s.id));
      setDepFindings(
        (findRes.data?.findings || []).filter(
          (f) => depScanIds.has(f.scan_id) || (f.rule_id || '').startsWith('DEP-')
        )
      );

      if (sysRes?.data?.integrations?.osv !== undefined) {
        setOsvEnabled(Boolean(sysRes.data.integrations.osv.enabled));
      }
    } catch (err) {
      setError(apiErrorMessage(err, 'Failed to load dependency analysis workspace.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleScan = async (id) => {
    try {
      toast.info('Running lexical dependency & CVE audit…');
      const res = await scansApi.create(id);
      navigate(`/scans/${res.data.id}/progress`);
    } catch (err) {
      toast.error(apiErrorMessage(err, 'Failed to trigger scan.'));
    }
  };

  const cveCount = depFindings.filter((f) => f.rule_id === 'DEP-007').length;
  const typoCount = depFindings.filter((f) => ['DEP-005', 'DEP-006'].includes(f.rule_id)).length;
  const unpinnedCount = depFindings.filter((f) => ['DEP-003', 'DEP-004'].includes(f.rule_id)).length;

  const filteredFindings = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return depFindings.filter((f) => {
      if (categoryFilter === 'CVE' && f.rule_id !== 'DEP-007') return false;
      if (categoryFilter === 'TYPOSQUAT' && !['DEP-005', 'DEP-006'].includes(f.rule_id)) return false;
      if (categoryFilter === 'PINNING' && !['DEP-003', 'DEP-004'].includes(f.rule_id)) return false;
      if (!q) return true;
      return (
        f.title?.toLowerCase().includes(q) ||
        f.evidence?.toLowerCase().includes(q) ||
        f.description?.toLowerCase().includes(q) ||
        f.rule_id?.toLowerCase().includes(q)
      );
    });
  }, [depFindings, categoryFilter, searchQuery]);

  useEffect(() => {
    setFPage(1);
  }, [categoryFilter, searchQuery, fPageSize]);

  const paginatedManifests = useMemo(() => {
    const start = (mPage - 1) * mPageSize;
    return manifests.slice(start, start + mPageSize);
  }, [manifests, mPage, mPageSize]);

  const paginatedFindings = useMemo(() => {
    const start = (fPage - 1) * fPageSize;
    return filteredFindings.slice(start, start + fPageSize);
  }, [filteredFindings, fPage, fPageSize]);

  return (
    <PageShell>
      <PageHeader
        icon={PackageSearch}
        title="Dependency Security Analysis"
        subtitle="Static manifest parsing for requirements.txt and pyproject.toml — CVE advisories, version pinning, and typosquatting."
        tone="#10b981"
        actions={
          <>
            <button type="button" className="btn btn-ghost" onClick={loadData} style={{ fontSize: '0.8rem' }}>
              <RefreshCw size={14} className={loading ? 'spin' : undefined} /> Refresh
            </button>
            {canScan && (
              <button type="button" className="btn btn-primary" onClick={() => navigate('/upload')} style={{ fontSize: '0.8rem' }}>
                <UploadCloud size={15} /> Scan Manifest
              </button>
            )}
          </>
        }
      />

      <StaticAnalysisBanner>
        <strong style={{ color: 'var(--color-text)' }}>Never Installs Packages:</strong> Dependency files are parsed lexically without running <code className="font-mono">pip</code>. Confirmed CVEs (<code className="font-mono">DEP-007</code>, {osvEnabled ? 'Local Advisory DB + OSV.dev live' : 'Local Advisory DB'}) are strictly separated from Levenshtein typosquatting heuristics (<code className="font-mono">DEP-005</code>).
      </StaticAnalysisBanner>

      <div className="asg-kpi-grid">
        <KpiCard icon={PackageSearch} label="Dependency Manifests" value={manifests.length} hint="requirements.txt · pyproject.toml" tone="#10b981" />
        <KpiCard icon={Bug} label="Confirmed CVEs (DEP-007)" value={cveCount} hint={osvEnabled ? 'OSV.dev + bundled DB' : 'Bundled CVE DB'} tone="#ef4444" />
        <KpiCard icon={ShieldAlert} label="Typosquatting Warnings" value={typoCount} hint="Heuristic similarity alerts" tone="#f97316" />
        <KpiCard icon={AlertTriangle} label="Unpinned / Broad Alerts" value={unpinnedCount} hint="DEP-003 & DEP-004 pinning rules" tone="#eab308" />
      </div>

      {/* Manifests Table */}
      <SectionPanel title={`Dependency Manifests (${manifests.length})`} subtitle="Uploaded requirements.txt and pyproject.toml manifests" noPadding style={{ marginBottom: '1.25rem' }}>
        {loading ? (
          <LoadingState message="Loading dependency manifests…" rows={4} />
        ) : error ? (
          <ErrorState message={error} onRetry={loadData} />
        ) : manifests.length === 0 ? (
          <EmptyState icon={PackageSearch} title="No dependency manifests uploaded" description="Upload a requirements.txt or pyproject.toml file to audit packages for CVEs and typosquatting." />
        ) : (
          <>
            <PaginationControl
              currentPage={mPage}
              totalItems={manifests.length}
              pageSize={mPageSize}
              onPageChange={setMPage}
              onPageSizeChange={(sz) => {
                setMPageSize(sz);
                setMPage(1);
              }}
              itemLabel="manifests"
              position="top"
            />
            <div style={{ overflowX: 'auto' }}>
              <table className="table">
                <thead>
                  <tr>
                    <th style={{ width: 46 }}>#</th>
                    <th>Manifest File</th>
                    <th>Size</th>
                    <th>SHA-256</th>
                    <th>Latest Risk</th>
                    <th>Status</th>
                    <th style={{ textAlign: 'right' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {paginatedManifests.map((m, idx) => {
                    const latest = scansByArtifact[m.id];
                    return (
                      <tr key={m.id}>
                        <td className="font-mono tabular-nums" style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--color-text-muted)' }}>
                          {(mPage - 1) * mPageSize + idx + 1}
                        </td>
                        <td style={{ fontWeight: 600 }}>{m.original_filename}</td>
                        <td>{formatBytes(m.file_size)}</td>
                        <td><CopyHashButton value={m.sha256} truncateLen={10} /></td>
                        <td>{latest ? <RiskBadge level={latest.risk_level} compact /> : <span style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)' }}>Not scanned</span>}</td>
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
                                <Play size={12} /> Audit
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
              currentPage={mPage}
              totalItems={manifests.length}
              pageSize={mPageSize}
              onPageChange={setMPage}
              itemLabel="manifests"
              position="bottom"
            />
          </>
        )}
      </SectionPanel>

      {/* Findings Breakdown */}
      <div className="asg-toolbar">
        <div className="asg-filter-pills">
          {[
            ['ALL', 'All Dependency Findings'],
            ['CVE', 'Confirmed CVEs (DEP-007)'],
            ['TYPOSQUAT', 'Typosquatting Heuristics'],
            ['PINNING', 'Pinning & Constraints'],
          ].map(([key, label]) => (
            <button key={key} type="button" onClick={() => setCategoryFilter(key)} className={`asg-pill ${categoryFilter === key ? 'asg-pill--active' : ''}`}>
              {label}
            </button>
          ))}
        </div>

        <div style={{ position: 'relative', width: 270, maxWidth: '100%' }}>
          <Search size={14} style={{ position: 'absolute', left: '0.75rem', top: '50%', transform: 'translateY(-50%)', color: 'var(--color-text-muted)' }} />
          <input
            type="text"
            className="input"
            placeholder="Search package, CVE, rule…"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            style={{ paddingLeft: '2.1rem', paddingTop: '0.38rem', paddingBottom: '0.38rem', fontSize: '0.8rem' }}
          />
        </div>
      </div>

      <SectionPanel title={`Risky Packages & Advisory Findings (${filteredFindings.length})`} noPadding>
        {filteredFindings.length === 0 ? (
          <EmptyState icon={PackageSearch} title="No matching dependency findings" description="No dependency findings match the selected category or search filter." />
        ) : (
          <>
            <PaginationControl
              currentPage={fPage}
              totalItems={filteredFindings.length}
              pageSize={fPageSize}
              onPageChange={setFPage}
              onPageSizeChange={setFPageSize}
              itemLabel="findings"
              position="top"
            />
            <div style={{ overflowX: 'auto' }}>
              <table className="table">
                <thead>
                  <tr>
                    <th style={{ width: 46 }}>#</th>
                    <th>Rule</th>
                    <th>Classification</th>
                    <th>Severity</th>
                    <th>Summary</th>
                    <th>Package / Evidence</th>
                    <th>Recommended Remediation</th>
                  </tr>
                </thead>
                <tbody>
                  {paginatedFindings.map((f, idx) => {
                    const cls = classifyDepFinding(f.rule_id);
                    return (
                      <tr key={f.id} style={{ cursor: f.scan_id ? 'pointer' : 'default' }} onClick={() => f.scan_id && navigate(`/scans/${f.scan_id}`)}>
                        <td className="font-mono tabular-nums" style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--color-text-muted)' }}>
                          {(fPage - 1) * fPageSize + idx + 1}
                        </td>
                        <td className="font-mono" style={{ fontWeight: 700, color: 'var(--color-primary)', fontSize: '0.74rem' }}>{f.rule_id}</td>
                        <td><span style={{ fontSize: '0.74rem', fontWeight: 700, color: cls.color }}>{cls.kind}</span></td>
                        <td><SeverityBadge level={f.severity} compact /></td>
                        <td style={{ fontWeight: 600 }}>{f.title}</td>
                        <td className="font-mono" style={{ fontSize: '0.73rem', color: 'var(--color-text-muted)', maxWidth: 280 }}>{f.evidence || f.description}</td>
                        <td style={{ fontSize: '0.76rem', color: 'var(--color-text-muted)', maxWidth: 260 }}>{f.recommendation || 'Pin to patched version.'}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <PaginationControl
              currentPage={fPage}
              totalItems={filteredFindings.length}
              pageSize={fPageSize}
              onPageChange={setFPage}
              itemLabel="findings"
              position="bottom"
            />
          </>
        )}
      </SectionPanel>
    </PageShell>
  );
}
