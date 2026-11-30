/**
 * AISecGuard — Dataset Security Analysis Workspace
 * Visualizes real dataset findings and scanner-extracted statistics (missing rates,
 * outlier Z-scores, duplicate concentration, label skew, formula payloads).
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertTriangle,
  Database,
  Eye,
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

function parseDatasetMetricsFromFindings(findings) {
  const missingCols = [];
  const labelCols = [];
  const outlierCols = [];
  let duplicateInfo = null;

  for (const f of findings) {
    const ev = f.evidence || '';
    const rule = f.rule_id || '';

    if (rule === 'DATA-009' || rule === 'DATA-010') {
      const m = ev.match(/Column '([^']+)':\s*([\d.]+)%/i);
      if (m) missingCols.push({ column: m[1], missingPct: parseFloat(m[2]) });
    }
    if (rule === 'DATA-007') {
      for (const line of ev.split('\n')) {
        const m = line.match(/Column '([^']+)':\s*max z-score=([\d.]+)/i);
        if (m) outlierCols.push({ column: m[1], maxZ: parseFloat(m[2]) });
      }
    }
    if (rule === 'DATA-008') {
      const m = ev.match(/Duplicate rows:\s*(\d+)\s*\/\s*(\d+)\s*\(([\d.]+)%\)/i);
      if (m) duplicateInfo = { count: Number(m[1]), total: Number(m[2]), pct: parseFloat(m[3]) };
    }
    if (rule === 'DATA-011') {
      const colMatch = ev.match(/Column '([^']+)' distribution:\s*(.+)/i);
      if (colMatch) {
        const pairs = colMatch[2].split(',').map((part) => {
          const [cls, pctStr] = part.trim().split('=');
          return { label: `${colMatch[1]}:${cls}`, pct: parseFloat((pctStr || '0').replace('%', '')) };
        });
        labelCols.push(...pairs.filter((p) => !Number.isNaN(p.pct)));
      }
    }
  }
  return { missingCols, outlierCols, duplicateInfo, labelCols };
}

export default function DatasetAnalysisPage() {
  const navigate = useNavigate();
  const toast = useToast();
  const { user } = useAuth();
  const canScan = user?.role !== 'AUDITOR';

  const [datasets, setDatasets] = useState([]);
  const [scansByArtifact, setScansByArtifact] = useState({});
  const [datasetFindings, setDatasetFindings] = useState([]);
  const [formats, setFormats] = useState(['.csv', '.json', '.parquet', '.jsonl']);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [dsPage, setDsPage] = useState(1);
  const [dsPageSize, setDsPageSize] = useState(10);
  const [fPage, setFPage] = useState(1);
  const [fPageSize, setFPageSize] = useState(10);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [artRes, scanRes, findRes, sysRes] = await Promise.all([
        artifactsApi.list({ artifact_type: 'DATASET', limit: 200 }),
        scansApi.list({ scan_type: 'DATASET', limit: 200 }),
        findingsApi.list({ limit: 250 }),
        systemApi.info().catch(() => null),
      ]);

      setDatasets(artRes.data?.artifacts || []);
      const scanMap = {};
      for (const s of scanRes.data?.scans || []) {
        if (!scanMap[s.artifact_id]) scanMap[s.artifact_id] = s;
      }
      setScansByArtifact(scanMap);

      const dsScanIds = new Set((scanRes.data?.scans || []).map((s) => s.id));
      setDatasetFindings(
        (findRes.data?.findings || []).filter(
          (f) => dsScanIds.has(f.scan_id) || (f.rule_id || '').startsWith('DATA-')
        )
      );

      const dsScanner = sysRes?.data?.scanners?.find((s) => s.artifact_type === 'DATASET');
      if (dsScanner?.extensions?.length) setFormats(dsScanner.extensions);
    } catch (err) {
      setError(apiErrorMessage(err, 'Failed to load dataset security workspace.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleScan = async (id) => {
    try {
      toast.info('Running dataset static anomaly scan…');
      const res = await scansApi.create(id);
      navigate(`/scans/${res.data.id}/progress`);
    } catch (err) {
      toast.error(apiErrorMessage(err, 'Failed to trigger scan.'));
    }
  };

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return datasets;
    return datasets.filter((d) => d.original_filename?.toLowerCase().includes(q) || d.sha256?.toLowerCase().includes(q));
  }, [datasets, searchQuery]);

  useEffect(() => {
    setDsPage(1);
  }, [searchQuery, dsPageSize]);

  const paginatedDatasets = useMemo(() => {
    const start = (dsPage - 1) * dsPageSize;
    return filtered.slice(start, start + dsPageSize);
  }, [filtered, dsPage, dsPageSize]);

  const paginatedDatasetFindings = useMemo(() => {
    const start = (fPage - 1) * fPageSize;
    return datasetFindings.slice(start, start + fPageSize);
  }, [datasetFindings, fPage, fPageSize]);

  const parsedMetrics = useMemo(() => parseDatasetMetricsFromFindings(datasetFindings), [datasetFindings]);

  const ruleFrequency = useMemo(() => {
    const counts = {};
    for (const f of datasetFindings) {
      const key = f.rule_id || f.finding_type || 'DATA';
      counts[key] = (counts[key] || 0) + 1;
    }
    return Object.entries(counts).map(([rule, count]) => ({ rule, count }));
  }, [datasetFindings]);

  const poisoningCount = datasetFindings.filter((f) => ['DATA-007', 'DATA-008', 'DATA-011', 'DATA-014', 'DATA-015'].includes(f.rule_id)).length;

  return (
    <PageShell>
      <PageHeader
        icon={Database}
        title="Dataset Security Analysis"
        subtitle="Static tabular & JSON inspection for formula payloads, Z-score outliers, duplicate inflation, and label distribution skew."
        tone="#0ea5e9"
        actions={
          <>
            <button type="button" className="btn btn-ghost" onClick={loadData} style={{ fontSize: '0.8rem' }}>
              <RefreshCw size={14} className={loading ? 'spin' : undefined} /> Refresh
            </button>
            {canScan && (
              <button type="button" className="btn btn-primary" onClick={() => navigate('/upload')} style={{ fontSize: '0.8rem' }}>
                <UploadCloud size={15} /> Scan Dataset
              </button>
            )}
          </>
        }
      />

      <StaticAnalysisBanner>
        <strong style={{ color: 'var(--color-text)' }}>Statistical Anomaly Disclaimer:</strong> Dataset metrics (`DATA-007`..`DATA-015`) identify statistical outliers, missing values, duplicates, and label skew as heuristic indicators for analyst investigation — not proof of intentional data poisoning. Formats: <span className="font-mono">{formats.join(', ')}</span>.
      </StaticAnalysisBanner>

      <div className="asg-kpi-grid">
        <KpiCard icon={Database} label="Datasets" value={datasets.length} hint={`${formats.join(' · ')}`} tone="#0ea5e9" />
        <KpiCard icon={ShieldAlert} label="Poisoning / Formula Flags" value={poisoningCount} hint="Outliers, duplicates, skew, injection" tone="#f97316" />
        <KpiCard icon={AlertTriangle} label="Max Duplicate Rate" value={parsedMetrics.duplicateInfo ? `${parsedMetrics.duplicateInfo.pct}%` : '—'} hint={parsedMetrics.duplicateInfo ? `${parsedMetrics.duplicateInfo.count} duplicate rows` : 'No >30% duplicate flags'} tone="#eab308" />
        <KpiCard icon={AlertTriangle} label="Flagged Outlier Cols" value={parsedMetrics.outlierCols.length} hint="Z-score > 3.0 threshold" tone="#ef4444" />
      </div>

      {/* Charts from Real Scanner Evidence */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 300px), 1fr))', gap: '1.15rem', marginBottom: '1.35rem' }}>
        <SectionPanel title="Dataset Rule Detections" subtitle="Frequency of dataset heuristics triggered across scans">
          {ruleFrequency.length === 0 ? (
            <div style={{ padding: '2rem', textAlign: 'center', fontSize: '0.8rem', color: 'var(--color-text-muted)' }}>
              No dataset findings triggered yet.
            </div>
          ) : (
            <div style={{ width: '100%', height: 210 }}>
              <ResponsiveContainer>
                <BarChart data={ruleFrequency} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border)" vertical={false} />
                  <XAxis dataKey="rule" tick={{ fill: 'var(--color-text-muted)', fontSize: 11 }} axisLine={false} tickLine={false} />
                  <YAxis allowDecimals={false} tick={{ fill: 'var(--color-text-muted)', fontSize: 11 }} axisLine={false} tickLine={false} />
                  <Tooltip />
                  <Bar dataKey="count" name="Findings" fill="#0ea5e9" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </SectionPanel>

        <SectionPanel title="Missing Values & Label Skew Evidence" subtitle="Parsed directly from scanner evidence (DATA-009/010/011)">
          {parsedMetrics.missingCols.length === 0 && parsedMetrics.labelCols.length === 0 && parsedMetrics.outlierCols.length === 0 ? (
            <div style={{ padding: '2rem', textAlign: 'center', fontSize: '0.8rem', color: 'var(--color-text-muted)' }}>
              No missing-value, Z-score outlier, or label-skew anomalies recorded in current dataset findings.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem', fontSize: '0.79rem' }}>
              {parsedMetrics.missingCols.slice(0, 4).map((c) => (
                <div key={c.column}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 3 }}>
                    <span className="font-mono">{c.column} (Missing)</span>
                    <strong>{c.missingPct}%</strong>
                  </div>
                  <div style={{ height: 6, borderRadius: 999, background: 'var(--color-border-subtle)' }}>
                    <div style={{ width: `${Math.min(100, c.missingPct)}%`, height: '100%', borderRadius: 999, background: '#f59e0b' }} />
                  </div>
                </div>
              ))}
              {parsedMetrics.outlierCols.slice(0, 4).map((o, i) => (
                <div key={`${o.column}-${i}`} style={{ display: 'flex', justifyContent: 'space-between', padding: '0.4rem 0.6rem', borderRadius: 7, background: 'var(--color-card-subtle-bg)', border: '1px solid var(--color-border)' }}>
                  <span className="font-mono">{o.column}</span>
                  <strong style={{ color: '#ef4444' }}>max z = {o.maxZ}</strong>
                </div>
              ))}
              {parsedMetrics.labelCols.slice(0, 4).map((l, i) => (
                <div key={`${l.label}-${i}`} style={{ display: 'flex', justifyContent: 'space-between', padding: '0.4rem 0.6rem', borderRadius: 7, background: 'var(--color-card-subtle-bg)', border: '1px solid var(--color-border)' }}>
                  <span className="font-mono">{l.label}</span>
                  <strong>{l.pct}%</strong>
                </div>
              ))}
            </div>
          )}
        </SectionPanel>
      </div>

      {/* Toolbar */}
      <div className="asg-toolbar">
        <div style={{ fontWeight: 700, fontSize: '0.88rem' }}>Dataset Inventory ({filtered.length})</div>
        <div style={{ position: 'relative', width: 280, maxWidth: '100%' }}>
          <Search size={14} style={{ position: 'absolute', left: '0.75rem', top: '50%', transform: 'translateY(-50%)', color: 'var(--color-text-muted)' }} />
          <input
            type="text"
            className="input"
            placeholder="Search dataset filename or SHA-256…"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            style={{ paddingLeft: '2.1rem', paddingTop: '0.38rem', paddingBottom: '0.38rem', fontSize: '0.8rem' }}
          />
        </div>
      </div>

      <SectionPanel noPadding>
        {loading ? (
          <LoadingState message="Loading datasets…" rows={5} />
        ) : error ? (
          <ErrorState message={error} onRetry={loadData} />
        ) : filtered.length === 0 ? (
          <EmptyState icon={Database} title="No datasets uploaded" description="Upload a CSV, JSON, JSONL, or Parquet dataset to run poisoning and anomaly heuristics." />
        ) : (
          <>
            <PaginationControl
              currentPage={dsPage}
              totalItems={filtered.length}
              pageSize={dsPageSize}
              onPageChange={setDsPage}
              onPageSizeChange={setDsPageSize}
              itemLabel="datasets"
              position="top"
            />
            <div style={{ overflowX: 'auto' }}>
              <table className="table">
                <thead>
                  <tr>
                    <th style={{ width: 46 }}>#</th>
                    <th>Dataset File</th>
                    <th>Format</th>
                    <th>Size</th>
                    <th>SHA-256</th>
                    <th>Risk</th>
                    <th>Status</th>
                    <th style={{ textAlign: 'right' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {paginatedDatasets.map((d, idx) => {
                    const latest = scansByArtifact[d.id];
                    return (
                      <tr key={d.id}>
                        <td className="font-mono tabular-nums" style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--color-text-muted)' }}>
                          {(dsPage - 1) * dsPageSize + idx + 1}
                        </td>
                      <td style={{ fontWeight: 600 }}>{d.original_filename}</td>
                      <td className="font-mono" style={{ fontSize: '0.76rem' }}>{d.file_extension}</td>
                      <td>{formatBytes(d.file_size)}</td>
                      <td><CopyHashButton value={d.sha256} truncateLen={10} /></td>
                      <td>{latest ? <RiskBadge level={latest.risk_level} compact /> : <span style={{ fontSize: '0.74rem', color: 'var(--color-text-muted)' }}>Pending</span>}</td>
                      <td><StatusBadge status={d.status} /></td>
                      <td style={{ textAlign: 'right' }}>
                        <div style={{ display: 'inline-flex', gap: '0.35rem' }}>
                          {latest && (
                            <button type="button" className="btn btn-ghost" style={{ padding: '0.28rem 0.55rem', fontSize: '0.74rem' }} onClick={() => navigate(`/scans/${latest.id}`)}>
                              <Eye size={13} /> Report
                            </button>
                          )}
                          {canScan && (
                            <button type="button" className="btn btn-secondary" style={{ padding: '0.28rem 0.55rem', fontSize: '0.74rem' }} onClick={() => handleScan(d.id)}>
                              <Play size={12} /> Scan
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
              currentPage={dsPage}
              totalItems={filtered.length}
              pageSize={dsPageSize}
              onPageChange={setDsPage}
              itemLabel="datasets"
              position="bottom"
            />
          </>
        )}
      </SectionPanel>

      {datasetFindings.length > 0 && (
        <SectionPanel title={`Dataset Findings (${datasetFindings.length})`} style={{ marginTop: '1.25rem' }} noPadding>
          <PaginationControl
            currentPage={fPage}
            totalItems={datasetFindings.length}
            pageSize={fPageSize}
            onPageChange={setFPage}
            onPageSizeChange={(sz) => {
              setFPageSize(sz);
              setFPage(1);
            }}
            itemLabel="findings"
            position="top"
          />
          <div style={{ overflowX: 'auto' }}>
            <table className="table">
              <thead>
                <tr>
                  <th style={{ width: 46 }}>#</th>
                  <th>Rule</th>
                  <th>Severity</th>
                  <th>Title</th>
                  <th>Evidence</th>
                </tr>
              </thead>
              <tbody>
                {paginatedDatasetFindings.map((f, idx) => (
                  <tr key={f.id} style={{ cursor: f.scan_id ? 'pointer' : 'default' }} onClick={() => f.scan_id && navigate(`/scans/${f.scan_id}`)}>
                    <td className="font-mono tabular-nums" style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--color-text-muted)' }}>
                      {(fPage - 1) * fPageSize + idx + 1}
                    </td>
                    <td className="font-mono" style={{ fontWeight: 700, color: 'var(--color-primary)', fontSize: '0.75rem' }}>{f.rule_id}</td>
                    <td><SeverityBadge level={f.severity} compact /></td>
                    <td style={{ fontWeight: 600 }}>{f.title}</td>
                    <td className="font-mono" style={{ fontSize: '0.74rem', color: 'var(--color-text-muted)', maxWidth: 420 }}>{f.evidence || f.description}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <PaginationControl
            currentPage={fPage}
            totalItems={datasetFindings.length}
            pageSize={fPageSize}
            onPageChange={setFPage}
            itemLabel="findings"
            position="bottom"
          />
        </SectionPanel>
      )}
    </PageShell>
  );
}
