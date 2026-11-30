/**
 * AISecGuard — Centralized Vulnerability Analysis Page
 * Investigates findings across all scans with severity/artifact filters, sorting, CVE extraction, and scan links.
 */

import { Fragment, useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  FileSearch,
  RefreshCw,
  Search,
  ShieldCheck,
} from 'lucide-react';
import { apiErrorMessage, findingsApi, scansApi } from '../api/client';
import PaginationControl from '../components/PaginationControl';
import {
  EmptyState,
  ErrorState,
  InvestigationStatusBadge,
  KpiCard,
  LoadingState,
  PageHeader,
  PageShell,
  SectionPanel,
  SeverityBadge,
} from '../components/ui/AnalystUI';

const SEV_RANK = { CRITICAL: 4, HIGH: 3, MEDIUM: 2, LOW: 1, INFORMATIONAL: 0 };

function extractCve(f) {
  const hay = `${f.title || ''} ${f.description || ''} ${f.evidence || ''}`;
  const m = hay.match(/(?:CVE-\d{4}-\d{4,7}|GHSA-[a-z0-9]{4}-[a-z0-9]{4}-[a-z0-9]{4})/i);
  return m ? m[0].toUpperCase() : null;
}

export default function VulnerabilitiesPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const [findings, setFindings] = useState([]);
  const [scanMap, setScanMap] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [severityFilter, setSeverityFilter] = useState('ALL');
  const [artifactFilter, setArtifactFilter] = useState('ALL');
  const [sortBy, setSortBy] = useState('NEWEST'); // NEWEST, SEVERITY, RULE
  const [searchQuery, setSearchQuery] = useState(() => searchParams.get('search') || '');
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [expandedId, setExpandedId] = useState(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [findRes, scanRes] = await Promise.all([
        findingsApi.list({ limit: 300 }),
        scansApi.list({ limit: 200 }),
      ]);
      setFindings(findRes.data?.findings || []);
      const map = {};
      for (const s of scanRes.data?.scans || []) {
        map[s.id] = s;
      }
      setScanMap(map);
    } catch (err) {
      setError(apiErrorMessage(err, 'Failed to load vulnerability intelligence.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const artifactOptions = useMemo(() => {
    const names = new Set();
    for (const f of findings) {
      const name = scanMap[f.scan_id]?.artifact?.original_filename;
      if (name) names.add(name);
    }
    return [...names].sort();
  }, [findings, scanMap]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = findings.filter((f) => {
      const sev = (f.severity || '').toUpperCase();
      if (severityFilter !== 'ALL' && sev !== severityFilter) return false;
      const artName = scanMap[f.scan_id]?.artifact?.original_filename || '';
      if (artifactFilter !== 'ALL' && artName !== artifactFilter) return false;
      if (!q) return true;
      return (
        f.id?.toLowerCase().includes(q) ||
        f.rule_id?.toLowerCase().includes(q) ||
        f.title?.toLowerCase().includes(q) ||
        f.description?.toLowerCase().includes(q) ||
        f.evidence?.toLowerCase().includes(q) ||
        artName.toLowerCase().includes(q)
      );
    });

    if (sortBy === 'SEVERITY') {
      list.sort((a, b) => (SEV_RANK[(b.severity || '').toUpperCase()] ?? -1) - (SEV_RANK[(a.severity || '').toUpperCase()] ?? -1));
    } else if (sortBy === 'RULE') {
      list.sort((a, b) => (a.rule_id || '').localeCompare(b.rule_id || ''));
    }
    return list;
  }, [findings, scanMap, severityFilter, artifactFilter, searchQuery, sortBy]);

  useEffect(() => {
    setCurrentPage(1);
  }, [severityFilter, artifactFilter, searchQuery, sortBy, pageSize]);

  const paginated = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filtered.slice(start, start + pageSize);
  }, [filtered, currentPage, pageSize]);

  const counts = useMemo(() => {
    const acc = { CRITICAL: 0, HIGH: 0, MEDIUM: 0, LOW: 0, INFORMATIONAL: 0 };
    for (const f of findings) {
      const s = (f.severity || 'INFORMATIONAL').toUpperCase();
      acc[s] = (acc[s] || 0) + 1;
    }
    return acc;
  }, [findings]);

  return (
    <PageShell>
      <PageHeader
        icon={AlertTriangle}
        title="Vulnerability Analysis"
        subtitle="Centralized investigation feed across all model, dataset, dependency, provenance, and lineage findings."
        tone="#ef4444"
        actions={
          <button type="button" className="btn btn-ghost" onClick={loadData} style={{ fontSize: '0.8rem' }}>
            <RefreshCw size={14} className={loading ? 'spin' : undefined} /> Refresh
          </button>
        }
      />

      <div className="asg-kpi-grid">
        <KpiCard icon={AlertTriangle} label="Critical" value={counts.CRITICAL} hint="Immediate isolation / fix required" tone="#ef4444" onClick={() => setSeverityFilter('CRITICAL')} />
        <KpiCard icon={AlertTriangle} label="High" value={counts.HIGH} hint="High-impact risk indicators" tone="#f97316" onClick={() => setSeverityFilter('HIGH')} />
        <KpiCard icon={AlertTriangle} label="Medium" value={counts.MEDIUM} hint="Moderate anomalies & unpinned pkgs" tone="#eab308" onClick={() => setSeverityFilter('MEDIUM')} />
        <KpiCard icon={ShieldCheck} label="Low / Info" value={counts.LOW + counts.INFORMATIONAL} hint="Advisory & baseline records" tone="#10b981" onClick={() => setSeverityFilter('LOW')} />
      </div>

      {/* Filters & Sort */}
      <div className="asg-toolbar">
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
          <div className="asg-filter-pills">
            {['ALL', 'CRITICAL', 'HIGH', 'MEDIUM', 'LOW', 'INFORMATIONAL'].map((s) => (
              <button key={s} type="button" onClick={() => setSeverityFilter(s)} className={`asg-pill ${severityFilter === s ? 'asg-pill--active' : ''}`}>
                {s === 'ALL' ? 'All' : s === 'INFORMATIONAL' ? 'Info' : s}
              </button>
            ))}
          </div>

          <select className="input" style={{ width: 'auto', padding: '0.35rem 0.65rem', fontSize: '0.78rem' }} value={artifactFilter} onChange={(e) => setArtifactFilter(e.target.value)} aria-label="Filter by artifact">
            <option value="ALL">All Artifacts</option>
            {artifactOptions.map((name) => <option key={name} value={name}>{name}</option>)}
          </select>

          <select className="input" style={{ width: 'auto', padding: '0.35rem 0.65rem', fontSize: '0.78rem' }} value={sortBy} onChange={(e) => setSortBy(e.target.value)} aria-label="Sort findings">
            <option value="NEWEST">Sort: Newest</option>
            <option value="SEVERITY">Sort: Highest Severity</option>
            <option value="RULE">Sort: Rule ID</option>
          </select>
        </div>

        <div style={{ position: 'relative', width: 290, maxWidth: '100%' }}>
          <Search size={14} style={{ position: 'absolute', left: '0.75rem', top: '50%', transform: 'translateY(-50%)', color: 'var(--color-text-muted)' }} />
          <input
            type="text"
            className="input"
            placeholder="Search rule, CVE, finding ID, evidence…"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            style={{ paddingLeft: '2.1rem', paddingTop: '0.38rem', paddingBottom: '0.38rem', fontSize: '0.8rem' }}
          />
        </div>
      </div>

      <SectionPanel title={`Findings Catalog (${filtered.length})`} noPadding>
        {loading ? (
          <LoadingState message="Loading security findings…" rows={6} />
        ) : error ? (
          <ErrorState message={error} onRetry={loadData} />
        ) : filtered.length === 0 ? (
          <EmptyState icon={ShieldCheck} title="No matching vulnerabilities" description="Adjust severity, artifact, or search filters to view additional findings." tone="#10b981" />
        ) : (
          <>
            <PaginationControl
              currentPage={currentPage}
              totalItems={filtered.length}
              pageSize={pageSize}
              onPageChange={setCurrentPage}
              onPageSizeChange={setPageSize}
              itemLabel="findings"
              position="top"
            />
            <div style={{ overflowX: 'auto' }}>
              <table className="table">
                <thead>
                  <tr>
                    <th style={{ width: 46 }}>#</th>
                    <th>Severity</th>
                    <th>Investigation</th>
                    <th>Rule / CVE</th>
                    <th>Finding Title</th>
                    <th>Artifact</th>
                    <th style={{ textAlign: 'right' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {paginated.map((f, idx) => {
                    const open = expandedId === f.id;
                    const cve = extractCve(f);
                    const scan = scanMap[f.scan_id];
                    const artName = scan?.artifact?.original_filename;
                    const rowNum = (currentPage - 1) * pageSize + idx + 1;
                    return (
                      <Fragment key={f.id}>
                        <tr
                          style={{
                            cursor: 'pointer',
                            background: open ? 'var(--color-table-header-bg)' : undefined,
                          }}
                          onClick={() => setExpandedId(open ? null : f.id)}
                        >
                          <td className="font-mono tabular-nums" style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--color-text-muted)' }}>
                            {rowNum}
                          </td>
                          <td><SeverityBadge level={f.severity} compact /></td>
                          <td><InvestigationStatusBadge status={f.investigation_status} compact /></td>
                          <td>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap' }}>
                              {f.rule_id && <span className="font-mono" style={{ fontSize: '0.73rem', fontWeight: 700, color: 'var(--color-primary)' }}>{f.rule_id}</span>}
                              {cve && <span className="font-mono" style={{ fontSize: '0.68rem', fontWeight: 700, padding: '0.1rem 0.4rem', borderRadius: 4, background: 'rgba(239,68,68,0.12)', color: '#ef4444' }}>{cve}</span>}
                            </div>
                          </td>
                          <td style={{ fontWeight: 600 }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                              {open ? <ChevronDown size={14} style={{ flexShrink: 0 }} /> : <ChevronRight size={14} style={{ flexShrink: 0 }} />}
                              <span>{f.title}</span>
                            </div>
                          </td>
                          <td style={{ fontSize: '0.76rem', color: 'var(--color-text-muted)' }}>{artName || '—'}</td>
                          <td style={{ textAlign: 'right' }} onClick={(e) => e.stopPropagation()}>
                            <button
                              type="button"
                              className="btn btn-secondary"
                              style={{ fontSize: '0.74rem', padding: '0.28rem 0.65rem' }}
                              onClick={() => navigate(`/investigations/${f.id}`)}
                            >
                              <FileSearch size={13} />
                              <span>Investigate</span>
                            </button>
                          </td>
                        </tr>
                        {open && (
                          <tr key={`${f.id}-detail`}>
                            <td colSpan={7} style={{ padding: '0.95rem 1.2rem 1.1rem', background: 'var(--color-card-subtle-bg)' }}>
                              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '1rem', fontSize: '0.73rem', color: 'var(--color-text-muted)', marginBottom: '0.6rem' }}>
                                <span>Finding ID: <code className="font-mono">{f.id}</code></span>
                                {f.finding_type && <span>Category: <strong>{f.finding_type}</strong></span>}
                                {artName && <span>Affected Artifact: <strong>{artName}</strong></span>}
                              </div>
                              <p style={{ fontSize: '0.82rem', color: 'var(--color-text)', lineHeight: 1.5, marginBottom: '0.75rem' }}>
                                {f.description}
                              </p>
                              {f.evidence && (
                                <pre style={{ background: 'var(--color-code-bg)', border: '1px solid var(--color-border)', borderRadius: 8, padding: '0.7rem', fontSize: '0.74rem', overflowX: 'auto', marginBottom: '0.75rem' }}>
                                  {f.evidence}
                                </pre>
                              )}
                              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.75rem' }}>
                                {f.recommendation && (
                                  <div style={{ fontSize: '0.79rem', color: '#10b981', fontWeight: 600, flex: 1 }}>
                                    Remediation: {f.recommendation}
                                  </div>
                                )}
                                <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                                  <button type="button" className="btn btn-primary" style={{ fontSize: '0.74rem', padding: '0.3rem 0.7rem' }} onClick={() => navigate(`/investigations/${f.id}`)}>
                                    <FileSearch size={12} />
                                    <span>Investigate</span>
                                  </button>
                                  {f.scan_id && (
                                    <button type="button" className="btn btn-secondary" style={{ fontSize: '0.74rem', padding: '0.3rem 0.68rem' }} onClick={() => navigate(`/scans/${f.scan_id}`)}>
                                      <span>View Scan Report</span>
                                      <ExternalLink size={12} />
                                    </button>
                                  )}
                                </div>
                              </div>
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <PaginationControl
              currentPage={currentPage}
              totalItems={filtered.length}
              pageSize={pageSize}
              onPageChange={setCurrentPage}
              itemLabel="findings"
              position="bottom"
            />
          </>
        )}
      </SectionPanel>
    </PageShell>
  );
}
