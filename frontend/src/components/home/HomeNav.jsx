/**
 * AISecGuard — Homepage Navigation Bar
 * Reference-inspired clean editorial navbar:
 * Brand monogram left · centered text nav with animated cyan underline · Contact CTA + menu right
 */

import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowUpRight, Menu, Moon, Shield, Sun, X } from 'lucide-react';

const API_BASE = import.meta.env.VITE_API_BASE_URL || '';

const NAV_LINKS = [
  { label: 'Home',    id: 'hero' },
  { label: 'About',   id: 'live-console' },
  { label: 'Scanners', id: 'scanners' },
  { label: 'Pipeline', id: 'how-it-works' },
  { label: 'Blog',    id: 'risk' },
  { label: 'FAQ',     id: 'faq' },
];

/** Polls GET /health once on mount */
function useApiStatus() {
  const [status, setStatus] = useState({ state: 'checking', version: null });
  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 5000);
    fetch(`${API_BASE}/health`, { signal: controller.signal })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(r.statusText))))
      .then((d) => setStatus({ state: d?.status === 'ok' ? 'online' : 'offline', version: d?.version ?? null }))
      .catch(() => setStatus({ state: 'offline', version: null }))
      .finally(() => window.clearTimeout(timer));
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, []);
  return status;
}

export function ThemeToggle({ theme, onToggle }) {
  const isDark = theme === 'dark';
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
      title={isDark ? 'Switch to Light Theme' : 'Switch to Dark Theme'}
      className="relative w-9 h-9 inline-flex items-center justify-center rounded-full border border-hp-line bg-hp-surface/80 backdrop-blur text-hp-muted hover:text-hp-fg hover:border-hp-line-strong transition-colors cursor-pointer overflow-hidden"
    >
      <AnimatePresence mode="wait" initial={false}>
        <motion.span
          key={theme}
          initial={{ y: -12, opacity: 0, rotate: -45 }}
          animate={{ y: 0, opacity: 1, rotate: 0 }}
          exit={{ y: 12, opacity: 0, rotate: 45 }}
          transition={{ duration: 0.2 }}
          className="inline-flex"
        >
          {isDark ? <Sun size={15} className="text-amber-400" /> : <Moon size={15} className="text-indigo-500" />}
        </motion.span>
      </AnimatePresence>
    </button>
  );
}

