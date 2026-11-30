/**
 * AISecGuard — Interactive 3D Application Workflow & Data Provenance Explorer
 * Visualizes the live end-to-end static analysis workflow in interactive 3D depth layers
 * for Models, Datasets, and Dependencies, detailing exact parsers, reference data,
 * rules, risk scoring math, and report generation steps.
 */

import { useEffect, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  Activity,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Cpu,
  Database,
  FileCode,
  FileJson,
  FileText,
  Fingerprint,
  GitBranch,
  Layers,
  PackageCheck,
  Pause,
  Play,
  ShieldAlert,
  ShieldCheck,
  UploadCloud,
} from 'lucide-react';
import { TiltCard3D } from '../home/Motion3D';

const TRACKS = {
  MODEL: {
    id: 'MODEL',
    label: 'Model Scan',
    shortLabel: 'Models',
    icon: Cpu,
    accent: '#3b82f6',
    sampleArtifact: 'fraud_detector_v2.pkl / weights.pt / model.onnx / model.safetensors',
    engineName: 'ModelScanner (model_scanner.py)',
    referenceData: [
      'DANGEROUS_CALLABLES denylist (os.system, builtins.eval/exec, subprocess.Popen/run/call, socket.socket, __import__)',
      '_SUSPICIOUS_STRINGS byte patterns (import os, cmd.exe, /bin/sh, base64.b64decode, urllib.request)',
      'Header/spec validators: ZIP local structure, PyTorch magic, HDF5 8-byte magic, SafeTensors JSON header, ONNX protobuf fields',
    ],
    decisionLogic: 'Walks raw Pickle opcodes via Python pickletools.genops() and parses headers without ever calling pickle.load() or torch.load().',
    sampleOutput: 'MODEL-001 CRITICAL (10 pts): Unsafe global reference builtins.eval / os.system detected at opcode offset; auto-quarantine eligible.',
  },
  DATASET: {
    id: 'DATASET',
    label: 'Dataset Scan',
    shortLabel: 'Datasets',
    icon: Database,
    accent: '#10b981',
    sampleArtifact: 'training_corpus.csv / eval_prompts.jsonl / features.parquet',
    engineName: 'DatasetScanner (dataset_scanner/scanner.py)',
    referenceData: [
      'SUSPICIOUS_COL_PREFIXES & cell formula prefixes (=, +, -, @, |) for CSV/spreadsheet command injection (DATA-006 / DATA-015)',
      'DUPLICATE_RATE_THRESHOLD_PCT = 30.0% duplicate-row poisoning heuristic (DATA-007)',
      'OUTLIER_STD_THRESHOLD = 5.0 sigma Z-score numerical outlier rule (DATA-008)',
      'CLASS_IMBALANCE_THRESHOLD_PCT = 90.0% target dominance check (DATA-009) & HIGH_MISSING_THRESHOLD_PCT = 50.0% (DATA-010/011)',
    ],
    decisionLogic: 'Loads rows into Pandas DataFrames / NumPy / PyArrow read-only schemas — never evaluates strings as code or expressions.',
    sampleOutput: 'DATA-015 HIGH (6 pts) + DATA-008 MEDIUM (3 pts): Formula prefix "=cmd|..." in 3 cells + 5.4σ feature outlier -> Score 9 pts (MEDIUM).',
  },
  DEPENDENCY: {
    id: 'DEPENDENCY',
    label: 'Dependency Scan',
    shortLabel: 'Dependencies',
    icon: PackageCheck,
    accent: '#8b5cf6',
    sampleArtifact: 'requirements.txt / pyproject.toml',
    engineName: 'DependencyScanner (dependency_scanner/scanner.py)',
    referenceData: [
      'Bundled local reference DB: backend/app/data/vulnerable_packages.json (TensorFlow, Torch, Pillow, scikit-learn, NumPy CVEs)',
      'Optional live advisory query: https://api.osv.dev/v1/querybatch + /v1/vulns/{id} (CVSS v3 extraction, network-fault tolerant)',
      'POPULAR_PACKAGES typosquatting baseline (21 targeted AI/Python libs like numpy, torch, tensorflow, fastapi) + 11 SUSPICIOUS_NAME_KEYWORDS',
    ],
    decisionLogic: 'Tokenizes requirements & TOML specs via packaging.SpecifierSet / Version — never invokes pip install or imports packages.',
    sampleOutput: 'DEP-007 CRITICAL (10 pts): torch==2.5.1 matches CVE-2025-32434 (<2.6.0) + DEP-005 HIGH (6 pts): "tensroflow" typosquat -> Score 16 (HIGH).',
  },
};

