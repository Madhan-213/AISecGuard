/**
 * AISecGuard — Animated 3D Spatial Homepage
 *
 * Features:
 * - Interactive 3D particle squircle-torus centerpiece (Light-first Arctic-Cobalt 3D theme)
 * - Full-page scroll-reactive 3D wireframe backdrop + GPU-smooth kinetic marquee ribbon
 * - Varied asymmetric layouts: sticky split showcases, stepped 3D architecture staircase,
 *   elevated bento scanner deck, vertical-to-3D pipeline stage, and cursor-tracked TiltCard3D cards
 * - Uses strictly existing AISecGuard technical content & metrics
 */

import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { MotionConfig, animate, motion, useInView, useReducedMotion } from 'motion/react';
import {
  Activity, AlertTriangle, ArrowDown, ArrowRight, ArrowUpRight, Ban, Bug, ChevronDown,
  Database, ExternalLink, EyeOff, FileJson, FileSearch, FileText, GitBranch, Hash, Lock,
  Package, Server, Shield, ShieldCheck, Skull, Sparkles,
} from 'lucide-react';

import { useAuth } from '../context/AuthContext';
import { useTheme } from '../hooks/useTheme';
import HomeNav from '../components/home/HomeNav';
import Hero3DTorusCanvas from '../components/home/Hero3DTorusCanvas';
import Spatial3DBackdrop from '../components/home/Spatial3DBackdrop';
import { ScrollDepth3D, SecurityMarquee, TiltCard3D } from '../components/home/Motion3D';
import HeroScanConsole from '../components/home/HeroScanConsole';
import PipelineFlow from '../components/home/PipelineFlow';
import RiskCalculator from '../components/home/RiskCalculator';
import Faq from '../components/home/Faq';
import { Reveal, Section, SectionHeader, SeverityBadge } from '../components/home/ui';
import { TONES } from '../components/home/tokens';
import { FORMAT_COUNT, MAX_UPLOAD_MB, RULE_COUNT, SCANNERS } from '../components/home/homeData';

const API_BASE = import.meta.env.VITE_API_BASE_URL || '';

// Existing format & safety items formatted for the kinetic marquee ribbon
const MARQUEE_ITEMS = [
  { code: 'MODEL-002', label: 'Pickle Opcode Disassembly (.pkl / .pt)' },
  { code: 'SafeTensors', label: 'Zero-Deserialization Header Inspection' },
  { code: 'DATA-007', label: 'Statistical Dataset Poisoning & Z-Score Checks' },
  { code: 'DEP-005', label: 'Typosquatting & CVE Dependency Auditing' },
  { code: 'PROV-001', label: 'SHA-256 Integrity Fingerprinting' },
  { code: 'Ed25519', label: 'Cryptographic Provenance Signing' },
  { code: 'QUARANTINE', label: 'Policy-Driven File Isolation Audit' },
];

// ---------------------------------------------------------------------------
// Reference-inspired 5-star Security Verification Laurel Badge
// ---------------------------------------------------------------------------

