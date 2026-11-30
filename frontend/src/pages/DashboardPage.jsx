/**
 * AISecGuard — Security Operations Overview (Dashboard)
 * Real-time telemetry from /api/v1/stats, /api/v1/artifacts, and /api/v1/findings.
 */

import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  BadgeCheck,
  Boxes,
  Download,
  Eye,
  FileText,
  GitBranch,
  History,
  LayoutDashboard,
  Lock,
  RefreshCw,
  ScanSearch,
  ShieldAlert,
  UploadCloud,
} from 'lucide-react';
import {
  apiErrorMessage,
  artifactsApi,
  exportsApi,
  findingsApi,
  statsApi,
} from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import {
  ErrorState,
  KpiCard,
  LoadingState,
  PageHeader,
  PageShell,
  RiskBadge,
  SectionPanel,
  SeverityBadge,
  StatusBadge,
  TypeBadge,
  formatBytes,
  formatDateTime,
  formatScore,
  formatTime,
} from '../components/ui/AnalystUI';

const RISK_COLORS = {
  CRITICAL: '#ef4444',
  HIGH: '#f97316',
  MEDIUM: '#eab308',
  LOW: '#10b981',
  UNKNOWN: '#64748b',
};

const SEVERITIES = ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW', 'INFORMATIONAL'];
const SEV_COLORS = {
  CRITICAL: '#ef4444',
  HIGH: '#f97316',
  MEDIUM: '#eab308',
  LOW: '#10b981',
  INFORMATIONAL: '#3b82f6',
};

