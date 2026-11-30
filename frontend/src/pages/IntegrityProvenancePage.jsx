/**
 * AISecGuard — Integrity & Provenance Workspace
 * Clearly distinguishes:
 * 1. SHA-256 Hash Calculation (ingestion baseline)
 * 2. Hash Comparison (disk file vs baseline & expected SHA-256)
 * 3. Ed25519 Digital Signature Creation (analyst sign-off)
 * 4. Ed25519 Signature Verification (cryptographic check)
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  BadgeCheck,
  CheckCircle2,
  Eye,
  Fingerprint,
  KeyRound,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { apiErrorMessage, integrityApi, supplyChainApi } from '../api/client';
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
  SectionPanel,
  TypeBadge,
  formatDateTime,
} from '../components/ui/AnalystUI';

export default function IntegrityProvenancePage() {
  const navigate = useNavigate();
  const toast = useToast();
  const { user } = useAuth();
  const canSign = user?.role !== 'AUDITOR';

  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [signingId, setSigningId] = useState(null);
  const [inspectSig, setInspectSig] = useState(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const fetchIntegrity = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await integrityApi.overview();
      setItems(res.data?.items || []);
    } catch (err) {
      setError(apiErrorMessage(err, 'Failed to load integrity verification records.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchIntegrity();
  }, [fetchIntegrity]);

  const handleSign = async (artifactId) => {
    setSigningId(artifactId);
    try {
      await supplyChainApi.sign(artifactId);
      toast.success('Artifact signed with Ed25519 server key.');
      await fetchIntegrity();
    } catch (err) {
      toast.error(apiErrorMessage(err, 'Signing failed (artifact must be scanned and not HIGH/CRITICAL).'));
    } finally {
      setSigningId(null);
    }
  };

  const handleVerifySignature = async (item) => {
    try {
      const res = await supplyChainApi.signature(item.artifact_id);
      setInspectSig({ item, detail: res.data });
    } catch (err) {
      toast.error(apiErrorMessage(err, 'Signature verification failed.'));
    }
  };

  const paginated = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return items.slice(start, start + pageSize);
  }, [items, currentPage, pageSize]);

  const stats = useMemo(() => {
    let hashMatched = 0;
    let sigVerified = 0;
    let tampered = 0;
    let expectedMismatch = 0;

    for (const i of items) {
      if (i.disk_integrity_ok) hashMatched++;
      else tampered++;
      if (i.expected_sha256 && i.expected_sha256.toLowerCase() !== i.sha256?.toLowerCase()) expectedMismatch++;
      if (i.is_signed && i.signature_valid) sigVerified++;
    }
    return { total: items.length, hashMatched, sigVerified, tampered, expectedMismatch };
  }, [items]);

  return (
    <PageShell>
      <PageHeader
        icon={Fingerprint}
        title="Integrity & Provenance"
        subtitle="Distinguishes SHA-256 hash calculation, hash comparison, Ed25519 signature creation, and signature verification."
        tone="#10b981"
        actions={
          <button type="button" className="btn btn-secondary" onClick={fetchIntegrity} style={{ fontSize: '0.8rem' }}>
            <RefreshCw size={14} className={loading ? 'spin' : undefined} />
            <span>Verify Disk Integrity</span>
          </button>
        }
      />

      {/* Four Explicit Cryptographic Distinctions */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))', gap: '0.85rem', marginBottom: '1.25rem' }}>
        {[
          { step: '1. Hash Calculation', desc: 'SHA-256 computed incrementally during upload stream.' },
          { step: '2. Hash Comparison', desc: 'Compares on-disk file vs. upload digest and expected SHA-256.' },
          { step: '3. Signature Creation', desc: 'Ed25519 signs approved clean/low/medium scanned artifacts.' },
          { step: '4. Signature Verification', desc: 'Verifies signature payload against server active/archived public key.' },
        ].map((card) => (
          <div key={card.step} className="asg-kpi" style={{ padding: '0.85rem 1rem' }}>
            <div style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--color-text)' }}>{card.step}</div>
            <div style={{ fontSize: '0.74rem', color: 'var(--color-text-muted)', marginTop: 4, lineHeight: 1.45 }}>{card.desc}</div>
          </div>
        ))}
      </div>

      <div className="asg-kpi-grid">
        <KpiCard icon={CheckCircle2} label="Disk Hash Matched" value={`${stats.hashMatched}/${stats.total}`} hint="Stored bytes match upload SHA-256" tone="#10b981" />
        <KpiCard icon={BadgeCheck} label="Signature Verified" value={stats.sigVerified} hint="Valid Ed25519 signature + hash" tone="#3b82f6" />
        <KpiCard icon={ShieldAlert} label="Tampered Files" value={stats.tampered} hint="Disk bytes changed after upload" tone="#ef4444" />
        <KpiCard icon={AlertTriangle} label="Expected Hash Mismatch" value={stats.expectedMismatch} hint="Published vs uploaded SHA-256" tone="#f97316" />
      </div>

      {inspectSig && (
        <SectionPanel
          icon={KeyRound}
          title={`Signature Verification Result · ${inspectSig.item.filename}`}
          action={<button type="button" className="btn btn-ghost" style={{ fontSize: '0.75rem' }} onClick={() => setInspectSig(null)}>Close</button>}
          style={{ marginBottom: '1.25rem' }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap', fontSize: '0.82rem' }}>
            <strong style={{ color: inspectSig.detail.valid ? '#10b981' : '#ef4444' }}>
              {inspectSig.detail.signed
                ? inspectSig.detail.valid
                  ? 'VERIFIED: Ed25519 signature and file digest match.'
                  : `FAILED: ${(inspectSig.detail.reasons || []).join('; ') || 'Signature invalid'}`
                : 'NOT SIGNED: No Ed25519 approval signature on record.'}
            </strong>
            {inspectSig.detail.signature?.key_id && (
              <span className="font-mono" style={{ fontSize: '0.76rem', color: 'var(--color-text-muted)' }}>
                Key: {inspectSig.detail.signature.key_id} ({inspectSig.detail.key_status})
              </span>
            )}
          </div>
        </SectionPanel>
      )}

      <SectionPanel title={`Artifact Integrity Ledger (${items.length})`} noPadding>
        {loading ? (
          <LoadingState message="Computing & verifying SHA-256 digests…" rows={5} />
        ) : error ? (
          <ErrorState message={error} onRetry={fetchIntegrity} />
        ) : items.length === 0 ? (
          <EmptyState icon={Fingerprint} title="No artifacts to verify" description="Upload an artifact to compute baseline SHA-256 provenance." />
        ) : (
          <>
            <PaginationControl
              currentPage={currentPage}
              totalItems={items.length}
              pageSize={pageSize}
              onPageChange={setCurrentPage}
              onPageSizeChange={(sz) => {
                setPageSize(sz);
                setCurrentPage(1);
              }}
              itemLabel="records"
              position="top"
            />
            <div style={{ overflowX: 'auto' }}>
              <table className="table">
                <thead>
                  <tr>
                    <th style={{ width: 46 }}>#</th>
                    <th>Artifact</th>
                    <th>Type</th>
                    <th>SHA-256 Digest</th>
                    <th>Hash Comparison</th>
                    <th>Ed25519 Signature</th>
                    <th>Uploaded</th>
                    <th style={{ textAlign: 'right' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {paginated.map((item, idx) => {
                    const hasMismatch = item.expected_sha256 && item.expected_sha256.toLowerCase() !== item.sha256?.toLowerCase();
                    return (
                      <tr key={item.artifact_id}>
                        <td className="font-mono tabular-nums" style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--color-text-muted)' }}>
                          {(currentPage - 1) * pageSize + idx + 1}
                        </td>
                        <td>
                          <div style={{ fontWeight: 600 }}>{item.filename}</div>
                          {item.source_url && (
                            <div style={{ fontSize: '0.7rem', color: 'var(--color-text-muted)' }}>{item.source_url}</div>
                          )}
                        </td>
                        <td><TypeBadge type={item.artifact_type} /></td>
                        <td><CopyHashButton value={item.sha256} truncateLen={12} /></td>
                        <td>
                          {!item.disk_integrity_ok ? (
                            <span style={{ color: '#ef4444', fontWeight: 700, fontSize: '0.76rem' }}>Disk Tampered</span>
                          ) : hasMismatch ? (
                            <span style={{ color: '#f97316', fontWeight: 700, fontSize: '0.76rem' }}>Expected Hash Mismatch</span>
                          ) : (
                            <span style={{ color: '#10b981', fontWeight: 700, fontSize: '0.76rem' }}>Matched</span>
                          )}
                        </td>
                        <td>
                          {item.is_signed ? (
                            item.signature_valid ? (
                              <span style={{ color: '#10b981', fontWeight: 700, fontSize: '0.76rem' }}>
                                Valid ({item.key_id})
                              </span>
                            ) : (
                              <span style={{ color: '#ef4444', fontWeight: 700, fontSize: '0.76rem' }}>Invalid Signature</span>
                            )
                          ) : (
                            <span style={{ color: 'var(--color-text-muted)', fontSize: '0.76rem' }}>Unsigned</span>
                          )}
                        </td>
                        <td style={{ fontSize: '0.76rem', color: 'var(--color-text-muted)' }}>{formatDateTime(item.uploaded_at)}</td>
                        <td style={{ textAlign: 'right' }}>
                          <div style={{ display: 'inline-flex', gap: '0.35rem' }}>
                            <button type="button" className="btn btn-ghost" style={{ padding: '0.28rem 0.55rem', fontSize: '0.74rem' }} onClick={() => handleVerifySignature(item)}>
                              <ShieldCheck size={13} /> Verify
                            </button>
                            <button type="button" className="btn btn-ghost" style={{ padding: '0.28rem 0.5rem', fontSize: '0.74rem' }} onClick={() => navigate(`/artifacts/${item.artifact_id}`)}>
                              <Eye size={13} />
                            </button>
                            {canSign && !item.signature_valid && item.disk_integrity_ok && (
                              <button
                                type="button"
                                className="btn btn-primary"
                                style={{ padding: '0.28rem 0.6rem', fontSize: '0.74rem' }}
                                disabled={signingId === item.artifact_id}
                                onClick={() => handleSign(item.artifact_id)}
                              >
                                <KeyRound size={12} /> {signingId === item.artifact_id ? 'Signing…' : 'Sign'}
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
              currentPage={currentPage}
              totalItems={items.length}
              pageSize={pageSize}
              onPageChange={setCurrentPage}
              itemLabel="records"
              position="bottom"
            />
          </>
        )}
      </SectionPanel>
    </PageShell>
  );
}
