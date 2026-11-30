/**
 * AISecGuard — Hero3DTorusCanvas
 * Glowing 3D particle ring sculpture — reference-inspired.
 * Renders ~4 200 depth-cued glowing dot particles forming a luminous ring / squircle-torus
 * that floats right-of-center, rotates smoothly, and reacts to cursor parallax.
 * Works in both dark (default navy) and light modes.
 */

import { useEffect, useRef } from 'react';
import { useReducedMotion } from 'motion/react';

export default function Hero3DTorusCanvas({ theme = 'dark' }) {
  const canvasRef = useRef(null);
  const reduceMotion = useReducedMotion();

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;

    const isDark = theme === 'dark';

    // Reference-image palette: electric blue / cyan particle ring with deep glow
    const palette = isDark
      ? [
          [0, 210, 255],   // Electric Cyan
          [30, 160, 255],  // Bright Blue
          [80, 200, 255],  // Ice Blue
          [100, 180, 255], // Sky Lavender
          [180, 230, 255], // Bright Highlight
        ]
      : [
          [37, 99, 235],   // Royal Cobalt
          [8, 145, 178],   // Deep Cyan
          [79, 70, 229],   // Vivid Indigo
          [2, 132, 199],   // Ocean Azure
          [56, 189, 248],  // Sky Blue
        ];

    // Pre-generate particles — perfect circular torus with tight tube for a clean "ring" look
    const COUNT = 4200;
    const particles = new Array(COUNT);
    for (let i = 0; i < COUNT; i++) {
      const u = Math.random() * Math.PI * 2;
      const v = Math.random() * Math.PI * 2;

      // Classic torus: majorR = radius of ring center, tubeR = tube thickness
      const majorR = 1.0;
      const tubeR = 0.26 + 0.04 * Math.sin(4 * u);  // slight organic wobble

      // Squircle path for u — softly rounded square outline (exponent 0.6)
      const cosU = Math.cos(u);
      const sinU = Math.sin(u);
      const rx = Math.sign(cosU) * Math.pow(Math.abs(cosU), 0.60);
      const ry = Math.sign(sinU) * Math.pow(Math.abs(sinU), 0.60);

      const scatter = (Math.random() - 0.5) * 0.06;
      const x = majorR * rx + (tubeR * Math.cos(v) + scatter) * Math.cos(u);
      const y = majorR * ry + (tubeR * Math.cos(v) + scatter) * Math.sin(u);
      const z = tubeR * Math.sin(v) + scatter * 0.6;

      const rgb = palette[Math.floor(Math.random() * palette.length)];
      particles[i] = {
        x,
        y,
        z,
        // Bigger particles near the front for crisp highlight dots
        size: 0.8 + Math.random() * 1.8,
        alphaBias: 0.4 + Math.random() * 0.6,
        shimmerOffset: Math.random() * Math.PI * 2,
        r: rgb[0],
        g: rgb[1],
        b: rgb[2],
      };
    }

    let width = 0;
    let height = 0;
    let dpr = 1;
    let frameId = null;
    let isVisible = true;

    // Smooth cursor parallax
    const pointer = { targetX: 0, targetY: 0, curX: 0, curY: 0 };

    const updateSize = () => {
      const rect = canvas.parentElement?.getBoundingClientRect();
      width = rect ? rect.width : window.innerWidth;
      height = rect ? rect.height : window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
    };

    updateSize();

    const onMouseMove = (e) => {
      const nx = (e.clientX / Math.max(window.innerWidth, 1)) * 2 - 1;
      const ny = (e.clientY / Math.max(window.innerHeight, 1)) * 2 - 1;
      pointer.targetX = ny * 0.18;
      pointer.targetY = nx * 0.22;
    };

    const observer = new IntersectionObserver(
      ([entry]) => { isVisible = entry.isIntersecting; },
      { threshold: 0.05 }
    );
    observer.observe(canvas);

    window.addEventListener('resize', updateSize);
    window.addEventListener('mousemove', onMouseMove, { passive: true });

    let t = 0;

    const renderFrame = () => {
      if (!isVisible && frameId !== null) {
        frameId = window.requestAnimationFrame(renderFrame);
        return;
      }

      if (!reduceMotion) {
        t += 0.004; // slightly slower for elegance
      }

      pointer.curX += (pointer.targetX - pointer.curX) * 0.04;
      pointer.curY += (pointer.targetY - pointer.curY) * 0.04;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);

      // ---- Ring positioned right-of-center (reference image style) ----
      const isMobile = width < 768;
      // On desktop: ring is at ~58% x, 48% y — right-center
      // On mobile: ring is centered
      const centerX = isMobile ? width * 0.5 : width * 0.60;
      const centerY = isMobile ? height * 0.36 : height * 0.47;

      const minDim = Math.min(width, height);
      const scaleFactor = minDim * (isMobile ? 0.28 : 0.32);

      // Rotation: tilted like the reference (slight X tilt, continuous Y rotation)
      const rotX = 0.38 + Math.sin(t * 0.5) * 0.08 + pointer.curX;
      const rotY = -0.3 + t * 0.5 + pointer.curY;
      const rotZ = 0.14 + Math.cos(t * 0.35) * 0.06;

      const sinX = Math.sin(rotX);
      const cosX = Math.cos(rotX);
      const sinY = Math.sin(rotY);
      const cosY = Math.cos(rotY);
      const sinZ = Math.sin(rotZ);
      const cosZ = Math.cos(rotZ);

      // === Layered deep ambient glow — reference has a gorgeous deep radial haze ===
      // Outer haze
      const outerGlow = ctx.createRadialGradient(centerX, centerY, scaleFactor * 0.3, centerX, centerY, scaleFactor * 2.4);
      if (isDark) {
        outerGlow.addColorStop(0, 'rgba(0, 150, 255, 0.10)');
        outerGlow.addColorStop(0.4, 'rgba(30, 80, 200, 0.08)');
        outerGlow.addColorStop(0.75, 'rgba(60, 0, 150, 0.04)');
        outerGlow.addColorStop(1, 'rgba(0,0,0,0)');
      } else {
        outerGlow.addColorStop(0, 'rgba(56, 189, 248, 0.14)');
        outerGlow.addColorStop(0.5, 'rgba(79, 70, 229, 0.06)');
        outerGlow.addColorStop(1, 'rgba(255,255,255,0)');
      }
      ctx.fillStyle = outerGlow;
      ctx.fillRect(0, 0, width, height);

      // Inner bright core halo
      const coreGlow = ctx.createRadialGradient(centerX, centerY, 0, centerX, centerY, scaleFactor * 1.1);
      if (isDark) {
        coreGlow.addColorStop(0, 'rgba(80, 200, 255, 0.13)');
        coreGlow.addColorStop(0.4, 'rgba(30, 120, 255, 0.07)');
        coreGlow.addColorStop(1, 'rgba(0,0,0,0)');
      } else {
        coreGlow.addColorStop(0, 'rgba(37, 99, 235, 0.12)');
        coreGlow.addColorStop(1, 'rgba(255,255,255,0)');
      }
      ctx.fillStyle = coreGlow;
      ctx.fillRect(0, 0, width, height);

      // === Particle rendering ===
      const fov = 3.2;
      const camZ = 3.4;

      // Sort back-to-front for correct depth rendering (painters algorithm)
      const projected = [];
      for (let i = 0; i < COUNT; i++) {
        const p = particles[i];

        // Gentle breathing
        const wave = 1 + 0.025 * Math.sin(t * 1.6 + p.x * 2.5 + p.shimmerOffset);
        const px = p.x * wave;
        const py = p.y * wave;
        const pz = p.z * wave;

        // Rotate Y
        const x1 = px * cosY - pz * sinY;
        const z1 = px * sinY + pz * cosY;

        // Rotate X
        const y2 = py * cosX - z1 * sinX;
        const z2 = py * sinX + z1 * cosX;

        // Rotate Z
        const x3 = x1 * cosZ - y2 * sinZ;
        const y3 = x1 * sinZ + y2 * cosZ;

        const depth = camZ + z2;
        if (depth <= 0.3) continue;

        projected.push({ p, x3, y3, z2, depth });
      }

      // Sort back to front (largest depth first) so closer highlights render on top
      projected.sort((a, b) => b.depth - a.depth);

      for (const { p, x3, y3, z2, depth } of projected) {
        const proj = fov / depth;
        const screenX = centerX + x3 * scaleFactor * proj;
        const screenY = centerY + y3 * scaleFactor * proj;

        // Depth-cued opacity — back particles more transparent, front particles brighter
        const depthNorm = Math.max(0, Math.min(1, (1.5 - z2) / 2.8));
        const shimmer = 0.82 + 0.18 * Math.sin(t * 2.5 + p.shimmerOffset);
        const baseAlpha = isDark
          ? 0.20 + depthNorm * 0.78
          : 0.18 + depthNorm * 0.65;
        const alpha = baseAlpha * p.alphaBias * shimmer;

        const radius = Math.max(0.5, p.size * proj * (0.5 + depthNorm * 0.5));

        // Soft circular dot (not square pixels) for the reference style
        ctx.beginPath();
        ctx.arc(screenX, screenY, radius, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${p.r},${p.g},${p.b},${alpha.toFixed(3)})`;
        ctx.fill();

        // Bright highlight dot on front-facing particles
        if (isDark && depthNorm > 0.7 && radius > 1.0) {
          ctx.beginPath();
          ctx.arc(screenX, screenY, radius * 0.42, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(200,240,255,${(alpha * 0.55).toFixed(3)})`;
          ctx.fill();
        }
      }

      if (!reduceMotion) {
        frameId = window.requestAnimationFrame(renderFrame);
      }
    };

    renderFrame();

    return () => {
      if (frameId !== null) window.cancelAnimationFrame(frameId);
      observer.disconnect();
      window.removeEventListener('resize', updateSize);
      window.removeEventListener('mousemove', onMouseMove);
    };
  }, [theme, reduceMotion]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="absolute inset-0 w-full h-full pointer-events-none"
    />
  );
}