function shortDate(iso) {
  if (!iso) return '';
  const d = new Date(`${iso}T00:00:00`);
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export default function DashboardPage() {
  const navigate = useNavigate();
  const toast = useToast();
  const { user } = useAuth();
  const canScan = user?.role !== 'AUDITOR';

  const [stats, setStats] = useState(null);
  const [recentArtifacts, setRecentArtifacts] = useState([]);
  const [recentFindings, setRecentFindings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [exporting, setExporting] = useState(null);
  const [refreshedAt, setRefreshedAt] = useState(null);

  const fetchAll = useCallback(async (showToast = false) => {
    try {
      const [statsRes, artRes, findRes] = await Promise.allSettled([
        statsApi.get(),
        artifactsApi.list({ limit: 5 }),
        findingsApi.list({ limit: 6 }),
      ]);

      if (statsRes.status === 'fulfilled') {
        setStats(statsRes.value.data);
        setError('');
      } else {
        setError(apiErrorMessage(statsRes.reason, 'Failed to load dashboard telemetry.'));
      }

      if (artRes.status === 'fulfilled') {
        setRecentArtifacts(artRes.value.data?.artifacts || []);
      }
      if (findRes.status === 'fulfilled') {
        setRecentFindings(findRes.value.data?.findings || []);
      }
      setRefreshedAt(new Date());
      if (showToast) toast.success('Dashboard metrics refreshed.');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    fetchAll(false);
    const timer = window.setInterval(() => fetchAll(false), 30000);
    return () => window.clearInterval(timer);
  }, [fetchAll]);

  const handleExport = async (format) => {
    setExporting(format);
    try {
      await exportsApi.downloadFindings(format);
      toast.success(`Exported findings (${format.toUpperCase()}).`);
    } catch (e) {
      toast.error(apiErrorMessage(e, 'Export failed.'));
    } finally {
      setExporting(null);
    }
  };

  const tooltipStyle = {
    background: 'var(--color-surface)',
    border: '1px solid var(--color-border)',
    borderRadius: 8,
    fontSize: 12,
    color: 'var(--color-text)',
    boxShadow: '0 8px 24px rgba(0,0,0,0.18)',
  };

  const headerActions = (
    <>
      <button type="button" className="btn btn-ghost" onClick={() => fetchAll(true)} disabled={loading} style={{ fontSize: '0.8rem' }}>
        <RefreshCw size={14} className={loading ? 'spin' : undefined} />
        <span>Refresh</span>
      </button>
      <button type="button" className="btn btn-secondary" onClick={() => handleExport('csv')} disabled={!stats || exporting !== null} style={{ fontSize: '0.8rem' }}>
        <Download size={14} />
        <span>{exporting === 'csv' ? 'Exporting…' : 'Export CSV'}</span>
      </button>
      <button type="button" className="btn btn-secondary" onClick={() => handleExport('json')} disabled={!stats || exporting !== null} style={{ fontSize: '0.8rem' }}>
        <Download size={14} />
        <span>{exporting === 'json' ? 'Exporting…' : 'JSON'}</span>
      </button>
      {canScan && (
        <button type="button" className="btn btn-primary" onClick={() => navigate('/upload')} style={{ fontSize: '0.8rem' }}>
          <UploadCloud size={15} />
          <span>Upload Artifact</span>
        </button>
      )}
    </>
  );

  if (loading && !stats) {
    return (
      <PageShell>
        <PageHeader icon={LayoutDashboard} title="Security Operations Overview" subtitle="Live AI/ML artifact integrity, static scan results, and threat intelligence." actions={headerActions} />
        <div className="asg-panel"><LoadingState message="Synchronizing workspace telemetry…" rows={6} /></div>
      </PageShell>
    );
  }

  if (error && !stats) {
    return (
      <PageShell>
        <PageHeader icon={LayoutDashboard} title="Security Operations Overview" subtitle="Live AI/ML artifact integrity, static scan results, and threat intelligence." actions={headerActions} />
        <div className="asg-panel"><ErrorState message={error} onRetry={() => fetchAll(true)} /></div>
      </PageShell>
    );
  }

  const timeline = (stats?.scans_over_time || []).map((d) => ({ ...d, label: shortDate(d.date) }));
  const severityData = SEVERITIES.map((sev) => ({
    name: sev === 'INFORMATIONAL' ? 'INFO' : sev,
    raw: sev,
    count: stats?.severity_distribution?.[sev] || 0,
    color: SEV_COLORS[sev],
  }));

  const riskDist = stats?.risk_distribution || {};
  const riskSlices = ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW', 'UNKNOWN']
    .map((key) => ({ name: key, value: riskDist[key] || 0, color: RISK_COLORS[key] }))
    .filter((s) => s.value > 0);

  const byType = stats?.artifacts_by_type || {};
  const totalArtifacts = stats?.total_artifacts || 0;
  const typeRows = [
    { key: 'MODEL', label: 'AI Models', count: byType.MODEL || 0, color: '#6366f1', path: '/models' },
    { key: 'DATASET', label: 'Training Datasets', count: byType.DATASET || 0, color: '#0ea5e9', path: '/datasets' },
    { key: 'DEPENDENCY', label: 'Dependency Manifests', count: byType.DEPENDENCY || 0, color: '#10b981', path: '/dependencies' },
  ];

  const quarantinedList = recentArtifacts.filter((a) => a.status === 'QUARANTINED');
  const attentionAlerts = recentFindings.filter((f) => ['CRITICAL', 'HIGH'].includes((f.severity || '').toUpperCase()));

  return (
    <PageShell>
      <PageHeader
        icon={LayoutDashboard}
        title="Security Operations Overview"
        subtitle={
          refreshedAt
            ? `Real-time artifact risk posture and supply chain activity · Synced at ${formatTime(refreshedAt, { includeSeconds: true })}`
            : 'Real-time artifact risk posture and supply chain activity'
        }
        actions={headerActions}
      />

      {/* ── Security Overview KPIs (6 Metrics) ──────────────────── */}
      <div className="asg-kpi-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(185px, 1fr))' }}>
        <KpiCard
          icon={Boxes}
          label="Total Artifacts"
          value={totalArtifacts}
          hint={`${byType.MODEL || 0} models · ${byType.DATASET || 0} datasets · ${byType.DEPENDENCY || 0} deps`}
          tone="#3b82f6"
          onClick={() => navigate('/artifacts')}
        />
        <KpiCard
          icon={ScanSearch}
          label="Total Scans"
          value={stats?.total_scans ?? 0}
          hint={`Avg score ${stats?.avg_risk_score ?? 0} pts`}
          tone="#6366f1"
          onClick={() => navigate('/scans')}
        />
        <KpiCard
          icon={ShieldAlert}
          label="Critical Findings"
          value={stats?.critical_findings ?? 0}
          hint={`${stats?.total_findings ?? 0} total findings logged`}
          tone="#ef4444"
          onClick={() => navigate('/vulnerabilities')}
        />
        <KpiCard
          icon={AlertTriangle}
          label="High-Risk Scans"
          value={stats?.high_risk_scans ?? 0}
          hint="HIGH or CRITICAL latest risk"
          tone="#f97316"
          onClick={() => navigate('/scans')}
        />
        <KpiCard
          icon={Lock}
          label="Quarantined"
          value={stats?.quarantined_artifacts ?? 0}
          hint="Isolated from pipeline use"
          tone="#dc2626"
          onClick={() => navigate('/quarantine')}
        />
        <KpiCard
          icon={BadgeCheck}
          label="Signed Artifacts"
          value={stats?.signed_artifacts ?? 0}
          hint={`${stats?.lineage_links ?? 0} lineage link(s)`}
          tone="#10b981"
          onClick={() => navigate('/integrity')}
        />
      </div>

      {/* ── Quick Actions Strip ─────────────────────────────────── */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
          gap: '0.75rem',
          marginBottom: '1.35rem',
        }}
      >
        {[
          canScan && { label: 'Upload Artifact', desc: 'Ingest model, dataset, or manifest', icon: UploadCloud, path: '/upload', tone: '#2563eb' },
          canScan && { label: 'Start New Scan', desc: 'Zero-execution static check', icon: ScanSearch, path: '/upload', tone: '#4f46e5' },
          { label: 'Investigate Findings', desc: `${stats?.total_findings ?? 0} recorded issues`, icon: AlertTriangle, path: '/vulnerabilities', tone: '#ea580c' },
          { label: 'Open Security Reports', desc: 'PDF & JSON remediation audits', icon: FileText, path: '/reports', tone: '#059669' },
        ]
          .filter(Boolean)
          .map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.label}
                type="button"
                onClick={() => navigate(item.path)}
                className="asg-kpi"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '0.75rem',
                  padding: '0.8rem 1rem',
                  cursor: 'pointer',
                  textAlign: 'left',
                }}
              >
                <span style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', minWidth: 0 }}>
                  <span style={{ width: 32, height: 32, borderRadius: 8, background: `${item.tone}15`, color: item.tone, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                    <Icon size={16} />
                  </span>
                  <span style={{ minWidth: 0 }}>
                    <span style={{ display: 'block', fontSize: '0.82rem', fontWeight: 700, color: 'var(--color-text)' }}>{item.label}</span>
                    <span style={{ display: 'block', fontSize: '0.72rem', color: 'var(--color-text-muted)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{item.desc}</span>
                  </span>
                </span>
                <ArrowRight size={14} style={{ color: 'var(--color-text-muted)', flexShrink: 0 }} />
              </button>
            );
          })}
      </div>

      {/* ── Analytics Grid Row 1: Activity Timeline + Risk Mix ──── */}
      <div className="dashboard-main-grid">
        <SectionPanel
          icon={Activity}
          title="Scan Activity (Last 14 Days)"
          subtitle="Daily completed scans vs. high-risk / critical detections"
        >
          {timeline.some((d) => d.scans > 0) ? (
            <div style={{ width: '100%', height: 240 }}>
              <ResponsiveContainer>
                <AreaChart data={timeline} margin={{ top: 8, right: 12, left: -18, bottom: 0 }}>
                  <defs>
                    <linearGradient id="asgScanFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#3b82f6" stopOpacity={0.28} />
                      <stop offset="95%" stopColor="#3b82f6" stopOpacity={0} />
                    </linearGradient>
                    <linearGradient id="asgHighFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#ef4444" stopOpacity={0.26} />
                      <stop offset="95%" stopColor="#ef4444" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border)" vertical={false} />
                  <XAxis dataKey="label" tick={{ fill: 'var(--color-text-muted)', fontSize: 11 }} axisLine={false} tickLine={false} />
                  <YAxis allowDecimals={false} tick={{ fill: 'var(--color-text-muted)', fontSize: 11 }} axisLine={false} tickLine={false} />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Area type="monotone" dataKey="scans" name="Total Scans" stroke="#3b82f6" strokeWidth={2} fill="url(#asgScanFill)" />
                  <Area type="monotone" dataKey="high_risk" name="High / Critical" stroke="#ef4444" strokeWidth={2} fill="url(#asgHighFill)" />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div style={{ padding: '3.25rem 1rem', textAlign: 'center', fontSize: '0.82rem', color: 'var(--color-text-muted)' }}>
              No scan activity recorded over the past 14 days yet. Upload an artifact to begin baseline tracking.
            </div>
          )}
        </SectionPanel>

        <SectionPanel
          icon={ShieldAlert}
          title="Scan Risk Distribution"
          subtitle="Latest risk tier breakdown across workspace scans"
        >
          {riskSlices.length > 0 ? (
            <div style={{ display: 'grid', gridTemplateColumns: '140px 1fr', gap: '1rem', alignItems: 'center' }}>
              <div style={{ width: 140, height: 150 }}>
                <ResponsiveContainer>
                  <PieChart>
                    <Pie data={riskSlices} dataKey="value" nameKey="name" innerRadius={42} outerRadius={64} paddingAngle={2}>
                      {riskSlices.map((s) => <Cell key={s.name} fill={s.color} />)}
                    </Pie>
                    <Tooltip contentStyle={tooltipStyle} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                {riskSlices.map((s) => (
                  <div key={s.name} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '0.8rem' }}>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem', color: 'var(--color-text-muted)', fontWeight: 600 }}>
                      <span style={{ width: 8, height: 8, borderRadius: '50%', background: s.color }} />
                      {s.name}
                    </span>
                    <span className="tabular-nums" style={{ fontWeight: 700, color: 'var(--color-text)' }}>{s.value}</span>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div style={{ padding: '2.5rem 1rem', textAlign: 'center', fontSize: '0.82rem', color: 'var(--color-text-muted)' }}>
              No risk ratings computed yet.
            </div>
          )}
        </SectionPanel>
      </div>

      {/* ── Analytics Grid Row 2: Severity Bars + Artifact Distribution + Top Rules ── */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 300px), 1fr))', gap: '1.15rem', marginBottom: '1.35rem' }}>
        <SectionPanel icon={AlertTriangle} title="Findings by Severity" subtitle="Cumulative detection counts by severity level">
          <div style={{ width: '100%', height: 205 }}>
            <ResponsiveContainer>
              <BarChart data={severityData} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border)" vertical={false} />
                <XAxis dataKey="name" tick={{ fill: 'var(--color-text-muted)', fontSize: 10 }} axisLine={false} tickLine={false} />
                <YAxis allowDecimals={false} tick={{ fill: 'var(--color-text-muted)', fontSize: 11 }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={tooltipStyle} />
                <Bar dataKey="count" name="Findings" radius={[6, 6, 0, 0]}>
                  {severityData.map((entry) => <Cell key={entry.raw} fill={entry.color} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </SectionPanel>

        <SectionPanel icon={Boxes} title="Artifact Scanner Mix" subtitle="Uploaded models, datasets, and dependency manifests">
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.95rem' }}>
            {typeRows.map((row) => {
              const pct = totalArtifacts ? Math.round((row.count / totalArtifacts) * 100) : 0;
              return (
                <div key={row.key}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.35rem', fontSize: '0.82rem' }}>
                    <button
                      type="button"
                      onClick={() => navigate(row.path)}
                      style={{ background: 'none', border: 'none', padding: 0, color: 'var(--color-text)', fontWeight: 600, cursor: 'pointer' }}
                    >
                      {row.label}
                    </button>
                    <span className="tabular-nums" style={{ color: 'var(--color-text-muted)', fontWeight: 600 }}>
                      {row.count} ({pct}%)
                    </span>
                  </div>
                  <div style={{ height: 7, borderRadius: 999, background: 'var(--color-border-subtle)', overflow: 'hidden' }}>
                    <div style={{ width: `${pct}%`, height: '100%', background: row.color, borderRadius: 999, transition: 'width 0.4s ease' }} />
                  </div>
                </div>
              );
            })}
            <div style={{ paddingTop: '0.5rem', borderTop: '1px solid var(--color-border)', display: 'flex', justifyContent: 'space-between', fontSize: '0.78rem', color: 'var(--color-text-muted)' }}>
              <span>Known CVEs matched (DEP-007)</span>
              <strong className="tabular-nums" style={{ color: 'var(--color-text)' }}>{stats?.known_vulnerabilities ?? 0}</strong>
            </div>
          </div>
        </SectionPanel>

        <SectionPanel
          icon={GitBranch}
          title="Most Frequent Rules"
          subtitle="Top triggered detection rules in latest scans"
          action={
            <button type="button" className="btn btn-ghost" onClick={() => navigate('/vulnerabilities')} style={{ fontSize: '0.74rem', padding: '0.28rem 0.6rem' }}>
              All Findings
            </button>
          }
        >
          {(stats?.top_rules || []).length > 0 ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
              {stats.top_rules.map((r) => (
                <button
                  key={r.rule_id}
                  type="button"
                  onClick={() => navigate(`/vulnerabilities?search=${encodeURIComponent(r.rule_id)}`)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '0.6rem',
                    padding: '0.55rem 0.7rem',
                    borderRadius: 9,
                    border: '1px solid var(--color-border)',
                    background: 'var(--color-card-subtle-bg)',
                    cursor: 'pointer',
                    textAlign: 'left',
                    width: '100%',
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                      <span className="font-mono" style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--color-primary)' }}>{r.rule_id}</span>
                      <SeverityBadge level={r.severity} compact />
                    </div>
                    <div style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--color-text)', marginTop: 3, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {r.title}
                    </div>
                  </div>
                  <span className="tabular-nums" style={{ fontWeight: 800, fontSize: '0.88rem', color: 'var(--color-text)', flexShrink: 0 }}>
                    {r.count}
                  </span>
                </button>
              ))}
            </div>
          ) : (
            <div style={{ padding: '2rem 0.5rem', textAlign: 'center', fontSize: '0.8rem', color: 'var(--color-text-muted)' }}>
              No recurring detection rules triggered yet.
            </div>
          )}
        </SectionPanel>
      </div>

      {/* ── Security Alerts + Recent Activity Grid ──────────────── */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 340px), 1fr))', gap: '1.15rem', marginBottom: '1.35rem' }}>
        <SectionPanel
          icon={ShieldAlert}
          title="Security Alerts Requiring Attention"
          subtitle="Critical/High findings and quarantined artifacts"
          action={
            <button type="button" className="btn btn-ghost" onClick={() => navigate('/vulnerabilities')} style={{ fontSize: '0.74rem', padding: '0.28rem 0.6rem' }}>
              Investigate
            </button>
          }
        >
          {attentionAlerts.length === 0 && quarantinedList.length === 0 ? (
            <div style={{ padding: '1.5rem 0.5rem', textAlign: 'center', fontSize: '0.82rem', color: 'var(--color-text-muted)' }}>
              No high or critical security alerts require immediate triage.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
              {quarantinedList.slice(0, 2).map((a) => (
                <div
                  key={a.id}
                  onClick={() => navigate('/quarantine')}
                  style={{
                    padding: '0.65rem 0.8rem',
                    borderRadius: 9,
                    border: '1px solid rgba(239,68,68,0.28)',
                    background: 'rgba(239,68,68,0.06)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '0.6rem',
                    cursor: 'pointer',
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: '0.72rem', fontWeight: 700, color: '#ef4444' }}>QUARANTINED ARTIFACT</div>
                    <div style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--color-text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {a.original_filename}
                    </div>
                  </div>
                  <StatusBadge status="QUARANTINED" />
                </div>
              ))}
              {attentionAlerts.slice(0, 4).map((f) => (
                <div
                  key={f.id}
                  onClick={() => navigate(f.scan_id ? `/scans/${f.scan_id}` : '/vulnerabilities')}
                  style={{
                    padding: '0.65rem 0.8rem',
                    borderRadius: 9,
                    border: '1px solid var(--color-border)',
                    background: 'var(--color-card-subtle-bg)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '0.6rem',
                    cursor: 'pointer',
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                      <span className="font-mono" style={{ fontSize: '0.7rem', color: 'var(--color-primary)', fontWeight: 700 }}>{f.rule_id}</span>
                      <span style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--color-text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {f.title}
                      </span>
                    </div>
                  </div>
                  <SeverityBadge level={f.severity} compact />
                </div>
              ))}
            </div>
          )}
        </SectionPanel>

        <SectionPanel
          icon={Boxes}
          title="Recently Uploaded Artifacts"
          subtitle="Latest artifacts registered in this workspace"
          action={
            <button type="button" className="btn btn-ghost" onClick={() => navigate('/artifacts')} style={{ fontSize: '0.74rem', padding: '0.28rem 0.6rem' }}>
              Registry
            </button>
          }
        >
          {recentArtifacts.length === 0 ? (
            <div style={{ padding: '1.5rem 0.5rem', textAlign: 'center', fontSize: '0.82rem', color: 'var(--color-text-muted)' }}>
              No artifacts uploaded yet.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
              {recentArtifacts.map((a) => (
                <div
                  key={a.id}
                  onClick={() => navigate(`/artifacts/${a.id}`)}
                  style={{
                    padding: '0.6rem 0.8rem',
                    borderRadius: 9,
                    border: '1px solid var(--color-border)',
                    background: 'var(--color-card-subtle-bg)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '0.6rem',
                    cursor: 'pointer',
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: '0.82rem', fontWeight: 600, color: 'var(--color-text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {a.original_filename}
                    </div>
                    <div style={{ fontSize: '0.72rem', color: 'var(--color-text-muted)', marginTop: 2 }}>
                      {formatBytes(a.file_size)} · {formatDateTime(a.uploaded_at)}
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexShrink: 0 }}>
                    <TypeBadge type={a.artifact_type} />
                    <StatusBadge status={a.status} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </SectionPanel>
      </div>

      {/* ── Recent Scans Table ──────────────────────────────────── */}
      <SectionPanel
        icon={History}
        title="Recent Security Scans"
        subtitle="Latest evaluations across models, datasets, and dependencies"
        noPadding
        action={
          <button type="button" className="btn btn-ghost" onClick={() => navigate('/scans')} style={{ fontSize: '0.76rem', padding: '0.3rem 0.65rem' }}>
            View All Scans →
          </button>
        }
      >
        {(stats?.recent_scans || []).length === 0 ? (
          <div style={{ padding: '2.5rem', textAlign: 'center', color: 'var(--color-text-muted)', fontSize: '0.84rem' }}>
            No completed or running scans yet. Click <strong>Upload Artifact</strong> to start your first inspection.
          </div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table className="table">
              <thead>
                <tr>
                  <th>Artifact</th>
                  <th>Type</th>
                  <th>Risk Tier</th>
                  <th>Threat Score</th>
                  <th>Findings</th>
                  <th>Status</th>
                  <th>Started</th>
                  <th style={{ textAlign: 'right' }}>Report</th>
                </tr>
              </thead>
              <tbody>
                {stats.recent_scans.map((s) => (
                  <tr key={s.id} style={{ cursor: 'pointer' }} onClick={() => navigate(`/scans/${s.id}`)}>
                    <td style={{ fontWeight: 600 }}>{s.artifact_name || s.id.slice(0, 8)}</td>
                    <td><TypeBadge type={s.scan_type} /></td>
                    <td><RiskBadge level={s.risk_level} compact /></td>
                    <td className="font-mono tabular-nums" style={{ fontWeight: 700 }}>{formatScore(s.risk_score)} pts</td>
                    <td className="tabular-nums">{s.findings_count ?? 0}</td>
                    <td><StatusBadge status={s.status} /></td>
                    <td style={{ fontSize: '0.78rem', color: 'var(--color-text-muted)' }}>{formatDateTime(s.started_at)}</td>
                    <td style={{ textAlign: 'right' }}>
                      <button
                        type="button"
                        className="btn btn-ghost"
                        style={{ padding: '0.28rem 0.6rem', fontSize: '0.76rem' }}
                        onClick={(e) => {
                          e.stopPropagation();
                          navigate(`/scans/${s.id}`);
                        }}
                      >
                        <Eye size={13} />
                        <span>Inspect</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </SectionPanel>
    </PageShell>
  );
}
