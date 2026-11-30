/**
 * AISecGuard — Spatial3DBackdrop
 * Full-page ambient floating 3D wireframe polyhedra & depth particles that react continuously
 * to window scroll progress so the page feels dynamically alive and 3D from top to bottom.
 */

import { useEffect, useRef } from 'react';
import { useReducedMotion } from 'motion/react';

export default function Spatial3DBackdrop({ theme = 'light' }) {
  const canvasRef = useRef(null);
  const reduceMotion = useReducedMotion();

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;

    const isDark = theme === 'dark';

    // Octahedron / icosahedral geometric clusters in 3D space across different scroll depths
    const shapes = [
      { cxRatio: 0.88, cyRatio: 0.25, radius: 75, speed: 0.004, tilt: 0.4 },
      { cxRatio: 0.10, cyRatio: 0.55, radius: 92, speed: -0.0032, tilt: -0.5 },
      { cxRatio: 0.86, cyRatio: 0.78, radius: 68, speed: 0.0045, tilt: 0.65 },
    ];

    // Regular octahedron vertices and edges (3D wireframe geometry)
    const baseVerts = [
      [1, 0, 0], [-1, 0, 0],
      [0, 1, 0], [0, -1, 0],
      [0, 0, 1], [0, 0, -1],
    ];
    const edges = [
      [0, 2], [0, 3], [0, 4], [0, 5],
      [1, 2], [1, 3], [1, 4], [1, 5],
      [2, 4], [4, 3], [3, 5], [5, 2],
    ];

    // Subtle floating 3D dust motes
    const motes = Array.from({ length: 42 }, () => ({
      x: Math.random(),
      y: Math.random(),
      z: Math.random(),
      vx: (Math.random() - 0.5) * 0.00025,
      vy: (Math.random() - 0.5) * 0.00025,
      r: 1 + Math.random() * 1.8,
    }));

    let width = 0;
    let height = 0;
    let dpr = 1;
    let frameId = null;

    const updateSize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
    };
    updateSize();

    window.addEventListener('resize', updateSize);

    let tick = 0;

    const render = () => {
      if (!reduceMotion) tick += 1;

      const scrollRatio = window.scrollY / Math.max(document.documentElement.scrollHeight - window.innerHeight, 1);

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);

      // Only intensify geometric frames after scrolling past hero center
      const scrollFade = Math.min(1, Math.max(0.22, scrollRatio * 2.2));

      // Draw gentle drifting 3D motes
      for (const m of motes) {
        if (!reduceMotion) {
          m.x = (m.x + m.vx + 1) % 1;
          m.y = (m.y + m.vy + 1) % 1;
        }
        const yParallax = ((m.y - scrollRatio * (0.3 + m.z * 0.4)) % 1 + 1) % 1;
        const px = m.x * width;
        const py = yParallax * height;
        const alpha = (isDark ? 0.22 : 0.18) * (0.4 + m.z * 0.6) * scrollFade;
        ctx.fillStyle = isDark ? `rgba(56, 189, 248, ${alpha})` : `rgba(37, 99, 235, ${alpha})`;
        ctx.beginPath();
        ctx.arc(px, py, m.r, 0, Math.PI * 2);
        ctx.fill();
      }

      // Draw scroll-rotated 3D wireframe octahedrons in screen margins
      if (width >= 900) {
        shapes.forEach((s, idx) => {
          const rotY = tick * s.speed + scrollRatio * (idx % 2 === 0 ? 4.2 : -3.8);
          const rotX = s.tilt + tick * s.speed * 0.65 + scrollRatio * 2.1;

          const cosY = Math.cos(rotY);
          const sinY = Math.sin(rotY);
          const cosX = Math.cos(rotX);
          const sinX = Math.sin(rotX);

          const cx = s.cxRatio * width;
          const cy = ((s.cyRatio - scrollRatio * 0.18) * height);

          const projected = baseVerts.map(([vx, vy, vz]) => {
            const x1 = vx * cosY - vz * sinY;
            const z1 = vx * sinY + vz * cosY;
            const y2 = vy * cosX - z1 * sinX;
            const z2 = vy * sinX + z1 * cosX;
            const scale = 3.2 / (3.4 + z2);
            return [cx + x1 * s.radius * scale, cy + y2 * s.radius * scale];
          });

          ctx.lineWidth = 1;
          ctx.strokeStyle = isDark
            ? `rgba(56, 189, 248, ${(0.11 * scrollFade).toFixed(3)})`
            : `rgba(37, 99, 235, ${(0.09 * scrollFade).toFixed(3)})`;

          ctx.beginPath();
          for (const [a, b] of edges) {
            ctx.moveTo(projected[a][0], projected[a][1]);
            ctx.lineTo(projected[b][0], projected[b][1]);
          }
          ctx.stroke();

          // Small glowing vertex nodes
          ctx.fillStyle = isDark
            ? `rgba(129, 140, 248, ${(0.35 * scrollFade).toFixed(3)})`
            : `rgba(14, 165, 233, ${(0.28 * scrollFade).toFixed(3)})`;
          for (const [px, py] of projected) {
            ctx.beginPath();
            ctx.arc(px, py, 2, 0, Math.PI * 2);
            ctx.fill();
          }
        });
      }

      if (!reduceMotion) {
        frameId = window.requestAnimationFrame(render);
      }
    };

    render();

    return () => {
      if (frameId !== null) window.cancelAnimationFrame(frameId);
      window.removeEventListener('resize', updateSize);
    };
  }, [theme, reduceMotion]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="fixed inset-0 w-full h-full pointer-events-none z-0"
    />
  );
}
