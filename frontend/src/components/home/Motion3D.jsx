/**
 * AISecGuard — 3D Interactive Motion & Kinetic Primitives
 * Provides real cursor-tracked 3D card tilt with specular glare,
 * scroll-linked 3D depth entry animations, and a GPU-accelerated kinetic marquee strip.
 */

import { useRef, useState } from 'react';
import {
  motion,
  useMotionTemplate,
  useMotionValue,
  useReducedMotion,
  useScroll,
  useSpring,
  useTransform,
} from 'motion/react';

/**
 * TiltCard3D — Interactive pointer-reactive 3D perspective card with subtle sheen glare.
 */
export function TiltCard3D({ children, className = '', maxTilt = 7, style = {} }) {
  const ref = useRef(null);
  const reduce = useReducedMotion();
  const [hovered, setHovered] = useState(false);

  const rawX = useMotionValue(0);
  const rawY = useMotionValue(0);
  const glareX = useMotionValue(50);
  const glareY = useMotionValue(50);

  const rotateX = useSpring(rawX, { stiffness: 260, damping: 24 });
  const rotateY = useSpring(rawY, { stiffness: 260, damping: 24 });

  const glareBg = useMotionTemplate`radial-gradient(280px circle at ${glareX}% ${glareY}%, rgba(14, 165, 233, 0.14), transparent 72%)`;

  const handleMouseMove = (e) => {
    if (reduce || !ref.current) return;
    const rect = ref.current.getBoundingClientRect();
    const px = (e.clientX - rect.left) / rect.width;
    const py = (e.clientY - rect.top) / rect.height;
    rawX.set((0.5 - py) * maxTilt * 2);
    rawY.set((px - 0.5) * maxTilt * 2);
    glareX.set(px * 100);
    glareY.set(py * 100);
  };

  const handleMouseLeave = () => {
    setHovered(false);
    rawX.set(0);
    rawY.set(0);
  };

  return (
    <motion.div
      ref={ref}
      onMouseEnter={() => setHovered(true)}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      style={{
        perspective: 1100,
        transformStyle: 'preserve-3d',
        rotateX: reduce ? 0 : rotateX,
        rotateY: reduce ? 0 : rotateY,
        ...style,
      }}
      className={`relative transition-shadow duration-300 ${className}`}
    >
      {!reduce && (
        <motion.div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 rounded-[inherit] z-20 transition-opacity duration-300"
          style={{
            background: glareBg,
            opacity: hovered ? 1 : 0,
          }}
        />
      )}
      {children}
    </motion.div>
  );
}

/**
 * ScrollDepth3D — Scroll-driven 3D perspective settle (tilts from angled 3D space into crisp alignment).
 */
export function ScrollDepth3D({ children, className = '', offsetY = 36 }) {
  const ref = useRef(null);
  const reduce = useReducedMotion();
  const { scrollYProgress } = useScroll({
    target: ref,
    offset: ['start end', 'center center'],
  });

  const rotateX = useTransform(scrollYProgress, [0, 1], [10, 0]);
  const scale = useTransform(scrollYProgress, [0, 1], [0.95, 1]);
  const y = useTransform(scrollYProgress, [0, 1], [offsetY, 0]);
  const opacity = useTransform(scrollYProgress, [0, 0.45, 1], [0.2, 0.85, 1]);

  if (reduce) {
    return <div className={className}>{children}</div>;
  }

  return (
    <div ref={ref} style={{ perspective: 1200 }}>
      <motion.div
        style={{
          rotateX,
          scale,
          y,
          opacity,
          transformStyle: 'preserve-3d',
        }}
        className={className}
      >
        {children}
      </motion.div>
    </div>
  );
}

/**
 * SecurityMarquee — Smooth continuous moving horizontal kinetic band of existing capabilities & formats.
 */
export function SecurityMarquee({ items }) {
  return (
    <div
      className="relative w-full overflow-hidden border-y border-hp-line bg-hp-surface/75 backdrop-blur-md py-3.5 select-none"
      aria-label="Supported artifact formats and static capabilities"
    >
      <div className="hp-marquee-track flex items-center gap-4">
        {[...items, ...items].map((item, idx) => (
          <div
            key={`${item.label}-${idx}`}
            className="inline-flex items-center gap-2.5 px-4 py-1.5 rounded-full border border-hp-line bg-hp-inset/70 text-xs font-medium text-hp-muted shrink-0"
          >
            <span className="w-1.5 h-1.5 rounded-full bg-gradient-to-r from-[#4f46e5] to-[#0ea5e9]" />
            <span className="font-mono font-semibold text-hp-fg">{item.code}</span>
            <span className="text-hp-faint">·</span>
            <span>{item.label}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
