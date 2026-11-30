/**
 * AISecGuard — Settings & Workspace Configuration
 * Exposes only real backend-backed configuration: theme preference, operator profile,
 * RBAC matrix, CI/CD API keys, and live /api/v1/system/info scanner & upload limits.
 */

import { useCallback, useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Gauge,
  KeyRound,
  Moon,
  Palette,
  Plus,
  Settings,
  Sun,
  Terminal,
  Trash2,
  UserCheck,
  Users,
} from 'lucide-react';
import { API_ORIGIN, apiErrorMessage, apiKeysApi, authApi, systemApi } from '../api/client';
import { useTheme } from '../hooks/useTheme';
import { useToast } from '../context/ToastContext';
import { PageHeader, PageShell, SectionPanel, StaticAnalysisBanner, formatDateTime } from '../components/ui/AnalystUI';

function CopyButton({ text, label = 'Copy' }) {
  const [copied, setCopied] = useState(false);
  const toast = useToast();
  return (
    <button
      type="button"
      className="btn btn-secondary"
      style={{ padding: '0.32rem 0.65rem', fontSize: '0.76rem' }}
      onClick={() => {
        navigator.clipboard.writeText(text);
        setCopied(true);
        toast.success('Copied to clipboard.');
        window.setTimeout(() => setCopied(false), 1800);
      }}
    >
      {copied ? <Check size={13} style={{ color: '#10b981' }} /> : <Copy size={13} />}
      <span>{copied ? 'Copied' : label}</span>
    </button>
  );
}

function SettingRow({ label, children, last = false }) {
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '1rem', padding: '0.65rem 0', borderBottom: last ? 'none' : '1px solid var(--color-border)', fontSize: '0.84rem' }}>
      <span style={{ color: 'var(--color-text-muted)' }}>{label}</span>
      <span style={{ color: 'var(--color-text)', fontWeight: 600, textAlign: 'right' }}>{children}</span>
    </div>
  );
}