export default function HomeNav({ user, theme, onToggleTheme, onStart, onNavigate, onScrollTo }) {
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [activeId, setActiveId] = useState('hero');
  const { state: apiState, version } = useApiStatus();
  const isDark = theme === 'dark';

  useEffect(() => {
    const onScroll = () => {
      setScrolled(window.scrollY > 24);
      const offsets = NAV_LINKS.map((l) => {
        const el = document.getElementById(l.id);
        return { id: l.id, top: el ? el.getBoundingClientRect().top : Infinity };
      });
      const current = offsets.filter((o) => o.top <= 160).pop();
      setActiveId(current ? current.id : 'hero');
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const go = (id) => {
    setOpen(false);
    setActiveId(id);
    if (id === 'hero') window.scrollTo({ top: 0, behavior: 'smooth' });
    else onScrollTo(id);
  };

  // Brand "shield" monogram matching reference "R" logo style
  const BrandMark = () => (
    <div
      className="w-9 h-9 rounded-lg flex items-center justify-center shrink-0"
      style={{
        background: isDark
          ? 'linear-gradient(135deg, #1e3a5f 0%, #0ea5e9 100%)'
          : 'linear-gradient(135deg, #2563eb 0%, #0ea5e9 100%)',
        boxShadow: isDark ? '0 0 14px rgba(14,165,233,0.35)' : '0 2px 8px rgba(37,99,235,0.3)',
      }}
    >
      <Shield size={18} className="text-white" />
    </div>
  );

  return (
    <header
      className={`fixed inset-x-0 top-0 z-50 transition-all duration-300 ${
        scrolled || open
          ? 'bg-hp-bg/90 backdrop-blur-xl border-b border-hp-line shadow-[var(--hp-shadow)]'
          : 'bg-transparent border-b border-transparent'
      }`}
    >
      <div className="max-w-7xl mx-auto px-5 sm:px-8 lg:px-10">
        <div className="flex items-center h-[68px] gap-6">

          {/* ── LEFT: Brand monogram + wordmark ── */}
          <button
            type="button"
            onClick={() => go('hero')}
            className="flex items-center gap-2.5 cursor-pointer shrink-0 group"
            aria-label="AISecGuard home"
          >
            <BrandMark />
            <span className="hidden sm:flex flex-col leading-none text-left">
              <span className="text-[15px] font-extrabold tracking-tight text-hp-fg transition-colors group-hover:text-hp-accent">
                AISecGuard
              </span>
              <span className="text-[9px] font-semibold uppercase tracking-[0.14em] text-hp-faint mt-0.5">
                AI Security Platform
              </span>
            </span>
          </button>

          {/* ── CENTER: Nav links — reference image center alignment ── */}
          <nav className="hidden lg:flex flex-1 items-center justify-center gap-7" aria-label="Primary sections">
            {NAV_LINKS.map((link) => {
              const isActive = activeId === link.id;
              return (
                <button
                  key={link.id}
                  type="button"
                  onClick={() => go(link.id)}
                  className={`relative py-1.5 text-[13.5px] font-medium whitespace-nowrap transition-colors duration-200 cursor-pointer ${
                    isActive
                      ? isDark ? 'text-white font-semibold' : 'text-hp-fg font-semibold'
                      : isDark ? 'text-slate-400 hover:text-white' : 'text-hp-muted hover:text-hp-fg'
                  }`}
                >
                  {link.label}
                  {isActive && (
                    <motion.span
                      layoutId="nav-active-underline"
                      className="absolute left-0 right-0 -bottom-0.5 h-[2px] rounded-full"
                      style={{ background: 'linear-gradient(90deg, #0ea5e9 0%, #2563eb 100%)' }}
                    />
                  )}
                </button>
              );
            })}
          </nav>

          {/* ── RIGHT: Status indicator, theme, Contact/CTA, hamburger ── */}
          <div className="flex items-center gap-2.5 ml-auto">

            {/* API live status dot */}
            {apiState === 'online' && (
              <span className="hidden xl:inline-flex items-center gap-1.5 text-[11px] text-hp-faint">
                <span className="relative flex w-1.5 h-1.5">
                  <span className="absolute inset-0 rounded-full bg-emerald-400 opacity-60 animate-ping" />
                  <span className="relative w-1.5 h-1.5 rounded-full bg-emerald-400" />
                </span>
                {version ? `v${version}` : 'Live'}
              </span>
            )}

            <ThemeToggle theme={theme} onToggle={onToggleTheme} />

            {/* Reference-style "Contact ↗" button (outlined) + action button */}
            <div className="hidden sm:flex items-center gap-2.5">
              {user ? (
                <button
                  type="button"
                  onClick={() => onNavigate('/dashboard')}
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full border border-hp-line-strong text-[13px] font-semibold text-hp-fg hover:border-sky-500/70 hover:text-sky-400 transition-all cursor-pointer"
                >
                  Dashboard <ArrowUpRight size={14} />
                </button>
              ) : (
                <>
                  {/* "Contact" outlined CTA — matching reference */}
                  <button
                    type="button"
                    onClick={() => onNavigate('/login')}
                    className="inline-flex items-center gap-1 px-4 py-1.5 rounded-full border border-hp-line-strong text-[13px] font-medium text-hp-fg hover:border-sky-500/70 hover:text-sky-400 transition-all cursor-pointer"
                  >
                    Sign in <ArrowUpRight size={13} />
                  </button>
                  <button
                    type="button"
                    id="nav-start-scanning"
                    onClick={onStart}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-[13px] font-semibold text-white transition-all cursor-pointer"
                    style={{
                      background: 'linear-gradient(135deg, #0ea5e9 0%, #2563eb 100%)',
                      boxShadow: '0 4px 16px rgba(14,165,233,0.35)',
                    }}
                  >
                    Launch <ArrowUpRight size={14} />
                  </button>
                </>
              )}
            </div>

            {/* Hamburger — reference style: simple 2-line icon */}
            <button
              type="button"
              onClick={() => setOpen((v) => !v)}
              className="lg:hidden w-9 h-9 inline-flex items-center justify-center rounded-full border border-hp-line bg-hp-surface/85 text-hp-muted hover:text-hp-fg cursor-pointer"
              aria-label="Toggle navigation"
              aria-expanded={open}
            >
              {open ? <X size={18} /> : <Menu size={18} />}
            </button>
          </div>
        </div>
      </div>

      {/* ── Mobile Dropdown ── */}
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.22 }}
            className="lg:hidden overflow-hidden border-t border-hp-line bg-hp-bg/95 backdrop-blur-xl"
          >
            <div className="px-5 py-3 space-y-0.5">
              {NAV_LINKS.map((link) => (
                <button
                  key={link.id}
                  type="button"
                  onClick={() => go(link.id)}
                  className="w-full text-left px-3 py-2.5 rounded-lg text-sm font-medium text-hp-muted hover:text-hp-fg hover:bg-hp-inset cursor-pointer transition-colors"
                >
                  {link.label}
                </button>
              ))}
              <div className="sm:hidden pt-3 mt-2 border-t border-hp-line flex flex-col gap-2">
                {user ? (
                  <button
                    type="button"
                    onClick={() => { setOpen(false); onNavigate('/dashboard'); }}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-full text-white text-sm font-semibold cursor-pointer"
                    style={{ background: 'linear-gradient(135deg, #0ea5e9 0%, #2563eb 100%)' }}
                  >
                    Dashboard <ArrowUpRight size={14} />
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => { setOpen(false); onNavigate('/login'); }}
                      className="w-full px-4 py-2.5 rounded-full border border-hp-line text-sm font-medium text-hp-fg cursor-pointer"
                    >
                      Sign in
                    </button>
                    <button
                      type="button"
                      onClick={() => { setOpen(false); onStart(); }}
                      className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-full text-white text-sm font-semibold cursor-pointer"
                      style={{ background: 'linear-gradient(135deg, #0ea5e9 0%, #2563eb 100%)' }}
                    >
                      Start Scanning <ArrowUpRight size={14} />
                    </button>
                  </>
                )}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  );
}