const PIPELINE_STAGES = [
  {
    key: 'ingest',
    step: '01',
    short: 'Upload & Hash',
    title: 'Zero-Execution Ingestion & SHA-256 Digest',
    icon: UploadCloud,
    service: 'artifacts.py · utils/storage.py',
    whatHappens:
      'Uploaded files are streamed in chunks to isolated storage with strict extension & max-MB validation. A streaming SHA-256 hash is computed byte-by-byte without executing or unpacking code.',
    usesData: 'Extension allowlist (settings.ALLOWED_*_EXTENSIONS), policy max_upload_mb, SHA-256 cryptographic digest.',
    produces: 'Artifact database record + immutable SHA-256 fingerprint stored as ground truth.',
  },
  {
    key: 'provenance',
    step: '02',
    short: 'Provenance Check',
    title: 'Phase 1 · Integrity & Substitution Verification',
    icon: Fingerprint,
    service: 'scan_service.py · integrity_service.py',
    whatHappens:
      'Compares the live file hash against expected user-provided SHA-256 and historical ProvenanceBaseline records to catch tampered re-uploads or filename impersonation.',
    usesData: 'ProvenanceBaseline table + prior Artifact SHA-256 digests under the owner scope.',
    produces: 'PROV-001 / PROV-002 findings if bytes changed unexpectedly or substituted a known file.',
  },
  {
    key: 'analyze',
    step: '03',
    short: 'Static Engine',
    title: 'Phase 2 · Format-Specific Static Analyzer',
    icon: FileCode,
    service: 'ModelScanner / DatasetScanner / DependencyScanner',
    whatHappens:
      'ScanService routes the artifact by type to its specialized read-only static analyzer, inspecting byte opcodes, dataframe distributions, or manifest constraints.',
    usesData: 'Selected track rulebook, denylist opcodes, statistical thresholds, offline CVE JSON, or OSV.dev advisories.',
    produces: 'Structured Finding records (rule_id, severity, evidence string, remediation recommendation).',
  },
  {
    key: 'lineage',
    step: '04',
    short: 'Lineage & Policy',
    title: 'Phase 3 · Upstream DAG & Policy Evaluation',
    icon: GitBranch,
    service: 'lineage_service.py · policy_service.py',
    whatHappens:
      'Traverses parent nodes in the LineageRelation DAG (e.g., training dataset -> fine-tuned model -> dependency lockfile) to propagate upstream HIGH/CRITICAL risks and check dataset diffs.',
    usesData: 'LineageRelation directed acyclic graph + parent completed Scan risk levels + SecurityPolicy rules.',
    produces: 'LIN-001 / LIN-002 upstream risk inheritance findings & quarantine trigger readiness.',
  },
  {
    key: 'scoring',
    step: '05',
    short: 'Risk & Quarantine',
    title: 'Phase 4 · Deterministic Weighted Risk Engine',
    icon: Activity,
    service: 'risk_engine.py · quarantine_service.py',
    whatHappens:
      'Aggregates every finding’s deterministic severity weight into a transparent total score, assigns RiskLevel, and auto-quarantines the artifact if workspace policy demands containment.',
    usesData: 'Weights: CRITICAL=10, HIGH=6, MEDIUM=3, LOW=1, INFO=0. Thresholds: LOW 0–4, MEDIUM 5–14, HIGH 15–29, CRITICAL ≥30.',
    produces: 'Final Scan risk_score + risk_level + QuarantineEvent lock (blocking downloads & signing).',
  },
  {
    key: 'report',
    step: '06',
    short: 'Report & Signing',
    title: 'Reports, Compliance Scorecard & Ed25519 Approval',
    icon: FileText,
    service: 'reports.py · compliance_service.py · mlbom_service.py',
    whatHappens:
      'Compiles findings, evidence, lineage, EU AI Act Articles 10–15 readiness, and CycloneDX 1.6 ML-BOM metadata into downloadable reports. Low/Medium clean artifacts can be Ed25519-signed.',
    usesData: 'Persisted Scan + Findings + ProvenanceBaseline + Server Ed25519 Keyring + ActivityLog hash chain.',
    produces: 'ReportLab PDF Report, JSON Scan Export, CycloneDX 1.6/1.5 ML-BOM, EU AI Act Scorecard, Ed25519 Signature.',
  },
];

