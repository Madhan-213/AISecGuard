/**
 * AISecGuard — Asymmetric 3D Scan Pipeline Showcase
 * Interactive 5-stage split walkthrough (vertical selector rail + floating 3D stage).
 */

import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useInView } from 'motion/react';
import {
  Activity, FileCheck2, FileSearch, FileText, Pause, Play, UploadCloud,
} from 'lucide-react';
import { PIPELINE } from './homeData';
import { TiltCard3D } from './Motion3D';

const ICONS = {
  upload: UploadCloud,
  validate: FileCheck2,
  scan: FileSearch,
  assess: Activity,
  review: FileText,
};
const ADVANCE_MS = 3200;

export default function PipelineFlow() {
  const ref = useRef(null);
  const inView = useInView(ref, { amount: 0.3 });
  const [active, setActive] = useState(0);
  const [playing, setPlaying] = useState(true);

  useEffect(() => {
    if (!inView || !playing) return undefined;
    const timer = window.setTimeout(() => setActive((i) => (i + 1) % PIPELINE.length), ADVANCE_MS);
    return () => window.clearTimeout(timer);
  }, [inView, playing, active]);

  const stage = PIPELINE[active];
  const StageIcon = ICONS[stage.key];

  return (
    <div ref={ref} className="grid lg:grid-cols-[0.88fr_1.12fr] gap-8 lg:gap-10 items-center">
      {/* Left: Interactive Vertical Stepper Rail */}
      <ol className="relative space-y-2.5" aria-label="Scan pipeline stages">
        {PIPELINE.map((s, i) => {
          const Icon = ICONS[s.key];
          const isActive = i === active;
          const isPast = i < active;
          return (
            <li key={s.key}>
              <button
                type="button"
                onClick={() => { setActive(i); setPlaying(false); }}
                aria-current={isActive ? 'step' : undefined}
                className={`relative w-full text-left flex items-center gap-4 px-4 py-3.5 rounded-2xl border transition-all duration-300 cursor-pointer ${
                  isActive
                    ? 'bg-hp-surface border-sky-500/45 shadow-lg shadow-sky-500/10 translate-x-1.5'
                    : isPast
                      ? 'bg-hp-surface/55 border-hp-line hover:border-hp-line-strong'
                      : 'bg-transparent border-transparent hover:bg-hp-surface/40 hover:border-hp-line'
                }`}
              >
                {isActive && (
                  <motion.span
                    layoutId="pipeline-active-bar"
                    className="absolute left-0 top-3 bottom-3 w-1 rounded-r-full bg-gradient-to-b from-[#4f46e5] via-[#2563eb] to-[#0ea5e9]"
                    transition={{ type: 'spring', stiffness: 380, damping: 32 }}
                  />
                )}
                <span
                  className={`w-10 h-10 shrink-0 inline-flex items-center justify-center rounded-xl border transition-colors ${
                    isActive
                      ? 'text-white border-transparent shadow-md shadow-sky-500/30'
                      : isPast
                        ? 'bg-hp-accent/12 text-hp-accent border-hp-accent/30'
                        : 'bg-hp-inset text-hp-faint border-hp-line'
                  }`}
                  style={isActive ? { background: 'linear-gradient(135deg, #0ea5e9 0%, #2563eb 100%)' } : undefined}
                >
                  <Icon size={17} />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className={`text-sm font-bold ${isActive ? 'text-hp-fg' : 'text-hp-muted'}`}>
                      {s.short}
                    </span>
                    <span className="font-mono text-[11px] text-hp-faint">0{i + 1}</span>
                  </div>
                  <div className="text-xs text-hp-faint truncate mt-0.5">{s.title}</div>
                </div>
              </button>
            </li>
          );
        })}
      </ol>

      {/* Right: Floating 3D Detail Stage */}
      <TiltCard3D maxTilt={6} className="hp-card overflow-hidden">
        <div
          className="h-[3px] w-full"
          style={{ background: 'linear-gradient(90deg, #4f46e5 0%, #2563eb 50%, #0ea5e9 100%)' }}
        />
        <div className="p-7 sm:p-9 relative">
          {/* Subtle atmospheric 3D spotlight */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-16 -right-16 w-60 h-60 rounded-full opacity-55 blur-3xl"
            style={{ background: 'radial-gradient(circle, var(--hp-glow), transparent 70%)' }}
          />

          <AnimatePresence mode="wait">
            <motion.div
              key={stage.key}
              initial={{ opacity: 0, y: 14, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -10, scale: 0.98 }}
              transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
              className="relative min-h-[240px] flex flex-col"
            >
              <div className="flex items-center justify-between gap-4 mb-6">
                <div
                  className="w-14 h-14 inline-flex items-center justify-center rounded-2xl text-white shadow-xl shadow-sky-500/25"
                  style={{
                    background: 'linear-gradient(135deg, #4f46e5 0%, #2563eb 55%, #0ea5e9 100%)',
                    transform: 'translateZ(24px)',
                  }}
                >
                  <StageIcon size={26} />
                </div>
                <span className="px-3 py-1 rounded-full border border-hp-line bg-hp-inset font-mono text-xs font-semibold text-hp-muted">
                  Step {active + 1} of {PIPELINE.length}
                </span>
              </div>

              <h3 className="text-2xl font-extrabold tracking-tight text-hp-fg mb-3">{stage.title}</h3>
              <p className="text-sm sm:text-base text-hp-muted leading-relaxed mb-6">{stage.detail}</p>

              <div className="mt-auto">
                <code className="block w-full overflow-x-auto px-4 py-3 rounded-xl bg-hp-inset border border-hp-line text-xs font-mono text-hp-accent">
                  $ {stage.code}
                </code>
              </div>
            </motion.div>
          </AnimatePresence>

          <div className="mt-7 pt-5 border-t border-hp-line flex items-center justify-between gap-4">
            <div className="flex gap-1.5" aria-hidden="true">
              {PIPELINE.map((s, i) => (
                <span
                  key={s.key}
                  className={`h-1.5 rounded-full transition-all duration-300 ${
                    i === active
                      ? 'w-7 bg-gradient-to-r from-[#4f46e5] to-[#0ea5e9]'
                      : 'w-1.5 bg-hp-line-strong'
                  }`}
                />
              ))}
            </div>
            <button
              type="button"
              onClick={() => setPlaying((p) => !p)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-hp-line bg-hp-inset text-xs font-medium text-hp-muted hover:text-hp-fg hover:border-hp-line-strong transition-colors cursor-pointer"
            >
              {playing ? <Pause size={12} /> : <Play size={12} />}
              {playing ? 'Pause walkthrough' : 'Play walkthrough'}
            </button>
          </div>
        </div>
      </TiltCard3D>
    </div>
  );
}