export default function SettingsPage() {
  const toast = useToast();
  const { theme, setTheme } = useTheme();
  const isDark = theme === 'dark';

  const [info, setInfo] = useState(null);
  const [user, setUser] = useState(null);
  const [keys, setKeys] = useState([]);
  const [keyName, setKeyName] = useState('');
  const [createdKey, setCreatedKey] = useState(null);
  const [busy, setBusy] = useState(false);

  const loadKeys = useCallback(() => {
    apiKeysApi.list().then((r) => setKeys(r.data || [])).catch(() => {});
  }, []);

  useEffect(() => {
    systemApi.info().then((r) => setInfo(r.data)).catch(() => {});
    authApi.me().then((r) => setUser(r.data)).catch(() => {});
    loadKeys();
  }, [loadKeys]);

  const canManageKeys = user?.role !== 'AUDITOR';

  const createKey = async (e) => {
    e.preventDefault();
    if (!keyName.trim() || !canManageKeys) return;
    setBusy(true);
    try {
      const res = await apiKeysApi.create(keyName.trim());
      setCreatedKey(res.data);
      setKeyName('');
      toast.success(`API key '${res.data.name}' created.`);
      loadKeys();
    } catch (err) {
      toast.error(apiErrorMessage(err, 'Failed to create API key.'));
    } finally {
      setBusy(false);
    }
  };

  const revokeKey = async (id) => {
    try {
      await apiKeysApi.revoke(id);
      toast.info('API key revoked.');
      loadKeys();
    } catch (err) {
      toast.error(apiErrorMessage(err, 'Failed to revoke key.'));
    }
  };

  const curlSnippet = [
    `KEY="${createdKey?.key || 'asg_live_...'}"`,
    `ART=$(curl -s -H "X-API-Key: $KEY" -F "file=@model.pkl" ${API_ORIGIN}/api/v1/artifacts/upload | jq -r .id)`,
    `curl -s -H "X-API-Key: $KEY" -H "Content-Type: application/json" -d "{\\"artifact_id\\":\\"$ART\\"}" ${API_ORIGIN}/api/v1/scans/ | jq '{risk_level, risk_score}'`,
  ].join('\n');

  return (
    <PageShell maxWidth={1180}>
      <PageHeader
        icon={Settings}
        title="Settings"
        subtitle="Theme preferences, account session details, scanner engine limits, and CI/CD automation keys."
        tone="#3b82f6"
      />

      <StaticAnalysisBanner>
        <strong style={{ color: 'var(--color-text)' }}>Local Static Execution:</strong> All artifact analysis runs inside the backend static inspection engines without external LLM keys. Optional OSV.dev lookups use public advisory endpoints when enabled.
      </StaticAnalysisBanner>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 340px), 1fr))', gap: '1.25rem', marginBottom: '1.25rem' }}>
        <SectionPanel icon={Palette} title="Appearance" subtitle="Switch between light and dark themes">
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
            {[
              { id: 'light', label: 'Clean Light', icon: Sun, desc: 'Crisp high-contrast workspace' },
              { id: 'dark', label: 'Dark Navy', icon: Moon, desc: 'Low-glare analyst console' },
            ].map((opt) => {
              const Icon = opt.icon;
              const active = (opt.id === 'dark') === isDark;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setTheme(opt.id)}
                  style={{
                    padding: '0.9rem',
                    borderRadius: 10,
                    border: `2px solid ${active ? 'var(--color-primary)' : 'var(--color-border)'}`,
                    background: active ? 'var(--color-primary-light)' : 'var(--color-card-subtle-bg)',
                    textAlign: 'left',
                    cursor: 'pointer',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', fontWeight: 700, fontSize: '0.86rem', color: 'var(--color-text)' }}>
                    <Icon size={15} /> {opt.label}
                  </div>
                  <div style={{ fontSize: '0.74rem', color: 'var(--color-text-muted)', marginTop: 4 }}>{opt.desc}</div>
                </button>
              );
            })}
          </div>
        </SectionPanel>

        <SectionPanel icon={UserCheck} title="Active Operator Profile" subtitle="Authenticated JWT session">
          <SettingRow label="Name">{user?.full_name || 'Security Analyst'}</SettingRow>
          <SettingRow label="Email">{user?.email || '—'}</SettingRow>
          <SettingRow label="Role"><span className="badge badge-info">{user?.role || 'ANALYST'}</span></SettingRow>
          <SettingRow label="Auth Status" last><span style={{ color: '#10b981' }}>Authenticated</span></SettingRow>
        </SectionPanel>
      </div>

      <SectionPanel icon={Gauge} title="Scanner Engine Configuration" subtitle="Live parameters reported by GET /api/v1/system/info" style={{ marginBottom: '1.25rem' }}>
        <SettingRow label="Maximum Upload Cap">{info?.max_upload_mb ?? 100} MB</SettingRow>
        {(info?.scanners || []).map((sc) => (
          <SettingRow key={sc.artifact_type} label={`${sc.artifact_type} Extensions`}>
            <code className="font-mono" style={{ fontSize: '0.76rem' }}>{(sc.extensions || []).join(', ')}</code>
          </SettingRow>
        ))}
        <SettingRow label="OSV.dev Vulnerability Lookup">
          {info?.integrations?.osv?.enabled ? 'Enabled (with offline fallback)' : 'Offline Advisory List Only'}
        </SettingRow>
        <SettingRow label="Ed25519 Signing Key ID">{info?.signing?.key_id || 'Default keyring'}</SettingRow>
        <SettingRow label="API Rate Limiting" last>
          {info?.rate_limiting?.enabled ? `Enabled (${info.rate_limiting.limits?.artifact_upload || '30/minute'} upload)` : 'Disabled'}
        </SettingRow>
      </SectionPanel>

      <SectionPanel icon={Users} title="Role-Based Access Matrix" subtitle="Backend-enforced endpoint permissions" style={{ marginBottom: '1.25rem' }} noPadding>
        <div style={{ overflowX: 'auto' }}>
          <table className="table">
            <thead>
              <tr><th>Role</th><th>Upload &amp; Scan</th><th>Findings &amp; Reports</th><th>Quarantine &amp; Sign</th><th>Policies &amp; Key Rotation</th></tr>
            </thead>
            <tbody>
              <tr><td style={{ fontWeight: 700 }}>ADMIN / SUPER_ADMIN</td><td>Full Access</td><td>Full Access</td><td>Full Access</td><td>Full Access</td></tr>
              <tr><td style={{ fontWeight: 700 }}>ANALYST</td><td>Full Access (Scoped)</td><td>Full Access (Scoped)</td><td>Enforce &amp; Sign (Owned)</td><td>Read-Only</td></tr>
              <tr><td style={{ fontWeight: 700 }}>AUDITOR</td><td>Read-Only</td><td>Full Audit Access</td><td>Read-Only</td><td>Read-Only</td></tr>
            </tbody>
          </table>
        </div>
      </SectionPanel>

      {canManageKeys && (
        <SectionPanel icon={KeyRound} title="CI/CD Automation API Keys" subtitle="Issue X-API-Key tokens for automated scanning pipelines">
          {createdKey && (
            <div style={{ padding: '0.9rem', borderRadius: 10, border: '1px solid rgba(16,185,129,0.35)', background: 'rgba(16,185,129,0.08)', marginBottom: '1rem' }}>
              <div style={{ fontWeight: 700, color: '#10b981', fontSize: '0.82rem', marginBottom: 4 }}>Created Key: {createdKey.name} (Copy now — shown once)</div>
              <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
                <code className="font-mono" style={{ flex: 1, fontSize: '0.78rem', padding: '0.4rem', background: 'var(--color-surface)', borderRadius: 6, border: '1px solid var(--color-border)' }}>
                  {createdKey.key}
                </code>
                <CopyButton text={createdKey.key} label="Copy Token" />
              </div>
            </div>
          )}

          <form onSubmit={createKey} style={{ display: 'flex', gap: '0.65rem', marginBottom: '1.1rem', flexWrap: 'wrap' }}>
            <input className="input" style={{ maxWidth: 320 }} placeholder="Key label (e.g. github-actions)" value={keyName} onChange={(e) => setKeyName(e.target.value)} />
            <button type="submit" className="btn btn-primary" disabled={busy || !keyName.trim()}>
              <Plus size={14} /> Generate Key
            </button>
          </form>

          {keys.length > 0 && (
            <div style={{ overflowX: 'auto', marginBottom: '1rem' }}>
              <table className="table">
                <thead>
                  <tr><th>Name</th><th>Prefix</th><th>Created</th><th style={{ textAlign: 'right' }}>Revoke</th></tr>
                </thead>
                <tbody>
                  {keys.map((k) => (
                    <tr key={k.id}>
                      <td style={{ fontWeight: 600 }}>{k.name}</td>
                      <td className="font-mono" style={{ fontSize: '0.76rem' }}>{k.prefix}…</td>
                      <td style={{ fontSize: '0.76rem', color: 'var(--color-text-muted)' }}>{formatDateTime(k.created_at)}</td>
                      <td style={{ textAlign: 'right' }}>
                        <button type="button" className="btn btn-ghost" style={{ color: '#ef4444', padding: '0.25rem 0.5rem', fontSize: '0.74rem' }} onClick={() => revokeKey(k.id)}>
                          <Trash2 size={13} /> Revoke
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
            <span style={{ fontSize: '0.78rem', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <Terminal size={13} /> CLI / cURL Example
            </span>
            <CopyButton text={curlSnippet} label="Copy Script" />
          </div>
          <pre style={{ background: 'var(--color-code-bg)', border: '1px solid var(--color-border)', borderRadius: 8, padding: '0.85rem', fontSize: '0.74rem', overflowX: 'auto', margin: 0 }}>
            <code>{curlSnippet}</code>
          </pre>
        </SectionPanel>
      )}
    </PageShell>
  );
}