export default function WorkflowExplorer3D({ systemInfo = null }) {
  const reduceMotion = useReducedMotion();
  const [trackKey, setTrackKey] = useState('MODEL');
  const [stageIdx, setStageIdx] = useState(2);
  const [playing, setPlaying] = useState(true);

  useEffect(() => {
    if (!playing || reduceMotion) return undefined;
    const timer = window.setInterval(() => {
      setStageIdx((prev) => (prev + 1) % PIPELINE_STAGES.length);
    }, 3600);
    return () => window.clearInterval(timer);
  }, [playing, reduceMotion]);

  const track = TRACKS[trackKey];
  const stage = PIPELINE_STAGES[stageIdx];
  const TrackIcon = track.icon;
  const StageIcon = stage.icon;

  // Determine the 3D active layer emphasis (0: Input, 1: Reference Data & Engine, 2: Scoring & Outputs)
  const activeLayer = stageIdx <= 1 ? 0 : stageIdx <= 3 ? 1 : 2;

  const liveScanner = systemInfo?.scanners?.find((s) => s.artifact_type === trackKey);
  const osvOnline = systemInfo?.integrations?.osv?.enabled;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      {/* ── Top Control Bar: Artifact Track Selector + Playback Controls ── */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '0.75rem',
          padding: '0.85rem 1rem',
          borderRadius: 12,
          border: '1px solid var(--color-border)',
          background: 'var(--color-card-subtle-bg)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
          <span style={{ fontSize: '0.72rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--color-text-muted)', marginRight: '0.25rem' }}>
            Trace Pipeline For:
          </span>
          {Object.values(TRACKS).map((t) => {
            const Icon = t.icon;
            const active = trackKey === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  setTrackKey(t.id);
                  setStageIdx(2);
                }}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.45rem',
                  padding: '0.42rem 0.85rem',
                  borderRadius: 999,
                  border: `1px solid ${active ? t.accent : 'var(--color-border)'}`,
                  background: active ? `${t.accent}1f` : 'var(--color-surface)',
                  color: active ? t.accent : 'var(--color-text-muted)',
                  fontSize: '0.78rem',
                  fontWeight: active ? 700 : 600,
                  cursor: 'pointer',
                  transition: 'all 0.2s ease',
                }}
              >
                <Icon size={14} />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => {
              setPlaying(false);
              setStageIdx((prev) => (prev - 1 + PIPELINE_STAGES.length) % PIPELINE_STAGES.length);
            }}
            aria-label="Previous stage"
            style={{ padding: '0.35rem 0.55rem', fontSize: '0.76rem' }}
          >
            <ChevronLeft size={14} />
          </button>
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => setPlaying((p) => !p)}
            style={{ padding: '0.35rem 0.75rem', fontSize: '0.76rem' }}
          >
            {playing ? <Pause size={13} /> : <Play size={13} />}
            <span>{playing ? 'Pause 3D Flow' : 'Auto-Play 3D Flow'}</span>
          </button>
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => {
              setPlaying(false);
              setStageIdx((prev) => (prev + 1) % PIPELINE_STAGES.length);
            }}
            aria-label="Next stage"
            style={{ padding: '0.35rem 0.55rem', fontSize: '0.76rem' }}
          >
            <ChevronRight size={14} />
          </button>
        </div>
      </div>

      {/* ── Horizontal Interactive 6-Node Signal Flow Bar ── */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 155px), 1fr))',
          gap: '0.6rem',
        }}
      >
        {PIPELINE_STAGES.map((item, idx) => {
          const Icon = item.icon;
          const isCurrent = idx === stageIdx;
          const isDone = idx < stageIdx;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => {
                setStageIdx(idx);
                setPlaying(false);
              }}
              style={{
                position: 'relative',
                textAlign: 'left',
                padding: '0.75rem 0.85rem',
                borderRadius: 12,
                border: `1px solid ${isCurrent ? track.accent : isDone ? 'rgba(16,185,129,0.35)' : 'var(--color-border)'}`,
                background: isCurrent
                  ? `${track.accent}18`
                  : isDone
                    ? 'rgba(16, 185, 129, 0.06)'
                    : 'var(--color-surface)',
                cursor: 'pointer',
                transition: 'all 0.25s ease',
                transform: isCurrent ? 'translateY(-2px)' : 'none',
                boxShadow: isCurrent ? `0 8px 22px -10px ${track.accent}` : 'none',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
                <span
                  style={{
                    width: 26,
                    height: 26,
                    borderRadius: 8,
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    background: isCurrent ? track.accent : isDone ? '#10b981' : 'var(--color-card-subtle-bg)',
                    color: isCurrent || isDone ? '#fff' : 'var(--color-text-muted)',
                    fontSize: '0.75rem',
                  }}
                >
                  <Icon size={14} />
                </span>
                <span className="font-mono" style={{ fontSize: '0.68rem', fontWeight: 700, color: isCurrent ? track.accent : 'var(--color-text-muted)' }}>
                  {item.step}
                </span>
              </div>
              <div style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--color-text)' }}>{item.short}</div>
              {isCurrent && (
                <motion.div
                  layoutId="about-flow-indicator"
                  style={{
                    position: 'absolute',
                    left: 10,
                    right: 10,
                    bottom: 0,
                    height: 3,
                    borderRadius: 999,
                    background: track.accent,
                  }}
                  transition={{ type: 'spring', stiffness: 360, damping: 28 }}
                />
              )}
            </button>
          );
        })}
      </div>

      {/* ── Main Interactive 3D Workspace Split: Left = 3D Isometric Stack Visualization, Right = Exact Inspector ── */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 340px), 1fr))',
          gap: '1.25rem',
          alignItems: 'stretch',
        }}
      >
        {/* Left: True Perspective 3D Isometric Architecture Stack */}
        <TiltCard3D
          maxTilt={6}
          className="card"
          style={{
            padding: '1.35rem',
            background: 'var(--color-surface)',
            border: '1px solid var(--color-border)',
            overflow: 'hidden',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
          }}
        >
          <div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.75rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <Layers size={16} style={{ color: track.accent }} />
                <span style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--color-text)' }}>
                  Interactive 3D Execution & Data Stack
                </span>
              </div>
              <span className="font-mono" style={{ fontSize: '0.68rem', padding: '0.18rem 0.5rem', borderRadius: 999, background: `${track.accent}18`, color: track.accent, fontWeight: 700 }}>
                Hover to Tilt 3D
              </span>
            </div>
            <p style={{ fontSize: '0.74rem', color: 'var(--color-text-muted)', margin: '0 0 1rem 0' }}>
              Live packet pulse travels from isolated file bytes through AISecGuard’s curated rulebooks &amp; databases to produce auditable reports.
            </p>
          </div>

          {/* Isometric 3D Plane Stack */}
          <div
            style={{
              position: 'relative',
              perspective: 1100,
              padding: '0.65rem 0.4rem 0.9rem',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.85rem',
            }}
          >
            {[
              {
                layerIdx: 0,
                tag: 'LAYER 1 · INGESTION & DIGEST',
                title: 'Artifact Bytes + SHA-256 Sandbox',
                detail: liveScanner?.extensions?.length
                  ? `Supported: ${liveScanner.extensions.join(', ')}`
                  : track.sampleArtifact,
                icon: Fingerprint,
                color: '#0ea5e9',
              },
              {
                layerIdx: 1,
                tag: 'LAYER 2 · ENGINE & REFERENCE DATA',
                title: track.engineName,
                detail:
                  trackKey === 'DEPENDENCY'
                    ? `vulnerable_packages.json + ${osvOnline ? 'Live OSV.dev API' : 'Offline CVE mode'} + Popular Packages`
                    : trackKey === 'DATASET'
                      ? 'Pandas/NumPy stats (30% dup, 5σ Z-score, 90% skew, =+@-| formulas)'
                      : 'pickletools.genops() + DANGEROUS_CALLABLES + ZIP/ONNX/SafeTensors parsers',
                icon: TrackIcon,
                color: track.accent,
              },
              {
                layerIdx: 2,
                tag: 'LAYER 3 · SCORING, QUARANTINE & REPORTS',
                title: 'RiskEngine (Weights) -> PDF / JSON / ML-BOM',
                detail: 'CRITICAL=10 · HIGH=6 · MEDIUM=3 · LOW=1 -> EU AI Act + Ed25519 Sign',
                icon: FileJson,
                color: '#10b981',
              },
            ].map((layer) => {
              const LIcon = layer.icon;
              const isLit = activeLayer === layer.layerIdx;
              const isPassed = activeLayer > layer.layerIdx;

              return (
                <motion.div
                  key={layer.tag}
                  animate={
                    reduceMotion
                      ? undefined
                      : {
                          rotateX: isLit ? 4 : 11,
                          rotateY: isLit ? -3 : -7,
                          scale: isLit ? 1.02 : 0.97,
                          z: isLit ? 26 : 0,
                          y: isLit ? -2 : 0,
                        }
                  }
                  transition={{ type: 'spring', stiffness: 220, damping: 22 }}
                  onClick={() => {
                    setPlaying(false);
                    setStageIdx(layer.layerIdx === 0 ? 0 : layer.layerIdx === 1 ? 2 : 5);
                  }}
                  style={{
                    position: 'relative',
                    transformStyle: 'preserve-3d',
                    cursor: 'pointer',
                    padding: '0.85rem 1rem',
                    borderRadius: 14,
                    border: `1.5px solid ${isLit ? layer.color : isPassed ? 'rgba(16,185,129,0.4)' : 'var(--color-border)'}`,
                    background: isLit
                      ? `linear-gradient(135deg, ${layer.color}20 0%, var(--color-surface) 92%)`
                      : 'var(--color-card-subtle-bg)',
                    boxShadow: isLit
                      ? `0 18px 34px -14px ${layer.color}66, 0 0 0 1px ${layer.color}33 inset`
                      : '0 8px 18px -12px rgba(2, 6, 23, 0.35)',
                  }}
                >
                  {/* Animated scanning beam across the active 3D layer */}
                  {isLit && !reduceMotion && (
                    <motion.div
                      aria-hidden="true"
                      initial={{ x: '-100%' }}
                      animate={{ x: '200%' }}
                      transition={{ duration: 2.1, repeat: Infinity, ease: 'linear' }}
                      style={{
                        position: 'absolute',
                        top: 0,
                        bottom: 0,
                        width: '45%',
                        background: `linear-gradient(90deg, transparent, ${layer.color}26, transparent)`,
                        pointerEvents: 'none',
                      }}
                    />
                  )}

                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', position: 'relative' }}>
                    <div
                      style={{
                        width: 38,
                        height: 38,
                        borderRadius: 10,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        background: isLit ? layer.color : 'var(--color-surface)',
                        color: isLit ? '#fff' : layer.color,
                        border: `1px solid ${layer.color}44`,
                        flexShrink: 0,
                      }}
                    >
                      <LIcon size={18} />
                    </div>
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ fontSize: '0.66rem', fontWeight: 800, letterSpacing: '0.07em', color: layer.color }}>
                        {layer.tag}
                      </div>
                      <div style={{ fontSize: '0.84rem', fontWeight: 700, color: 'var(--color-text)', marginTop: 1 }}>
                        {layer.title}
                      </div>
                      <div style={{ fontSize: '0.73rem', color: 'var(--color-text-muted)', marginTop: 2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {layer.detail}
                      </div>
                    </div>
                    {isLit && (
                      <span
                        className="font-mono"
                        style={{
                          fontSize: '0.65rem',
                          fontWeight: 700,
                          color: layer.color,
                          padding: '0.15rem 0.45rem',
                          borderRadius: 6,
                          border: `1px solid ${layer.color}55`,
                          background: 'var(--color-surface)',
                        }}
                      >
                        ACTIVE
                      </span>
                    )}
                  </div>
                </motion.div>
              );
            })}
          </div>

          <div
            style={{
              marginTop: '0.4rem',
              padding: '0.6rem 0.85rem',
              borderRadius: 10,
              border: '1px dashed var(--color-border)',
              fontSize: '0.73rem',
              color: 'var(--color-text-muted)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '0.5rem',
            }}
          >
            <span>Zero-Execution Boundary Active</span>
            <span style={{ color: '#10b981', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
              <ShieldCheck size={13} /> Static Bytes Only
            </span>
          </div>
        </TiltCard3D>

        {/* Right: Step-by-Step Deep Explainer Card (Animated Transition per Step & Track) */}
        <div
          className="card"
          style={{
            padding: '1.35rem',
            border: '1px solid var(--color-border)',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            minHeight: 370,
          }}
        >
          <AnimatePresence mode="wait">
            <motion.div
              key={`${trackKey}-${stage.key}`}
              initial={reduceMotion ? false : { opacity: 0, y: 10, rotateX: 6 }}
              animate={{ opacity: 1, y: 0, rotateX: 0 }}
              exit={reduceMotion ? undefined : { opacity: 0, y: -8 }}
              transition={{ duration: 0.25 }}
              style={{ display: 'flex', flexDirection: 'column', gap: '0.95rem', flex: 1 }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem', flexWrap: 'wrap' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                  <div
                    style={{
                      width: 40,
                      height: 40,
                      borderRadius: 11,
                      background: track.accent,
                      color: '#fff',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      boxShadow: `0 10px 20px -8px ${track.accent}`,
                    }}
                  >
                    <StageIcon size={20} />
                  </div>
                  <div>
                    <div className="font-mono" style={{ fontSize: '0.7rem', fontWeight: 700, color: track.accent }}>
                      STEP {stage.step} OF 06 · {stage.service}
                    </div>
                    <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 800, color: 'var(--color-text)' }}>
                      {stage.title}
                    </h3>
                  </div>
                </div>
              </div>

              <p style={{ margin: 0, fontSize: '0.84rem', lineHeight: 1.58, color: 'var(--color-text)' }}>
                {stage.whatHappens}
              </p>

              {/* Dynamic Track-Specific Decision Box when in Step 03 or Summary */}
              <div
                style={{
                  padding: '0.85rem 0.95rem',
                  borderRadius: 10,
                  border: `1px solid ${track.accent}38`,
                  background: `${track.accent}0d`,
                }}
              >
                <div style={{ fontSize: '0.7rem', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.06em', color: track.accent, marginBottom: 5 }}>
                  {stage.key === 'analyze'
                    ? `${track.shortLabel} Reference Data & Checks Used`
                    : 'Models, Data & Rules Used at This Step'}
                </div>
                {stage.key === 'analyze' ? (
                  <ul style={{ margin: 0, paddingLeft: '1.1rem', fontSize: '0.77rem', color: 'var(--color-text)', lineHeight: 1.52, display: 'flex', flexDirection: 'column', gap: '0.3rem' }}>
                    {track.referenceData.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                ) : (
                  <div style={{ fontSize: '0.78rem', color: 'var(--color-text)', lineHeight: 1.5 }}>
                    {stage.usesData}
                  </div>
                )}
              </div>

              {/* Produced Artifact / Answer Preview */}
              <div
                style={{
                  marginTop: 'auto',
                  padding: '0.8rem 0.95rem',
                  borderRadius: 10,
                  border: '1px solid var(--color-border)',
                  background: 'var(--color-card-subtle-bg)',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.7rem', fontWeight: 800, textTransform: 'uppercase', color: '#10b981', marginBottom: 4 }}>
                  <ArrowRight size={13} /> Output Passed Forward / Reported
                </div>
                <div className="font-mono" style={{ fontSize: '0.75rem', color: 'var(--color-text)', lineHeight: 1.48 }}>
                  {stage.key === 'analyze' || stage.key === 'scoring'
                    ? track.sampleOutput
                    : stage.produces}
                </div>
              </div>
            </motion.div>
          </AnimatePresence>
        </div>
      </div>

      {/* ── Explicit Transparency Notice ── */}
      <div
        style={{
          padding: '0.9rem 1.05rem',
          borderRadius: 12,
          border: '1px solid rgba(245, 158, 11, 0.35)',
          background: 'rgba(245, 158, 11, 0.08)',
          display: 'flex',
          alignItems: 'flex-start',
          gap: '0.7rem',
        }}
      >
        <ShieldAlert size={18} style={{ color: '#f59e0b', flexShrink: 0, marginTop: 2 }} />
        <div style={{ fontSize: '0.79rem', color: 'var(--color-text)', lineHeight: 1.55 }}>
          <strong>How AISecGuard Produces Answers (Deterministic Transparency):</strong> AISecGuard does{' '}
          <strong>not</strong> run opaque black-box ML classifiers to judge uploads. Every score and PDF/JSON/ML-BOM
          report is deterministically derived from inspectable pickle opcode denylists, structural file parsers, Pandas/NumPy
          anomaly thresholds, curated CVE advisories (<code>vulnerable_packages.json</code> + optional <code>OSV.dev</code>),
          and exact weighted severity points (<code>CRITICAL=10, HIGH=6, MEDIUM=3, LOW=1</code>).
        </div>
      </div>
    </div>
  );
}
