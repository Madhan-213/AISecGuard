/**
 * AISecGuard — Security Policies Workspace
 * Displays active platform policies (upload cap, AST opcode rules, auto-quarantine threshold).
 * Mutation controls are shown strictly to ADMIN / SUPER_ADMIN roles matching backend RBAC.
 */

import { useCallback, useEffect, useState } from 'react';
import { Cpu, HardDrive, Lock, RefreshCw, Save, ShieldAlert, Sliders } from 'lucide-react';
import { apiErrorMessage, policiesApi } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import {
  EmptyState,
  ErrorState,
  LoadingState,
  PageHeader,
  PageShell,
  SectionPanel,
} from '../components/ui/AnalystUI';

function CategoryIcon({ category }) {
  const c = (category || '').toUpperCase();
  if (c === 'SCANNER') return <Cpu size={16} style={{ color: '#6366f1' }} />;
  if (c === 'QUARANTINE') return <ShieldAlert size={16} style={{ color: '#ef4444' }} />;
  if (c === 'STORAGE') return <HardDrive size={16} style={{ color: '#0ea5e9' }} />;
  return <Lock size={16} style={{ color: '#10b981' }} />;
}

export default function SecurityPoliciesPage() {
  const toast = useToast();
  const { isAdmin } = useAuth();

  const [policies, setPolicies] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [savingId, setSavingId] = useState(null);

  const fetchPolicies = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await policiesApi.list();
      setPolicies(res.data?.policies || []);
    } catch (err) {
      setError(apiErrorMessage(err, 'Failed to load security policies.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchPolicies();
  }, [fetchPolicies]);

  const handleToggle = async (policy) => {
    if (!isAdmin) return;
    setSavingId(policy.id);
    try {
      const res = await policiesApi.update(policy.id, { is_enabled: !policy.is_enabled });
      setPolicies((prev) => prev.map((p) => (p.id === policy.id ? res.data : p)));
      toast.success(`Policy '${policy.name}' ${res.data.is_enabled ? 'enabled' : 'disabled'}.`);
    } catch (err) {
      toast.error(apiErrorMessage(err, 'Unable to update policy.'));
    } finally {
      setSavingId(null);
    }
  };

  const handleSaveValue = async (policy) => {
    if (!isAdmin) return;
    setSavingId(policy.id);
    try {
      const res = await policiesApi.update(policy.id, { value: policy.value });
      setPolicies((prev) => prev.map((p) => (p.id === policy.id ? res.data : p)));
      toast.success(`Saved policy '${policy.name}'.`);
    } catch (err) {
      toast.error(apiErrorMessage(err, 'Unable to save policy value.'));
    } finally {
      setSavingId(null);
    }
  };

  return (
    <PageShell maxWidth={1120}>
      <PageHeader
        icon={Sliders}
        title="Security Policies"
        subtitle="Active enforcement rules for upload thresholds, AST serialization scanning, auto-quarantine, and provenance checks."
        tone="#4f46e5"
        badge={
          !isAdmin ? (
            <span className="badge badge-info">Read-Only (Admin Managed)</span>
          ) : null
        }
        actions={
          <button type="button" className="btn btn-ghost" onClick={fetchPolicies} style={{ fontSize: '0.8rem' }}>
            <RefreshCw size={14} className={loading ? 'spin' : undefined} /> Reload
          </button>
        }
      />

      <SectionPanel noPadding>
        {loading ? (
          <LoadingState message="Loading active security policies…" rows={5} />
        ) : error ? (
          <ErrorState message={error} onRetry={fetchPolicies} />
        ) : policies.length === 0 ? (
          <EmptyState icon={Sliders} title="No policies configured" description="No runtime security policies were returned by the backend." />
        ) : (
          <div>
            {policies.map((p) => {
              const isBool = p.value_type === 'BOOLEAN';
              return (
                <div
                  key={p.id}
                  style={{
                    padding: '1.1rem 1.35rem',
                    borderBottom: '1px solid var(--color-border)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '1.25rem',
                    flexWrap: 'wrap',
                  }}
                >
                  <div style={{ flex: 1, minWidth: 260 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                      <CategoryIcon category={p.category} />
                      <span style={{ fontWeight: 700, fontSize: '0.9rem' }}>{p.name}</span>
                      <span className="badge badge-info" style={{ fontSize: '0.65rem' }}>{p.category}</span>
                    </div>
                    <p style={{ fontSize: '0.8rem', color: 'var(--color-text-muted)', margin: '0.3rem 0', lineHeight: 1.45 }}>
                      {p.description}
                    </p>
                    <div style={{ fontSize: '0.72rem', color: 'var(--color-text-muted)' }}>
                      Policy Key: <code className="font-mono" style={{ color: 'var(--color-primary)' }}>{p.key}</code>
                      {!isBool && <span> · Value: <strong className="font-mono">{p.value}</strong></span>}
                    </div>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                    {isAdmin && !isBool && (
                      <>
                        <input
                          type={p.value_type === 'NUMBER' ? 'number' : 'text'}
                          className="input"
                          value={p.value}
                          onChange={(e) => setPolicies((prev) => prev.map((x) => (x.id === p.id ? { ...x, value: e.target.value } : x)))}
                          style={{ width: 96, padding: '0.35rem 0.55rem', fontSize: '0.8rem' }}
                        />
                        <button type="button" className="btn btn-secondary" style={{ padding: '0.35rem 0.6rem', fontSize: '0.76rem' }} disabled={savingId === p.id} onClick={() => handleSaveValue(p)}>
                          <Save size={13} /> Save
                        </button>
                      </>
                    )}

                    {isAdmin ? (
                      <button
                        type="button"
                        onClick={() => handleToggle(p)}
                        disabled={savingId === p.id}
                        className={`badge ${p.is_enabled ? 'badge-low' : 'badge-info'}`}
                        style={{ cursor: 'pointer', padding: '0.4rem 0.8rem' }}
                      >
                        {p.is_enabled ? 'Active' : 'Disabled'}
                      </button>
                    ) : (
                      <span className={`badge ${p.is_enabled ? 'badge-low' : 'badge-info'}`}>
                        {p.is_enabled ? 'Enforced' : 'Disabled'}
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </SectionPanel>
    </PageShell>
  );
}
