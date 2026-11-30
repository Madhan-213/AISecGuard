/**
 * AISecGuard — Security Reports Hub
 * View, generate, and export formal PDF and structured JSON remediation reports from completed scans.
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  CheckCircle2,
  Download,
  Eye,
  FileJson,
  FileText,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { apiErrorMessage, reportsApi, scansApi } from '../api/client';
import { useToast } from '../context/ToastContext';
import PaginationControl from '../components/PaginationControl';
import {
  EmptyState,
  ErrorState,
  KpiCard,
  LoadingState,
  PageHeader,
  PageShell,
  RiskBadge,
  SectionPanel,
  TypeBadge,
  formatDateTime,
  formatScore,
} from '../components/ui/AnalystUI';

export default function ReportsPage() {
  const navigate = useNavigate();
  const toast = useToast();

  const [reports, setReports] = useState([]);
  const [completedScans, setCompletedScans] = useState([]);
  const [selectedScanId, setSelectedScanId] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [riskFilter, setRiskFilter] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [downloadingId, setDownloadingId] = useState(null);
  const [pageSize, setPageSize] = useState(10);

  const fetchReports = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [repRes, scanRes] = await Promise.all([
        reportsApi.list({ limit: 150 }),
        scansApi.list({ limit: 100 }),
      ]);
      const repList = repRes.data?.reports || [];
      setReports(repList);
      const doneScans = (scanRes.data?.scans || []).filter((s) => s.status === 'COMPLETED');
      setCompletedScans(doneScans);
      if (doneScans.length > 0) setSelectedScanId((prev) => prev || doneScans[0].id);
    } catch (err) {
      setError(apiErrorMessage(err, 'Failed loading security reports.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchReports();
  }, [fetchReports]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return reports.filter((r) => {
      if (riskFilter !== 'ALL' && (r.risk_level || '').toUpperCase() !== riskFilter) return false;
      if (!q) return true;
      return (
        r.artifact_name?.toLowerCase().includes(q) ||
        r.artifact_type?.toLowerCase().includes(q) ||
        r.scan_id?.toLowerCase().includes(q)
      );
    });
  }, [reports, riskFilter, searchQuery]);

  useEffect(() => {
    setCurrentPage(1);
  }, [riskFilter, searchQuery, pageSize]);

  const paginated = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filtered.slice(start, start + pageSize);
  }, [filtered, currentPage, pageSize]);

  const stats = useMemo(() => {
    let critical = 0;
    let high = 0;
    let low = 0;
    for (const r of reports) {
      const lvl = (r.risk_level || '').toUpperCase();
      if (lvl === 'CRITICAL') critical++;
      else if (lvl === 'HIGH') high++;
      else if (lvl === 'LOW') low++;
    }
    const nonCritPct = reports.length ? Math.round(((reports.length - critical) / reports.length) * 100) : 100;
    return { total: reports.length, highCrit: critical + high, low, nonCritPct };
  }, [reports]);

  const handleDownload = async (scanId, format) => {
    if (!scanId) return;
    setDownloadingId(`${scanId}-${format}`);
    try {
      const res = await reportsApi.get(scanId, format);
      const blob =
        format === 'pdf'
          ? new Blob([res.data], { type: 'application/pdf' })
          : new Blob([JSON.stringify(res.data, null, 2)], { type: 'application/json' });
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `aisecguard_report_${scanId.slice(0, 8)}.${format}`;
      a.click();
      window.URL.revokeObjectURL(url);
      toast.success(`Downloaded ${format.toUpperCase()} security report.`);
    } catch (err) {
      toast.error(apiErrorMessage(err, `Failed downloading ${format.toUpperCase()} report.`));
    } finally {
      setDownloadingId(null);
    }
  };

  return (
    <PageShell>
      <PageHeader
        icon={FileText}
        title="Security Reports"
        subtitle="Generate and download concise 3-page PDF executive reports and machine-readable JSON audit payloads."
        tone="#0ea5e9"
        actions={
          <button type="button" className="btn btn-ghost" onClick={fetchReports} style={{ fontSize: '0.8rem' }}>
            <RefreshCw size={14} className={loading ? 'spin' : undefined} /> Refresh
          </button>
        }
      />

      <div className="asg-kpi-grid">
        <KpiCard icon={FileText} label="Completed Reports" value={stats.total} hint="PDF & JSON ready" tone="#0ea5e9" />
        <KpiCard icon={ShieldAlert} label="High / Critical" value={stats.highCrit} hint="Remediation required" tone="#ef4444" />
        <KpiCard icon={CheckCircle2} label="Low Risk Baseline" value={stats.low} hint="Passed static checks" tone="#10b981" />
        <KpiCard icon={ShieldCheck} label="Non-Critical Ratio" value={`${stats.nonCritPct}%`} hint="Across completed scans" tone="#3b82f6" />
      </div>

      {/* Quick Report Generator Bar */}
      {completedScans.length > 0 && (
        <SectionPanel title="Generate Report from Completed Scan" subtitle="Export immediate PDF or JSON documentation for any finished scan" style={{ marginBottom: '1.25rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
            <select className="input" style={{ flex: 1, minWidth: 260 }} value={selectedScanId} onChange={(e) => setSelectedScanId(e.target.value)} aria-label="Select completed scan">
              {completedScans.map((s) => (
                <option key={s.id} value={s.id}>
                  {(s.artifact?.original_filename || s.id.slice(0, 8))} · {s.risk_level} ({s.risk_score} pts) · {formatDateTime(s.completed_at)}
                </option>
              ))}
            </select>
            <button type="button" className="btn btn-primary" disabled={!selectedScanId || downloadingId !== null} onClick={() => handleDownload(selectedScanId, 'pdf')}>
              <Download size={14} /> Generate PDF
            </button>
            <button type="button" className="btn btn-secondary" disabled={!selectedScanId || downloadingId !== null} onClick={() => handleDownload(selectedScanId, 'json')}>
              <FileJson size={14} /> Export JSON
            </button>
          </div>
        </SectionPanel>
      )}

      {/* Filter Toolbar */}
      <div className="asg-toolbar">
        <div className="asg-filter-pills">
          {['ALL', 'CRITICAL', 'HIGH', 'MEDIUM', 'LOW'].map((lvl) => (
            <button key={lvl} type="button" onClick={() => setRiskFilter(lvl)} className={`asg-pill ${riskFilter === lvl ? 'asg-pill--active' : ''}`}>
              {lvl === 'ALL' ? 'All Risk Levels' : lvl}
            </button>
          ))}
        </div>
        <div style={{ position: 'relative', width: 280, maxWidth: '100%' }}>
          <Search size={14} style={{ position: 'absolute', left: '0.75rem', top: '50%', transform: 'translateY(-50%)', color: 'var(--color-text-muted)' }} />
          <input
            type="text"
            className="input"
            placeholder="Search report ID or artifact…"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            style={{ paddingLeft: '2.1rem', paddingTop: '0.38rem', paddingBottom: '0.38rem', fontSize: '0.8rem' }}
          />
        </div>
      </div>

      <SectionPanel noPadding>
        {loading ? (
          <LoadingState message="Loading security reports…" rows={5} />
        ) : error ? (
          <ErrorState message={error} onRetry={fetchReports} />
        ) : filtered.length === 0 ? (
          <EmptyState icon={FileText} title="No security reports found" description="Complete a scan to generate downloadable PDF and JSON security reports." />
        ) : (
          <>
            <PaginationControl
              currentPage={currentPage}
              totalItems={filtered.length}
              pageSize={pageSize}
              onPageChange={setCurrentPage}
              onPageSizeChange={setPageSize}
              itemLabel="reports"
              position="top"
            />
            <div style={{ overflowX: 'auto' }}>
              <table className="table">
                <thead>
                  <tr>
                    <th style={{ width: 46 }}>#</th>
                    <th>Report ID</th>
                    <th>Artifact</th>
                    <th>Type</th>
                    <th>Risk Level</th>
                    <th>Score</th>
                    <th>Findings</th>
                    <th>Scan Date</th>
                    <th style={{ textAlign: 'right' }}>Export</th>
                  </tr>
                </thead>
                <tbody>
                  {paginated.map((r, idx) => (
                    <tr key={r.scan_id}>
                      <td className="font-mono tabular-nums" style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--color-text-muted)' }}>
                        {(currentPage - 1) * pageSize + idx + 1}
                      </td>
                      <td className="font-mono" style={{ fontSize: '0.74rem', color: 'var(--color-text-muted)' }}>{r.scan_id.slice(0, 8)}</td>
                      <td style={{ fontWeight: 600 }}>{r.artifact_name}</td>
                      <td><TypeBadge type={r.artifact_type} /></td>
                      <td><RiskBadge level={r.risk_level} compact /></td>
                      <td className="font-mono tabular-nums" style={{ fontWeight: 700 }}>{formatScore(r.risk_score)} pts</td>
                      <td className="tabular-nums">{r.findings_count}</td>
                      <td style={{ fontSize: '0.76rem', color: 'var(--color-text-muted)' }}>{formatDateTime(r.completed_at)}</td>
                      <td style={{ textAlign: 'right' }}>
                        <div style={{ display: 'inline-flex', gap: '0.35rem' }}>
                          <button type="button" className="btn btn-ghost" style={{ padding: '0.28rem 0.55rem', fontSize: '0.74rem' }} onClick={() => navigate(`/scans/${r.scan_id}`)}>
                            <Eye size={13} /> Open
                          </button>
                          <button type="button" className="btn btn-secondary" style={{ padding: '0.28rem 0.55rem', fontSize: '0.74rem' }} disabled={downloadingId === `${r.scan_id}-pdf`} onClick={() => handleDownload(r.scan_id, 'pdf')}>
                            <Download size={12} /> PDF
                          </button>
                          <button type="button" className="btn btn-ghost" style={{ padding: '0.28rem 0.55rem', fontSize: '0.74rem' }} disabled={downloadingId === `${r.scan_id}-json`} onClick={() => handleDownload(r.scan_id, 'json')}>
                            <FileJson size={12} /> JSON
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <PaginationControl
              currentPage={currentPage}
              totalItems={filtered.length}
              pageSize={pageSize}
              onPageChange={setCurrentPage}
              itemLabel="reports"
              position="bottom"
            />
          </>
        )}
      </SectionPanel>
    </PageShell>
  );
}