function SecurityLaurelBadge({ theme }) {
  const isDark = theme === 'dark';
  const leafColor = isDark ? '#38bdf8' : '#0284c7';
  const textColor = isDark ? '#7dd3fc' : '#0369a1';
  const subColor = isDark ? '#94a3b8' : '#475569';

  return (
    <div
      className="inline-flex items-center gap-2.5 select-none"
      aria-label="Static Analysis AI Security Framework"
    >
      <svg width="24" height="54" viewBox="0 0 28 64" fill="none" aria-hidden="true" style={{ color: leafColor }}>
        <path
          d="M22 58C11 50 6 38 7 24C8 14 13 7 19 4C16 11 14 19 15 28C16 39 20 49 25 56L22 58Z"
          fill="currentColor"
          opacity="0.25"
        />
        <path d="M18 54C10 47 7 37 8 24C9 15 13 9 18 5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        <ellipse cx="11" cy="14" rx="4.5" ry="2.2" transform="rotate(-35 11 14)" fill="currentColor" opacity="0.85" />
        <ellipse cx="8" cy="23" rx="5" ry="2.3" transform="rotate(-20 8 23)" fill="currentColor" opacity="0.9" />
        <ellipse cx="7.5" cy="33" rx="5" ry="2.3" transform="rotate(-5 7.5 33)" fill="currentColor" opacity="0.9" />
        <ellipse cx="9.5" cy="43" rx="4.8" ry="2.2" transform="rotate(15 9.5 43)" fill="currentColor" opacity="0.85" />
        <ellipse cx="14" cy="51" rx="4.5" ry="2" transform="rotate(35 14 51)" fill="currentColor" opacity="0.8" />
      </svg>

      <div className="text-center leading-tight">
        <div className="flex items-center justify-center gap-0.5 mb-1" aria-hidden="true">
          {[0, 1, 2, 3, 4].map((i) => (
            <svg key={i} width="11" height="11" viewBox="0 0 24 24" fill="#f59e0b">
              <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" />
            </svg>
          ))}
        </div>
        <div style={{ color: textColor }} className="text-[12px] font-bold tracking-tight">
          STATIC ANALYSIS
        </div>
        <div style={{ color: subColor }} className="text-[10px] font-mono tracking-[0.14em] mt-0.5">
          AI SECURITY FRAMEWORK
        </div>
      </div>

      <svg width="24" height="54" viewBox="0 0 28 64" fill="none" aria-hidden="true" style={{ color: leafColor, transform: 'scaleX(-1)' }}>
        <path
          d="M22 58C11 50 6 38 7 24C8 14 13 7 19 4C16 11 14 19 15 28C16 39 20 49 25 56L22 58Z"
          fill="currentColor"
          opacity="0.25"
        />
        <path d="M18 54C10 47 7 37 8 24C9 15 13 9 18 5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        <ellipse cx="11" cy="14" rx="4.5" ry="2.2" transform="rotate(-35 11 14)" fill="currentColor" opacity="0.85" />
        <ellipse cx="8" cy="23" rx="5" ry="2.3" transform="rotate(-20 8 23)" fill="currentColor" opacity="0.9" />
        <ellipse cx="7.5" cy="33" rx="5" ry="2.3" transform="rotate(-5 7.5 33)" fill="currentColor" opacity="0.9" />
        <ellipse cx="9.5" cy="43" rx="4.8" ry="2.2" transform="rotate(15 9.5 43)" fill="currentColor" opacity="0.85" />
        <ellipse cx="14" cy="51" rx="4.5" ry="2" transform="rotate(35 14 51)" fill="currentColor" opacity="0.8" />
      </svg>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Small pieces (existing copy preserved)
// ---------------------------------------------------------------------------

function AnimatedStat({ value, suffix = '', label }) {
  const ref = useRef(null);
  const inView = useInView(ref, { once: true, amount: 0.5 });
  const reduce = useReducedMotion();
  const [display, setDisplay] = useState(0);

  useEffect(() => {
    if (!inView || reduce) return undefined;
    const controls = animate(0, value, {
      duration: 1.2,
      ease: [0.16, 1, 0.3, 1],
      onUpdate: (v) => setDisplay(Math.round(v)),
    });
    return () => controls.stop();
  }, [inView, reduce, value]);

  return (
    <div ref={ref} className="text-center px-3 py-2.5">
      <div
        className="text-3xl sm:text-4xl font-extrabold tracking-tight tabular-nums bg-clip-text text-transparent"
        style={{ backgroundImage: 'linear-gradient(135deg, var(--hp-violet) 0%, var(--hp-blue) 52%, var(--hp-accent) 100%)' }}
      >
        {reduce && inView ? value : display}{suffix}
      </div>
      <div className="mt-1 text-xs font-medium text-hp-muted">{label}</div>
    </div>
  );
}

const THREATS = [
  {
    icon: Skull,
    title: 'Booby-trapped model files',
    attack: 'A pickle checkpoint can run os.system the moment someone calls pickle.load or torch.load.',
    caught: ['MODEL-002', 'Dangerous callable found in opcodes — without loading the file.'],
  },
  {
    icon: Bug,
    title: 'Poisoned training data',
    attack: 'Injected duplicate rows and extreme values quietly bias a model toward an attacker’s goal.',
    caught: ['DATA-007', 'Duplicate concentration, outliers and label skew are flagged.'],
  },
  {
    icon: Package,
    title: 'Typosquatted packages',
    attack: '“reqeusts” instead of “requests” installs someone else’s code on every build.',
    caught: ['DEP-005', 'Near-miss names of popular packages are reported.'],
  },
];

const LAYERS = [
  { icon: Server, title: 'API Layer', tone: 'teal', items: ['FastAPI REST endpoints', 'JWT authentication', 'Extension & size validation', 'Upload storage'] },
  { icon: GitBranch, title: 'Scanner Layer', tone: 'blue', items: ['Scanner registry by artifact type', 'Model · Dataset · Dependency', 'One Finding interface', 'Provenance check'] },
  { icon: Activity, title: 'Risk Engine', tone: 'violet', items: ['Severity weighting', 'Score aggregation', 'Risk level overrides', 'Plain-language explanation'] },
  { icon: Database, title: 'Data Layer', tone: 'teal', items: ['SQLAlchemy ORM', 'Alembic migrations', 'Scan & finding history', 'Quarantine audit log'] },
];

const GUARANTEES = [
  { icon: EyeOff, title: 'Never deserializes', text: 'No pickle.load, torch.load or eval on anything you upload.' },
  { icon: Ban, title: 'Never installs', text: 'Dependency files are read as text. No pip, no imports, no network.' },
  { icon: Hash, title: 'Fingerprints everything', text: 'Every artifact gets a SHA-256 hash for tamper checks.' },
  { icon: Lock, title: 'Quarantine with audit', text: 'Blocking an artifact records who did it, when and why.' },
];

function ScannerCard({ scanner, delay, elevated = false }) {
  const tone = TONES[scanner.tone];
  const Icon = scanner.icon;
  return (
    <Reveal delay={delay} className={`h-full ${elevated ? 'lg:-translate-y-5' : ''}`}>
      <TiltCard3D maxTilt={7} className="hp-card h-full overflow-hidden flex flex-col">
        <div
          className="h-[3px] w-full shrink-0"
          style={{ background: 'linear-gradient(90deg, #4f46e5 0%, #2563eb 55%, #0ea5e9 100%)' }}
        />
        <div className="p-6 sm:p-7 flex flex-col flex-1">
          <div className="flex items-start justify-between gap-3 mb-5">
            <span
              className={`p-3 rounded-xl border ${tone.bg} ${tone.border} ${tone.text}`}
              style={{ transform: 'translateZ(18px)' }}
            >
              <Icon size={22} />
            </span>
            <span className={`px-2.5 py-1 rounded-md border text-[11px] font-mono font-semibold ${tone.bg} ${tone.border} ${tone.text}`}>
              {scanner.badge}
            </span>
          </div>
          <h3 className="text-xl font-bold text-hp-fg mb-2">{scanner.title}</h3>
          <p className="text-sm text-hp-muted leading-relaxed mb-5">{scanner.summary}</p>

          <div className="text-[11px] font-semibold uppercase tracking-wider text-hp-faint mb-2">Formats</div>
          <div className="flex flex-wrap gap-1.5 mb-5">
            {scanner.formats.map((f) => (
              <span key={f} className="px-2 py-0.5 rounded-md bg-hp-inset border border-hp-line text-xs font-mono text-hp-muted">{f}</span>
            ))}
          </div>

          <div className="text-[11px] font-semibold uppercase tracking-wider text-hp-faint mb-2">Example rules</div>
          <ul className="space-y-1.5 mt-auto">
            {scanner.rules.map(([id, label]) => (
              <li key={id} className="flex items-baseline gap-2 text-sm">
                <span className={`font-mono text-[11px] shrink-0 ${tone.text}`}>{id}</span>
                <span className="text-hp-muted">{label}</span>
              </li>
            ))}
          </ul>
        </div>
      </TiltCard3D>
    </Reveal>
  );
}

function SampleReport() {
  const findings = [
    {
      rule: 'MODEL-002', severity: 'CRITICAL', title: 'Suspicious module/callable references found in pickle opcodes',
      evidence: 'Suspicious GLOBAL references found:\n  - os.system',
      fix: 'Do not deserialize this artifact. Investigate its origin and quarantine it.',
    },
    {
      rule: 'MODEL-001', severity: 'HIGH', title: 'Pickle-based serialization detected',
      evidence: 'File extension: .pkl',
      fix: 'Prefer SafeTensors or ONNX. Only load pickles from trusted sources in isolation.',
    },
    {
      rule: 'PROV-001', severity: 'INFORMATIONAL', title: 'Provenance recorded',
      evidence: 'sha256 recorded as the trusted baseline for this artifact.',
      fix: 'Future uploads with a different hash will be flagged.',
    },
  ];
  const [open, setOpen] = useState(0);

  return (
    <TiltCard3D maxTilt={4} className="hp-card overflow-hidden">
      <div
        className="h-[3px] w-full"
        style={{ background: 'linear-gradient(90deg, #4f46e5 0%, #2563eb 50%, #0ea5e9 100%)' }}
      />
      <div className="px-5 sm:px-6 py-4 border-b border-hp-line flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <span className="p-2 rounded-lg bg-hp-inset border border-hp-line text-hp-accent"><FileSearch size={16} /></span>
          <div className="min-w-0">
            <div className="text-sm font-semibold text-hp-fg truncate">resnet_classifier.pkl</div>
            <div className="text-xs font-mono text-hp-faint truncate">MODEL · 48 KB · ModelScanner</div>
          </div>
        </div>
        <div className="flex items-center gap-4">
          <span className="px-2.5 py-1 rounded-full text-[11px] font-semibold border text-hp-low bg-hp-low/10 border-hp-low/30">COMPLETED</span>
          <div className="text-right">
            <div className="text-2xl font-bold text-hp-high tabular-nums">16</div>
            <div className="text-[11px] text-hp-faint">Risk score · HIGH</div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-5 border-b border-hp-line text-center">
        {[['Critical', 1, 'text-hp-crit'], ['High', 1, 'text-hp-high'], ['Medium', 0, 'text-hp-med'], ['Low', 0, 'text-hp-low'], ['Info', 1, 'text-hp-info']].map(([label, n, color]) => (
          <div key={label} className="py-3 border-r border-hp-line last:border-r-0">
            <div className={`text-xl font-bold tabular-nums ${color}`}>{n}</div>
            <div className="text-[11px] text-hp-faint">{label}</div>
          </div>
        ))}
      </div>

      <div className="p-4 sm:p-5 space-y-2.5">
        {findings.map((f, i) => (
          <div key={f.rule} className="rounded-xl border border-hp-line bg-hp-inset/60">
            <button
              type="button"
              onClick={() => setOpen(open === i ? -1 : i)}
              aria-expanded={open === i}
              className="w-full flex items-start gap-3 p-3.5 text-left cursor-pointer"
            >
              <SeverityBadge level={f.severity} className="shrink-0 mt-0.5" />
              <span className="min-w-0 flex-1">
                <span className="block text-[11px] font-mono text-hp-faint">{f.rule}</span>
                <span className="block text-sm font-semibold text-hp-fg">{f.title}</span>
              </span>
              <motion.span animate={{ rotate: open === i ? 180 : 0 }} className="shrink-0 text-hp-faint mt-1">
                <ChevronDown size={16} />
              </motion.span>
            </button>
            <motion.div
              initial={false}
              animate={{ height: open === i ? 'auto' : 0, opacity: open === i ? 1 : 0 }}
              transition={{ duration: 0.25 }}
              className="overflow-hidden"
            >
              <div className="px-3.5 pb-4 grid sm:grid-cols-2 gap-3 text-xs">
                <div>
                  <div className="font-semibold text-hp-faint uppercase tracking-wider text-[10px] mb-1">Evidence</div>
                  <pre className="whitespace-pre-wrap font-mono text-hp-muted bg-hp-surface border border-hp-line rounded-lg p-2.5">{f.evidence}</pre>
                </div>
                <div>
                  <div className="font-semibold text-hp-faint uppercase tracking-wider text-[10px] mb-1">Recommendation</div>
                  <p className="text-hp-muted leading-relaxed">{f.fix}</p>
                </div>
              </div>
            </motion.div>
          </div>
        ))}
      </div>

      <div className="px-5 sm:px-6 py-3.5 border-t border-hp-line bg-hp-inset flex flex-wrap items-center justify-between gap-3 text-xs">
        <span className="text-hp-faint italic">Illustrative example — real results come from your uploads.</span>
        <span className="flex items-center gap-2 text-hp-muted">
          <span className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-hp-line bg-hp-surface"><FileJson size={12} /> JSON</span>
          <span className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-hp-line bg-hp-surface"><FileText size={12} /> PDF</span>
          <span className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-hp-crit/30 text-hp-crit bg-hp-crit/10"><Lock size={12} /> Quarantine</span>
        </span>
      </div>
    </TiltCard3D>
  );
}

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------

export default function HomePage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { theme, toggleTheme, fading } = useTheme();
  const isDark = theme === 'dark';

  useEffect(() => {
    const previous = document.body.style.backgroundColor;
    document.body.style.backgroundColor = isDark ? '#050a18' : '#f4f7fc';
    return () => { document.body.style.backgroundColor = previous; };
  }, [isDark]);

  const handleStartScanning = () => navigate(user ? '/upload' : '/login');
  const scrollTo = (id) => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' });

  return (
    <MotionConfig reducedMotion="user">
      <div
        data-theme={theme}
        className={`hp ${fading ? 'hp-theme-fade' : ''} relative min-h-screen overflow-x-clip font-sans antialiased selection:bg-sky-500/20`}
      >
        {/* Scroll-Reactive Floating 3D Geometric Backdrop across the whole page */}
        <Spatial3DBackdrop theme={theme} />

        <HomeNav
          user={user}
          theme={theme}
          onToggleTheme={toggleTheme}
          onStart={handleStartScanning}
          onNavigate={navigate}
          onScrollTo={scrollTo}
        />

        {/* ============================== 1. 3D SPATIAL HERO — Reference Style ============================== */}
        <section
          id="hero"
          className="relative z-10 min-h-[100svh] flex flex-col overflow-hidden"
          style={{
            background: isDark
              ? 'radial-gradient(ellipse 100% 90% at 65% 50%, #071530 0%, #060d20 50%, #030812 100%)'
              : 'radial-gradient(ellipse 95% 85% at 60% 50%, #dbeafe 0%, #f0f7ff 55%, #ffffff 100%)',
          }}
        >
          {/* Background decorative layers */}
          <div className="absolute inset-0 pointer-events-none" aria-hidden="true">
            {/* Fine grid */}
            <div className="absolute inset-0 hp-grid-bg opacity-30" />

            {/* Left vertical guide line (reference) */}
            <div
              className="hidden lg:block absolute top-16 bottom-16 left-10 xl:left-16 w-px"
              style={{
                background: isDark
                  ? 'linear-gradient(to bottom, transparent, rgba(56,189,248,0.18) 20%, rgba(56,189,248,0.08) 80%, transparent)'
                  : 'linear-gradient(to bottom, transparent, rgba(37,99,235,0.14) 20%, rgba(37,99,235,0.05) 80%, transparent)',
              }}
            />

            {/* Deep blue ambient on right (behind ring) */}
            <div
              style={{
                position: 'absolute',
                top: '10%',
                right: '-5%',
                width: '55%',
                height: '70%',
                borderRadius: '50%',
                background: isDark
                  ? 'radial-gradient(ellipse, rgba(14,100,255,0.18) 0%, rgba(99,102,241,0.08) 55%, transparent 100%)'
                  : 'radial-gradient(ellipse, rgba(56,189,248,0.16) 0%, rgba(99,102,241,0.06) 55%, transparent 100%)',
                filter: 'blur(60px)',
              }}
            />

            {/* Purple ambient bottom-left */}
            <div
              style={{
                position: 'absolute',
                bottom: '-10%',
                left: '-5%',
                width: '45%',
                height: '50%',
                borderRadius: '50%',
                background: isDark ? 'rgba(99,60,241,0.10)' : 'rgba(99,102,241,0.08)',
                filter: 'blur(80px)',
              }}
            />

            {/* Top-right corner small dot cluster (reference detail) */}
            {isDark && (
              <div
                style={{
                  position: 'absolute',
                  top: '8%',
                  right: '4%',
                  width: '1px',
                  height: '1px',
                  boxShadow: '0 0 0 1px rgba(56,189,248,0.4), 20px 15px 0 1px rgba(56,189,248,0.25), -12px 28px 0 1px rgba(56,189,248,0.2), 32px 35px 0 1px rgba(56,189,248,0.15)',
                }}
              />
            )}
          </div>

          {/* 3D Particle Ring — fills entire hero, positioned right-of-center via canvas logic */}
          <Hero3DTorusCanvas theme={theme} />

          {/* ── Hero content: bottom-left text + bottom-right badge ── */}
          <div className="relative z-10 flex-1 flex flex-col justify-end max-w-7xl mx-auto w-full px-6 sm:px-8 lg:px-10 pb-10 sm:pb-12 pt-24">

            <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-10">

              {/* LEFT: Headline block */}
              <div className="max-w-[520px]">
                {/* Eyebrow chip */}
                <motion.div
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.4 }}
                  className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full border backdrop-blur-sm mb-5"
                  style={{
                    borderColor: isDark ? 'rgba(56,189,248,0.3)' : 'rgba(37,99,235,0.3)',
                    background: isDark ? 'rgba(14,165,233,0.1)' : 'rgba(37,99,235,0.08)',
                    color: isDark ? '#7dd3fc' : '#1d4ed8',
                  }}
                >
                  <Sparkles size={11} />
                  <span className="text-[11px] font-semibold tracking-wide">AI SUPPLY CHAIN SECURITY PLATFORM</span>
                </motion.div>

                {/* Main headline — matches reference "Vision & execution" style */}
                <motion.h1
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.6, delay: 0.07, ease: [0.16, 1, 0.3, 1] }}
                  className="font-extrabold tracking-tight leading-[1.06] mb-3"
                  style={{ fontSize: 'clamp(2.4rem, 5vw, 3.75rem)' }}
                >
                  <span
                    className="bg-clip-text text-transparent"
                    style={{
                      backgroundImage: isDark
                        ? 'linear-gradient(100deg, #818cf8 0%, #38bdf8 60%, #22d3ee 100%)'
                        : 'linear-gradient(100deg, #4f46e5 0%, #2563eb 55%, #0891b2 100%)',
                    }}
                  >
                    Secure Your AI
                  </span>
                  <br />
                  <span className="text-hp-fg">Supply Chain.</span>
                </motion.h1>

                {/* Subhead — reference "Coded aesthetics, brought to life" style */}
                <motion.p
                  initial={{ opacity: 0, y: 14 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.55, delay: 0.13, ease: [0.16, 1, 0.3, 1] }}
                  className="text-xl sm:text-2xl font-medium tracking-tight mb-4"
                  style={{ color: isDark ? 'rgba(255,255,255,0.65)' : 'rgba(15,23,42,0.6)' }}
                >
                  Automated Security Analysis for AI &amp; ML Systems
                </motion.p>

                {/* Body copy */}
                <motion.p
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.55, delay: 0.19, ease: [0.16, 1, 0.3, 1] }}
                  className="text-sm sm:text-[15px] leading-relaxed mb-7 max-w-[420px]"
                  style={{ color: isDark ? 'rgba(148,163,184,0.9)' : 'rgba(71,85,105,0.9)' }}
                >
                  AISecGuard helps identify potential security risks in AI models, training datasets and software
                  dependencies through automated static scanning, integrity verification and supply-chain analysis —
                  without executing uploaded artifacts.
                </motion.p>

                {/* CTA row */}
                <motion.div
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.55, delay: 0.25, ease: [0.16, 1, 0.3, 1] }}
                  className="flex flex-wrap items-center gap-3"
                >
                  <button
                    type="button"
                    id="hero-btn-start-scanning"
                    onClick={handleStartScanning}
                    className="group inline-flex items-center justify-center gap-2 px-7 py-3 rounded-full text-white text-sm font-bold transition-all cursor-pointer hover:-translate-y-0.5 active:translate-y-0"
                    style={{
                      background: 'linear-gradient(135deg, #0ea5e9 0%, #2563eb 100%)',
                      boxShadow: isDark
                        ? '0 8px 28px -4px rgba(14,165,233,0.55)'
                        : '0 6px 20px -4px rgba(37,99,235,0.45)',
                    }}
                  >
                    <span>Start Security Scan</span>
                    <ArrowUpRight size={16} className="transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                  </button>

                  <button
                    type="button"
                    id="hero-btn-see-demo"
                    onClick={() => scrollTo('live-console')}
                    className="inline-flex items-center justify-center gap-1.5 px-5 py-3 rounded-full border text-sm font-semibold transition-colors cursor-pointer"
                    style={{
                      borderColor: isDark ? 'rgba(255,255,255,0.15)' : 'rgba(15,23,42,0.18)',
                      background: isDark ? 'rgba(255,255,255,0.05)' : 'rgba(255,255,255,0.75)',
                      color: isDark ? 'rgba(255,255,255,0.75)' : 'rgba(15,23,42,0.75)',
                      backdropFilter: 'blur(8px)',
                    }}
                  >
                    <span>Explore Platform</span>
                    <ArrowDown size={14} />
                  </button>
                </motion.div>
              </div>

              {/* RIGHT: Award badge (reference bottom-right) */}
              <motion.div
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.6, delay: 0.3 }}
                className="self-end lg:self-end"
              >
                <SecurityLaurelBadge theme={theme} />
              </motion.div>
            </div>

            {/* SCROLL indicator — reference center-bottom */}
            <div className="flex justify-center mt-8 lg:mt-10">
              <button
                type="button"
                onClick={() => scrollTo('live-console')}
                className="group inline-flex flex-col items-center gap-2 cursor-pointer"
              >
                <motion.span
                  className="text-[9.5px] font-bold uppercase tracking-[0.32em]"
                  style={{ color: isDark ? 'rgba(148,163,184,0.5)' : 'rgba(100,116,139,0.6)' }}
                  animate={{ opacity: [0.5, 1, 0.5] }}
                  transition={{ duration: 2.4, repeat: Infinity, ease: 'easeInOut' }}
                >
                  scroll
                </motion.span>
                <motion.span
                  className="w-px h-5 rounded-full"
                  style={{ background: isDark ? 'linear-gradient(to bottom, rgba(14,165,233,0.7), transparent)' : 'linear-gradient(to bottom, rgba(37,99,235,0.5), transparent)' }}
                  animate={{ scaleY: [1, 0.5, 1], opacity: [0.7, 1, 0.7] }}
                  transition={{ duration: 1.8, repeat: Infinity, ease: 'easeInOut' }}
                />
              </button>
            </div>
          </div>
        </section>

        {/* ============================== 2. KINETIC HORIZONTAL MARQUEE ============================== */}
        <div className="relative z-10">
          <SecurityMarquee items={MARQUEE_ITEMS} />
        </div>

        {/* ============================== 3. BENTO + 3D LIVE SCAN CONSOLE ============================== */}
        <Section id="live-console" className="z-10">
          <div className="grid lg:grid-cols-[1fr_1.15fr] gap-10 lg:gap-14 items-center">
            <div>
              <SectionHeader align="left" eyebrow="About" title="Protecting the AI Development Lifecycle" tone="blue">
                AI systems depend on multiple components, including training datasets, machine learning models and
                third-party software packages. If any component is compromised, it can introduce security risks into
                the entire AI development process.
                <span className="block mt-3">
                  AISecGuard provides a centralized platform to inspect these components, identify potential
                  vulnerabilities and improve visibility into AI supply-chain security.
                </span>
              </SectionHeader>

              {/* Staggered Asymmetric 2x2 Bento Guarantee Grid */}
              <div className="grid sm:grid-cols-2 gap-4 mt-2 pb-4">
                {[
                  { icon: Lock, text: 'Zero Code Execution', sub: 'Static analysis only', offset: false },
                  { icon: Hash, text: 'SHA-256 Integrity', sub: 'Tamper fingerprinting', offset: true },
                  { icon: FileSearch, text: 'Structured Findings', sub: 'Evidence + fixes', offset: false },
                  { icon: ShieldCheck, text: 'Quarantine Audit', sub: 'Role-gated isolation', offset: true },
                ].map(({ icon: Icon, text, sub, offset }) => (
                  <TiltCard3D
                    key={text}
                    maxTilt={8}
                    className={`hp-card p-4 flex items-start gap-3 ${offset ? 'sm:translate-y-4' : ''}`}
                  >
                    <span
                      className="p-2.5 rounded-xl bg-hp-accent/10 border border-hp-accent/25 shrink-0"
                      style={{ color: isDark ? '#38bdf8' : '#0284c7', transform: 'translateZ(16px)' }}
                    >
                      <Icon size={16} />
                    </span>
                    <div>
                      <div className="text-sm font-bold text-hp-fg">{text}</div>
                      <div className="text-xs text-hp-muted mt-0.5">{sub}</div>
                    </div>
                  </TiltCard3D>
                ))}
              </div>
            </div>

            <ScrollDepth3D offsetY={44}>
              <TiltCard3D maxTilt={4}>
                <HeroScanConsole />
              </TiltCard3D>
            </ScrollDepth3D>
          </div>
        </Section>

        {/* ============================== 4. STICKY EDITORIAL THREATS SHOWCASE ============================== */}
        <Section id="threats" alt className="z-10">
          <div className="grid lg:grid-cols-[0.85fr_1.15fr] gap-10 lg:gap-14 items-start">
            {/* Left Pinned Sticky Panel */}
            <div className="lg:sticky lg:top-28">
              <SectionHeader align="left" eyebrow="The problem" title="AI artifacts are code you didn’t write" tone="violet">
                Models, datasets and packages are pulled from hubs and registries every day. Each can carry an attack
                that ordinary code scanners never look at.
              </SectionHeader>
              <div className="inline-flex items-center gap-2.5 px-4 py-2 rounded-full border border-hp-line bg-hp-surface/80 text-xs font-medium text-hp-muted">
                <span className="w-2 h-2 rounded-full bg-hp-crit animate-pulse" />
                <span>Three distinct supply chain attack vectors</span>
              </div>
            </div>

            {/* Right Scrolling Horizontal 3D Deck */}
            <div className="space-y-5">
              {THREATS.map(({ icon: Icon, title, attack, caught }, i) => (
                <ScrollDepth3D key={title} offsetY={30 + i * 8}>
                  <TiltCard3D maxTilt={6} className="hp-card overflow-hidden">
                    <div
                      className="h-[3px] w-full"
                      style={{ background: 'linear-gradient(90deg, #4f46e5 0%, #2563eb 55%, #0ea5e9 100%)' }}
                    />
                    <div className="p-6 sm:p-7 flex flex-col sm:flex-row sm:items-start gap-5">
                      <span
                        className="w-12 h-12 shrink-0 inline-flex items-center justify-center rounded-2xl bg-hp-crit/10 border border-hp-crit/25 text-hp-crit"
                        style={{ transform: 'translateZ(20px)' }}
                      >
                        <Icon size={20} />
                      </span>
                      <div className="flex-1 min-w-0">
                        <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                          <h3 className="text-lg font-bold text-hp-fg">{title}</h3>
                          <span className="font-mono text-[11px] font-bold px-2.5 py-0.5 rounded-full border border-sky-500/25 bg-sky-500/10 text-hp-accent">
                            {caught[0]}
                          </span>
                        </div>
                        <p className="text-sm text-hp-muted leading-relaxed mb-4">{attack}</p>
                        <div className="pt-3.5 border-t border-hp-line flex items-start gap-2.5">
                          <ShieldCheck size={16} className="text-hp-accent shrink-0 mt-0.5" />
                          <p className="text-sm text-hp-fg font-medium">{caught[1]}</p>
                        </div>
                      </div>
                    </div>
                  </TiltCard3D>
                </ScrollDepth3D>
              ))}
            </div>
          </div>
        </Section>

        {/* ============================== 5. 3D SPLIT PIPELINE STAGE ============================== */}
        <Section id="how-it-works" className="z-10">
          <SectionHeader eyebrow="Pipeline" title="From Upload to Security Assessment">
            AISecGuard follows a structured scanning workflow to analyze uploaded artifacts and present security findings.
          </SectionHeader>
          <ScrollDepth3D>
            <PipelineFlow />
          </ScrollDepth3D>
        </Section>

        {/* ============================== 6. ELEVATED BENTO SCANNERS + INLINE 3D STATS ============================== */}
        <Section id="scanners" alt className="z-10">
          <div className="grid lg:grid-cols-[1.05fr_0.95fr] gap-8 items-end mb-14 lg:mb-16">
            <SectionHeader align="left" eyebrow="Security scanners" title="Multiple Layers of Security Analysis" tone="blue">
              AISecGuard provides specialized scanning services to examine different components of the AI supply chain.
            </SectionHeader>

            {/* Floating 3D Metrics Dock */}
            <TiltCard3D maxTilt={4} className="hp-card overflow-hidden">
              <div
                className="h-[3px] w-full"
                style={{ background: 'linear-gradient(90deg, #4f46e5 0%, #2563eb 55%, #0ea5e9 100%)' }}
              />
              <div className="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-hp-line py-2">
                <AnimatedStat value={8} label="Model formats" />
                <AnimatedStat value={FORMAT_COUNT} label="Total formats" />
                <AnimatedStat value={RULE_COUNT} label="Detection rules" />
                <AnimatedStat value={MAX_UPLOAD_MB} suffix=" MB" label="Max upload" />
              </div>
            </TiltCard3D>
          </div>

          <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-6 lg:pt-4">
            {SCANNERS.map((s, i) => (
              <ScannerCard key={s.id} scanner={s} delay={i * 0.08} elevated={i === 1 || i === 2} />
            ))}
          </div>
        </Section>

        {/* ============================== 7. 3D RISK LAB ============================== */}
        <Section id="risk" className="z-10">
          <SectionHeader eyebrow="Blog" title="Explore AI Security Knowledge" tone="violet">
            Learn about AI supply-chain threats, model security, dataset integrity, dependency vulnerabilities and
            emerging cybersecurity practices.
          </SectionHeader>
          <ScrollDepth3D>
            <RiskCalculator />
          </ScrollDepth3D>
        </Section>

        {/* ============================== 8. SPLIT STICKY SAMPLE REPORT STAGE ============================== */}
        <Section id="demo" alt className="z-10">
          <div className="grid lg:grid-cols-[0.82fr_1.18fr] gap-10 lg:gap-12 items-start">
            <div className="lg:sticky lg:top-28">
              <SectionHeader align="left" eyebrow="Sample output" title="What a Scan Result Looks Like" tone="blue">
                Every finding carries a rule ID, severity, evidence and a recommendation. Expand a finding to see them.
              </SectionHeader>
              <div className="hp-card p-5 space-y-3">
                <div className="text-xs font-semibold uppercase tracking-wider text-hp-faint">Export & Mitigation</div>
                <div className="flex flex-wrap gap-2">
                  <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-hp-line bg-hp-inset text-xs font-mono text-hp-fg">
                    <FileJson size={13} className="text-hp-accent" /> JSON
                  </span>
                  <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-hp-line bg-hp-inset text-xs font-mono text-hp-fg">
                    <FileText size={13} className="text-hp-blue" /> PDF
                  </span>
                  <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-hp-crit/30 bg-hp-crit/10 text-xs font-mono text-hp-crit">
                    <Lock size={13} /> Quarantine
                  </span>
                </div>
              </div>
            </div>

            <ScrollDepth3D offsetY={36}>
              <SampleReport />
            </ScrollDepth3D>
          </div>
        </Section>

        {/* ============================== 9. DIAGONAL DESCENDING 3D ARCHITECTURE STAIRCASE ============================== */}
        <Section id="architecture" className="z-10 lg:pb-36">
          <SectionHeader eyebrow="Architecture" title="Built on a Layered Security Model">
            A FastAPI backend and React frontend, with scanners plugged in through a registry and every result
            persisted for audit.
          </SectionHeader>

          <div className="relative grid md:grid-cols-2 lg:grid-cols-4 gap-5">
            {LAYERS.map(({ icon: Icon, title, tone, items }, i) => {
              const t = TONES[tone];
              const stairOffsets = ['lg:translate-y-0', 'lg:translate-y-5', 'lg:translate-y-10', 'lg:translate-y-14'];
              return (
                <Reveal key={title} delay={i * 0.08} className={`relative ${stairOffsets[i]}`}>
                  <TiltCard3D maxTilt={7} className="hp-card overflow-hidden h-full">
                    <div
                      className="h-[3px] w-full"
                      style={{ background: 'linear-gradient(90deg, #4f46e5 0%, #2563eb 55%, #0ea5e9 100%)' }}
                    />
                    <div className="p-6">
                      <div className="flex items-center justify-between mb-4">
                        <span
                          className={`p-2.5 rounded-xl border ${t.bg} ${t.border} ${t.text}`}
                          style={{ transform: 'translateZ(18px)' }}
                        >
                          <Icon size={18} />
                        </span>
                        <span className="font-mono text-xs font-bold text-hp-faint">L{i + 1}</span>
                      </div>
                      <h3 className="font-bold text-hp-fg mb-3">{title}</h3>
                      <ul className="space-y-2">
                        {items.map((item) => (
                          <li key={item} className="flex items-start gap-2 text-sm text-hp-muted">
                            <span className={`w-1.5 h-1.5 rounded-full mt-2 shrink-0 ${t.dot}`} />
                            {item}
                          </li>
                        ))}
                      </ul>
                    </div>
                  </TiltCard3D>
                  {i < LAYERS.length - 1 && (
                    <span className="hidden lg:flex absolute top-1/2 -right-[14px] -translate-y-1/2 z-20 w-6 h-6 items-center justify-center rounded-full bg-hp-surface border border-hp-line text-hp-accent shadow-sm">
                      <ArrowRight size={12} />
                    </span>
                  )}
                </Reveal>
              );
            })}
          </div>
        </Section>

        {/* ============================== 10. ASYMMETRIC SAFETY SPLIT ============================== */}
        <Section id="safety" alt className="z-10">
          <div className="grid lg:grid-cols-[0.9fr_1.1fr] gap-10 lg:gap-14 items-center">
            <div>
              <SectionHeader align="left" eyebrow="Safety by design" title="Analysis that can’t be turned against you">
                A scanner that loads a malicious model has already lost. These rules hold for every scanner.
              </SectionHeader>
              <Reveal className="p-4 rounded-xl border border-hp-med/30 bg-hp-med/10 flex items-start gap-3">
                <AlertTriangle size={16} className="text-hp-med shrink-0 mt-0.5" />
                <p className="text-xs sm:text-sm text-hp-fg leading-relaxed">
                  <strong>Academic Prototype Disclaimer:</strong>{' '}
                  findings are heuristic indicators from static analysis. A finding does not prove an artifact is
                  malicious, and a clean scan does not prove it is safe. Results need review by a qualified analyst.
                </p>
              </Reveal>
            </div>

            <div className="grid sm:grid-cols-2 gap-4 pb-4">
              {GUARANTEES.map(({ icon: Icon, title, text }, i) => (
                <Reveal key={title} delay={i * 0.06} className={i % 2 === 1 ? 'sm:translate-y-4' : ''}>
                  <TiltCard3D maxTilt={8} className="hp-card p-5 h-full">
                    <span
                      className="inline-flex p-2.5 rounded-xl bg-hp-accent/10 border border-hp-accent/25 text-hp-accent mb-3.5"
                      style={{ transform: 'translateZ(16px)' }}
                    >
                      <Icon size={18} />
                    </span>
                    <h3 className="font-semibold text-hp-fg mb-1.5">{title}</h3>
                    <p className="text-sm text-hp-muted leading-relaxed">{text}</p>
                  </TiltCard3D>
                </Reveal>
              ))}
            </div>
          </div>
        </Section>

        {/* ============================== 11. STICKY SPLIT FAQ ============================== */}
        <Section id="faq" className="z-10">
          <div className="grid lg:grid-cols-[0.75fr_1.25fr] gap-10 items-start">
            <div className="lg:sticky lg:top-28">
              <SectionHeader align="left" eyebrow="FAQ" title="Questions, answered" />
              <div className="hp-card p-5">
                <div className="text-sm font-bold text-hp-fg mb-1">Ready to test an artifact?</div>
                <p className="text-xs text-hp-muted leading-relaxed mb-4">
                  Upload a model, dataset or requirements file and inspect findings without executing code.
                </p>
                <button
                  type="button"
                  onClick={handleStartScanning}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-bold text-white cursor-pointer"
                  style={{ background: 'linear-gradient(135deg, #0ea5e9 0%, #2563eb 100%)' }}
                >
                  <span>Start Scanning</span>
                  <ArrowUpRight size={13} />
                </button>
              </div>
            </div>

            <ScrollDepth3D offsetY={26}>
              <TiltCard3D maxTilt={3}>
                <Faq />
              </TiltCard3D>
            </ScrollDepth3D>
          </div>
        </Section>

        {/* ============================== 12. 3D CTA FINALE ============================== */}
        <section className="relative z-10 py-20 md:py-28 border-t border-hp-line bg-hp-bg-alt overflow-hidden">
          <div className="absolute inset-0 pointer-events-none" aria-hidden="true">
            <div className="absolute inset-0 hp-grid-bg opacity-45" />
            <div className="absolute inset-0 hp-section-ambient" />
          </div>
          <div className="relative z-10 max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
            <ScrollDepth3D>
              <TiltCard3D maxTilt={4} className="hp-card relative overflow-hidden text-center">
                <div
                  className="h-[3px] w-full"
                  style={{ background: 'linear-gradient(90deg, #4f46e5 0%, #2563eb 50%, #0ea5e9 100%)' }}
                />
                <div className="p-8 sm:p-12 md:p-14 relative">
                  <div className="absolute inset-0 hp-glow pointer-events-none" aria-hidden="true" />
                  <div className="relative">
                    <motion.span
                      className="inline-flex p-3 rounded-2xl bg-sky-500/10 border border-sky-500/25 mb-6"
                      style={{ color: isDark ? '#38bdf8' : '#0284c7' }}
                      animate={{ y: [0, -5, 0] }}
                      transition={{ duration: 3, repeat: Infinity, ease: 'easeInOut' }}
                    >
                      <ShieldCheck size={28} />
                    </motion.span>
                    <h2 className="text-3xl md:text-4xl font-extrabold tracking-tight text-hp-fg mb-4 text-balance">
                      Ready to Analyze Your AI Artifacts?
                    </h2>
                    <p className="text-hp-muted leading-relaxed mb-8 max-w-xl mx-auto">
                      Upload a model, dataset or requirements file and get a scored, evidence-backed report in seconds.
                    </p>
                    <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
                      <button
                        type="button"
                        id="cta-start-scanning"
                        onClick={handleStartScanning}
                        className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-8 py-3.5 rounded-full text-white font-bold transition-all cursor-pointer shadow-lg shadow-sky-500/30 hover:shadow-xl hover:shadow-sky-500/40 hover:-translate-y-0.5"
                        style={{ background: 'linear-gradient(135deg, #0ea5e9 0%, #2563eb 100%)' }}
                      >
                        <span>{user ? 'Upload an artifact' : 'Create Account & Scan'}</span>
                        <ArrowUpRight size={18} />
                      </button>
                      {user ? (
                        <button
                          type="button"
                          onClick={() => navigate('/dashboard')}
                          className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-8 py-3.5 rounded-full border border-hp-line-strong bg-hp-surface/80 text-hp-fg font-semibold hover:border-sky-500/50 transition-colors cursor-pointer"
                        >
                          Open Dashboard
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => navigate('/login')}
                          className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-8 py-3.5 rounded-full border border-hp-line-strong bg-hp-surface/80 text-hp-fg font-semibold hover:border-sky-500/50 transition-colors cursor-pointer"
                        >
                          Sign in
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </TiltCard3D>
            </ScrollDepth3D>
          </div>
        </section>

        {/* ============================== FOOTER ============================== */}
        <footer className="relative z-10 border-t border-hp-line bg-hp-bg">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 grid gap-10 md:grid-cols-[1.4fr_1fr_1fr_1fr]">
            <div>
              <div className="flex items-center gap-2.5 mb-3">
                <img
                  src="/logos/logo-icon.png"
                  alt="AISecGuard"
                  className="w-7 h-7 rounded-md object-contain shrink-0"
                />
                <span className="font-bold text-hp-fg tracking-tight">AISecGuard</span>
              </div>
              <p className="text-sm text-hp-muted leading-relaxed max-w-xs">
                Securing AI Supply Chains Through Automated Security Analysis.
              </p>
            </div>
            <FooterColumn title="Product">
              <FooterButton onClick={() => scrollTo('how-it-works')}>How it works</FooterButton>
              <FooterButton onClick={() => scrollTo('scanners')}>Scanners</FooterButton>
              <FooterButton onClick={() => scrollTo('risk')}>Risk scoring</FooterButton>
              <FooterButton onClick={() => scrollTo('faq')}>FAQ</FooterButton>
            </FooterColumn>
            <FooterColumn title="App">
              <Link to="/dashboard" className="text-sm text-hp-muted hover:text-hp-fg">Dashboard</Link>
              <Link to="/upload" className="text-sm text-hp-muted hover:text-hp-fg">Upload artifact</Link>
              <Link to="/scans" className="text-sm text-hp-muted hover:text-hp-fg">Scan history</Link>
              <Link to="/quarantine" className="text-sm text-hp-muted hover:text-hp-fg">Quarantine</Link>
            </FooterColumn>
            <FooterColumn title="Account & API">
              <Link to="/login" className="text-sm text-hp-muted hover:text-hp-fg">Sign in</Link>
              <Link to="/register" className="text-sm text-hp-muted hover:text-hp-fg">Register</Link>
              <a href={`${API_BASE}/docs`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-sm text-hp-muted hover:text-hp-fg">
                API docs <ExternalLink size={12} />
              </a>
              <a href={`${API_BASE}/health`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-sm text-hp-muted hover:text-hp-fg">
                Health check <ExternalLink size={12} />
              </a>
            </FooterColumn>
          </div>
          <div className="border-t border-hp-line">
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-5 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-hp-faint">
              <p className="text-center sm:text-left">
                Academic research prototype · Static analysis only · No code execution. Findings are indicators, not a
                professional security audit.
              </p>
              <Link
                to="/admin/login"
                className="inline-flex items-center gap-1.5 text-hp-faint hover:text-hp-fg transition-colors whitespace-nowrap"
                title="AISecGuard Admin Control Portal"
              >
                <Shield size={12} className="text-hp-accent" />
                <span>Admin Login</span>
              </Link>
            </div>
          </div>
        </footer>
      </div>
    </MotionConfig>
  );
}

function FooterColumn({ title, children }) {
  return (
    <div>
      <div className="text-xs font-semibold uppercase tracking-wider text-hp-faint mb-3">{title}</div>
      <div className="flex flex-col items-start gap-2">{children}</div>
    </div>
  );
}

function FooterButton({ onClick, children }) {
  return (
    <button type="button" onClick={onClick} className="text-sm text-hp-muted hover:text-hp-fg cursor-pointer">
      {children}
    </button>
  );
}
