/**
 * AISecGuard — Homepage shared UI pieces
 * Unified Arctic-Cobalt 3D spatial aesthetic across all sections.
 */

import { motion } from 'motion/react';
import { SEVERITY_STYLES, TONES } from './tokens';

export function SeverityBadge({ level, className = '' }) {
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[11px] font-semibold tracking-wide font-mono ${SEVERITY_STYLES[level] || SEVERITY_STYLES.INFORMATIONAL} ${className}`}
    >
      {level}
    </span>
  );
}

/** Fades and lifts its children into view once, when scrolled to. */
export function Reveal({ children, delay = 0, className = '', as = 'div' }) {
  const Tag = motion[as] ?? motion.div;
  return (
    <Tag
      className={className}
      initial={{ opacity: 0, y: 18 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: '0px 0px -60px 0px' }}
      transition={{ duration: 0.55, delay, ease: [0.16, 1, 0.3, 1] }}
    >
      {children}
    </Tag>
  );
}

export function SectionHeader({ eyebrow, title, children, tone = 'blue', align = 'center' }) {
  const t = TONES[tone] || TONES.blue;
  const centered = align === 'center';
  return (
    <Reveal className={`${centered ? 'max-w-2xl mx-auto text-center mb-12 md:mb-16' : 'max-w-xl mb-8'}`}>
      <div
        className={`inline-flex items-center gap-2 px-3 py-1 rounded-full border text-[11px] font-semibold uppercase tracking-[0.14em] mb-4 ${t.bg} ${t.border} ${t.text}`}
      >
        <span className={`w-1.5 h-1.5 rounded-full ${t.dot}`} />
        <span>{eyebrow}</span>
      </div>
      <h2 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-hp-fg mb-4 text-balance leading-[1.12]">
        {title}
      </h2>
      {children && <p className="text-hp-muted leading-relaxed text-pretty">{children}</p>}
    </Reveal>
  );
}

export function Section({ id, children, alt = false, className = '' }) {
  return (
    <section
      id={id}
      className={`relative py-20 md:py-28 border-t border-hp-line scroll-mt-16 overflow-x-clip ${
        alt ? 'bg-hp-bg-alt' : 'bg-hp-bg'
      } ${className}`}
    >
      {/* Subtle 3D spatial backdrop matching the hero canvas */}
      <div className="absolute inset-0 pointer-events-none" aria-hidden="true">
        <div className="absolute inset-0 hp-grid-bg opacity-45" />
        <div className="absolute inset-0 hp-section-ambient opacity-80" />
      </div>
      <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">{children}</div>
    </section>
  );
}
