/**
 * AISecGuard — Help & About (Interactive 3D Working Flow & Methodology Explorer)
 * Visualizes the full static inspection pipeline in interactive 3D and transparently documents
 * the exact parsers, curated datasets, CVE feeds, thresholds, and risk formulas used to generate reports.
 */

import { useEffect, useState } from 'react';
import {
  Activity,
  Box,
  Cpu,
  Database,
  FileText,
  Info,
  PackageCheck,
  Shield,
  Terminal,
} from 'lucide-react';
import { systemApi } from '../api/client';
import { PageHeader, PageShell, SectionPanel, StaticAnalysisBanner } from '../components/ui/AnalystUI';
import WorkflowExplorer3D from '../components/about/WorkflowExplorer3D';

export default function AboutPage() {
  const [systemInfo, setSystemInfo] = useState(null);

  useEffect(() => {
    let active = true;
    systemApi
      .info()
      .then((res) => {
        if (active) setSystemInfo(res.data);
      })
      .catch(() => {
        // Fallback smoothly to static architecture descriptions if server telemetry is unavailable
      });
    return () => {
      active = false;
    };
  }, []);

  const osvEnabled = systemInfo?.integrations?.osv?.enabled;

  return (
    <PageShell maxWidth={1220}>
      <PageHeader
        icon={Info}
        title="Help, 3D Working Flow & Methodology"
        subtitle="See step-by-step in 3D how AISecGuard inspects models, datasets, and dependencies, plus the exact reference data and scoring logic behind every report."
        tone="#3b82f6"
      />

      <StaticAnalysisBanner />

      {/* ── Live Server Telemetry Strip (when backend /system/info responds) ── */}
      {systemInfo && (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 200px), 1fr))',
            gap: '0.85rem',
            marginBottom: '1.25rem',
          }}
        >
          <div className="card" style={{ padding: '0.85rem 1rem' }}>
            <div style={{ fontSize: '0.68rem', fontWeight: 700, textTransform: 'uppercase', color: 'var(--color-text-muted)' }}>
              Active Engines
            </div>
            <div style={{ fontSize: '0.96rem', fontWeight: 800, marginTop: 4 }}>
              {systemInfo.scanners?.length || 3} Static Analyzers
            </div>
            <div style={{ fontSize: '0.73rem', color: 'var(--color-text-muted)', marginTop: 2 }}>
              Zero external LLM keys required
            </div>
          </div>
          <div className="card" style={{ padding: '0.85rem 1rem' }}>
            <div style={{ fontSize: '0.68rem', fontWeight: 700, textTransform: 'uppercase', color: 'var(--color-text-muted)' }}>
              Vulnerability Feed Mode
            </div>
            <div style={{ fontSize: '0.96rem', fontWeight: 800, marginTop: 4, color: osvEnabled ? '#10b981' : '#f59e0b' }}>
              {osvEnabled ? 'Offline DB + Live OSV.dev' : 'Bundled Offline CVE DB'}
            </div>
            <div style={{ fontSize: '0.73rem', color: 'var(--color-text-muted)', marginTop: 2 }}>
              Fallback-safe curated advisories
            </div>
          </div>
          <div className="card" style={{ padding: '0.85rem 1rem' }}>
            <div style={{ fontSize: '0.68rem', fontWeight: 700, textTransform: 'uppercase', color: 'var(--color-text-muted)' }}>
              Signing Identity
            </div>
            <div className="font-mono" style={{ fontSize: '0.92rem', fontWeight: 800, marginTop: 4 }}>
              {systemInfo.signing?.algorithm || 'Ed25519'} · {systemInfo.signing?.key_id?.slice(0, 12) || 'Active'}
            </div>
            <div style={{ fontSize: '0.73rem', color: 'var(--color-text-muted)', marginTop: 2 }}>
              Cryptographic approval seal
            </div>
          </div>
          <div className="card" style={{ padding: '0.85rem 1rem' }}>
            <div style={{ fontSize: '0.68rem', fontWeight: 700, textTransform: 'uppercase', color: 'var(--color-text-muted)' }}>
              Effective Upload Ceiling
            </div>
            <div style={{ fontSize: '0.96rem', fontWeight: 800, marginTop: 4 }}>
              {systemInfo.max_upload_mb ?? 100} MB / Artifact
            </div>
            <div style={{ fontSize: '0.73rem', color: 'var(--color-text-muted)', marginTop: 2 }}>
              Version {systemInfo.version || '0.1.0'}
            </div>
          </div>
        </div>
      )}

      {/* ── Interactive 3D Application Workflow Explorer ────────────────────── */}
      <SectionPanel
        icon={Box}
        title="Interactive 3D Working Flow & Inspection Pipeline"
        subtitle="Switch between Model, Dataset, and Dependency tracks or click any 3D layer to see how uploads become scored findings and reports"
        style={{ marginBottom: '1.25rem' }}
      >
        <WorkflowExplorer3D systemInfo={systemInfo} />
      </SectionPanel>

      {/* ── Reference Data, Models/Engines & Formulas Used for Reports ────── */}
      <SectionPanel
        icon={Activity}
        title="Engines, Curated Data & Scoring Rules Used to Build Your Report"
        subtitle="Every answer shown in the Analyst Portal comes from these exact libraries, thresholds, and reference datasets"
        style={{ marginBottom: '1.25rem' }}
      >
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 260px), 1fr))', gap: '1rem' }}>
          <div style={{ padding: '1rem', borderRadius: 12, border: '1px solid var(--color-border)', background: 'var(--color-card-subtle-bg)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: '#3b82f6', fontWeight: 700, fontSize: '0.84rem' }}>
              <Cpu size={16} /> Model Engine Data &amp; Lists
            </div>
            <ul style={{ margin: '0.65rem 0 0', paddingLeft: '1.1rem', fontSize: '0.77rem', color: 'var(--color-text-muted)', lineHeight: 1.55, display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
              <li><strong style={{ color: 'var(--color-text)' }}>Engine:</strong> Python <code>pickletools.genops()</code>, <code>zipfile</code>, SafeTensors JSON header struct, ONNX raw protobuf parser, HDF5 magic signature check.</li>
              <li><strong style={{ color: 'var(--color-text)' }}>Reference Data:</strong> Built-in <code>DANGEROUS_CALLABLES</code> denylist (20 <code>os.system</code>, <code>eval</code>, <code>exec</code>, <code>subprocess</code>, <code>socket</code> pairs) + 14 <code>_SUSPICIOUS_STRINGS</code> signatures.</li>
              <li><strong style={{ color: 'var(--color-text)' }}>Formats:</strong> <code>.pkl</code>, <code>.pickle</code>, <code>.joblib</code>, <code>.pt</code>, <code>.pth</code>, <code>.h5</code>, <code>.onnx</code>, <code>.safetensors</code>, <code>.bin</code>.</li>
            </ul>
          </div>

          <div style={{ padding: '1rem', borderRadius: 12, border: '1px solid var(--color-border)', background: 'var(--color-card-subtle-bg)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: '#10b981', fontWeight: 700, fontSize: '0.84rem' }}>
              <Database size={16} /> Dataset Engine Data &amp; Thresholds
            </div>
            <ul style={{ margin: '0.65rem 0 0', paddingLeft: '1.1rem', fontSize: '0.77rem', color: 'var(--color-text-muted)', lineHeight: 1.55, display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
              <li><strong style={{ color: 'var(--color-text)' }}>Engine:</strong> Read-only <code>Pandas</code>, <code>NumPy</code>, and <code>PyArrow</code> schema/statistical profiling (no Python expression execution).</li>
              <li><strong style={{ color: 'var(--color-text)' }}>Heuristics &amp; Cutoffs:</strong> Duplicate rate <code>&gt; 30%</code> (<code>DATA-007</code>), Z-score outliers <code>&gt; 5.0σ</code> (<code>DATA-008</code>), class skew <code>&gt; 90%</code> (<code>DATA-009</code>), missing values <code>&gt; 50%</code> (<code>DATA-010</code>), formula prefixes <code>= + - @ |</code> (<code>DATA-015</code>).</li>
              <li><strong style={{ color: 'var(--color-text)' }}>Formats:</strong> <code>.csv</code>, <code>.json</code>, <code>.jsonl</code>, <code>.parquet</code>.</li>
            </ul>
          </div>

          <div style={{ padding: '1rem', borderRadius: 12, border: '1px solid var(--color-border)', background: 'var(--color-card-subtle-bg)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: '#8b5cf6', fontWeight: 700, fontSize: '0.84rem' }}>
              <PackageCheck size={16} /> Dependency DB &amp; Advisory Feeds
            </div>
            <ul style={{ margin: '0.65rem 0 0', paddingLeft: '1.1rem', fontSize: '0.77rem', color: 'var(--color-text-muted)', lineHeight: 1.55, display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
              <li><strong style={{ color: 'var(--color-text)' }}>Engine:</strong> Lexical <code>requirements.txt</code> / <code>pyproject.toml</code> parser using <code>packaging.Version</code> &amp; <code>SpecifierSet</code>.</li>
              <li><strong style={{ color: 'var(--color-text)' }}>Vulnerability Datasets:</strong> Bundled offline <code>vulnerable_packages.json</code> (curated CVEs for TensorFlow, Torch, Pillow, scikit-learn, NumPy) + live PyPI <code>api.osv.dev/v1/querybatch</code> when enabled.</li>
              <li><strong style={{ color: 'var(--color-text)' }}>Typosquatting Data:</strong> 21 curated <code>POPULAR_PACKAGES</code> misspelling baselines &amp; 11 malicious keyword patterns.</li>
            </ul>
          </div>

          <div style={{ padding: '1rem', borderRadius: 12, border: '1px solid var(--color-border)', background: 'var(--color-card-subtle-bg)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: '#f59e0b', fontWeight: 700, fontSize: '0.84rem' }}>
              <FileText size={16} /> Risk Engine &amp; Report Generators
            </div>
            <ul style={{ margin: '0.65rem 0 0', paddingLeft: '1.1rem', fontSize: '0.77rem', color: 'var(--color-text-muted)', lineHeight: 1.55, display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
              <li><strong style={{ color: 'var(--color-text)' }}>Point Formula:</strong> Sums every finding weight (<code>CRITICAL=10</code>, <code>HIGH=6</code>, <code>MEDIUM=3</code>, <code>LOW=1</code>, <code>INFO=0</code>) into an integer threat score.</li>
              <li><strong style={{ color: 'var(--color-text)' }}>Risk Bands:</strong> <code>LOW (0–4)</code>, <code>MEDIUM (5–14)</code>, <code>HIGH (15–29)</code>, <code>CRITICAL (≥30)</code> + policy-driven auto-quarantine.</li>
              <li><strong style={{ color: 'var(--color-text)' }}>Outputs Generated:</strong> <code>ReportLab</code> PDF report, JSON findings bundle, CycloneDX <code>1.6 / 1.5</code> ML-BOM, EU AI Act Articles 10–15 scorecard, and Ed25519 signature seal.</li>
            </ul>
          </div>
        </div>
      </SectionPanel>

      <SectionPanel icon={Terminal} title="Scanner Rule Families & Capabilities" noPadding style={{ marginBottom: '1.25rem' }}>
        <div style={{ overflowX: 'auto' }}>
          <table className="table">
            <thead>
              <tr><th>Rule Family</th><th>Artifact Scope</th><th>What Is Checked</th><th>Security Guarantee</th></tr>
            </thead>
            <tbody>
              <tr>
                <td className="font-mono" style={{ fontWeight: 700 }}>MODEL-001..012</td>
                <td>Models (<code>.pkl</code>, <code>.pt</code>, <code>.pth</code>, <code>.onnx</code>, <code>.safetensors</code>, <code>.h5</code>, <code>.bin</code>)</td>
                <td>Pickle opcodes (<code>GLOBAL</code> / <code>REDUCE</code>), <code>auto_map</code> HF hooks, SafeTensors JSON header, ONNX protobuf complexity</td>
                <td>Never calls <code>pickle.load()</code> or <code>torch.load()</code></td>
              </tr>
              <tr>
                <td className="font-mono" style={{ fontWeight: 700 }}>DATA-001..015</td>
                <td>Datasets (<code>.csv</code>, <code>.json</code>, <code>.jsonl</code>, <code>.parquet</code>)</td>
                <td>CSV formula injection (<code>=</code>, <code>+</code>, <code>-</code>, <code>@</code>, <code>|</code>), duplicate rates, missing values, Z-score <code>&gt; 5σ</code> outliers, class imbalance</td>
                <td>Statistical indicators requiring analyst verification</td>
              </tr>
              <tr>
                <td className="font-mono" style={{ fontWeight: 700 }}>DEP-001..007</td>
                <td>Manifests (<code>requirements.txt</code>, <code>pyproject.toml</code>)</td>
                <td>Unpinned / broad constraints, typosquatting heuristics against 21 popular libraries, known CVEs via bundled JSON &amp; OSV.dev</td>
                <td>Never executes <code>pip install</code> or package imports</td>
              </tr>
              <tr>
                <td className="font-mono" style={{ fontWeight: 700 }}>PROV / LIN</td>
                <td>All Artifacts</td>
                <td>SHA-256 baseline match, Ed25519 approval signatures, EU AI Act scorecard, CycloneDX 1.6 ML-BOM, upstream lineage</td>
                <td>Immutable quarantine isolation &amp; hash-chained audit trail</td>
              </tr>
            </tbody>
          </table>
        </div>
      </SectionPanel>

      <SectionPanel icon={Shield} title="Platform Stack & Academic Scope">
        <p style={{ fontSize: '0.82rem', color: 'var(--color-text-muted)', lineHeight: 1.55, margin: 0 }}>
          Built with React 19, Vite, Tailwind CSS, Recharts, Motion, FastAPI, SQLAlchemy 2.0, ReportLab, Pandas/NumPy, and Ed25519 cryptography. Static analysis cannot guarantee detection of all zero-day payloads; findings are heuristic and advisory-backed indicators designed to support security analysts and ML engineers.
        </p>
      </SectionPanel>
    </PageShell>
  );
}
