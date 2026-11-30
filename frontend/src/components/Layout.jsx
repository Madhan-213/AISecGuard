/**
 * AISecGuard — Global Analyst Portal Application Shell
 * Sidebar navigation (Main Menu, Security Analysis, Workspace, System),
 * top header with dynamic breadcrumbs, Ctrl+K / '/' global search,
 * live notification popover, theme toggle, New Scan shortcut, and profile menu.
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import { NavLink, useLocation, useNavigate, Link } from 'react-router-dom';
import { MotionConfig } from 'motion/react';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Bell,
  ChevronRight,
  Cpu,
  Database,
  FileText,
  Fingerprint,
  GitBranch,
  History,
  Info,
  Layers,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  PackageSearch,
  PanelLeftClose,
  PanelLeftOpen,
  ScrollText,
  Search,
  Settings,
  Shield,
  ShieldAlert,
  Sliders,
  Sun,
  UploadCloud,
  User as UserIcon,
  X,
  CheckCircle2,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../hooks/useTheme';
import { useToast } from '../context/ToastContext';
import { notificationsApi, scansApi } from '../api/client';
import { deviceCache } from '../utils/deviceCache';
import LiveClock from './LiveClock';

const MAIN_MENU = [
  { path: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { path: '/upload', label: 'Upload & Scan', icon: UploadCloud },
  { path: '/scans', label: 'Scan History', icon: History },
  { path: '/artifacts', label: 'Artifact Registry', icon: Layers },
  { path: '/quarantine', label: 'Quarantine', icon: ShieldAlert },
  { path: '/reports', label: 'Security Reports', icon: FileText },
];

const SECURITY_ANALYSIS_MENU = [
  { path: '/models', label: 'Model Analysis', icon: Cpu },
  { path: '/datasets', label: 'Dataset Analysis', icon: Database },
  { path: '/dependencies', label: 'Dependency Analysis', icon: PackageSearch },
  { path: '/vulnerabilities', label: 'Vulnerability Analysis', icon: AlertTriangle },
  { path: '/supply-chain', label: 'Supply Chain', icon: GitBranch },
  { path: '/integrity', label: 'Integrity & Provenance', icon: Fingerprint },
];

const WORKSPACE_MENU = [
  { path: '/notifications', label: 'Notifications', icon: Bell, hasBadge: true },
  { path: '/activity-logs', label: 'Activity Logs', icon: ScrollText },
  { path: '/policies', label: 'Security Policies', icon: Sliders },
];

const SYSTEM_MENU = [
  { path: '/settings', label: 'Settings', icon: Settings },
  { path: '/about', label: 'Help & About', icon: Info },
];

const ALL_PAGES = [
  ...MAIN_MENU.map((i) => ({ ...i, section: 'Main Menu' })),
  ...SECURITY_ANALYSIS_MENU.map((i) => ({ ...i, section: 'Security Analysis' })),
  ...WORKSPACE_MENU.map((i) => ({ ...i, section: 'Workspace' })),
  ...SYSTEM_MENU.map((i) => ({ ...i, section: 'System' })),
];

const KNOWN_RULES = [
  { id: 'MODEL-001', label: 'Pickle Serialization Format', desc: 'Pickle deserialization format risk (.pkl/.joblib)', path: '/models' },
  { id: 'MODEL-002', label: 'Dangerous Pickle Callables', desc: 'os.system, eval, exec, subprocess opcode references', path: '/models' },
  { id: 'MODEL-010', label: 'ONNX Graph Structure', desc: 'Static protobuf complexity and large tensor validation', path: '/models' },
  { id: 'MODEL-012', label: 'Hugging Face Custom Code', desc: 'config.json defines auto_map custom execution hooks', path: '/models' },
  { id: 'DATA-007', label: 'Extreme Numerical Outliers', desc: 'Values exceeding 3 sigma statistical threshold', path: '/datasets' },
  { id: 'DATA-015', label: 'CSV Cell Formula Injection', desc: 'Formula prefixes (=, +, -, @, |) in dataset cells', path: '/datasets' },
  { id: 'DEP-005', label: 'Typosquatted Package Name', desc: 'Near-miss imitation of popular AI/ML libraries', path: '/dependencies' },
  { id: 'DEP-007', label: 'Known Vulnerable Package (CVE)', desc: 'Matched via bundled advisory DB / OSV.dev', path: '/dependencies' },
  { id: 'PROV-002', label: 'Cryptographic Integrity Mismatch', desc: 'SHA-256 digest differs from upload baseline', path: '/integrity' },
  { id: 'LIN-001', label: 'Upstream Artifact Risk', desc: 'Built from quarantined or HIGH/CRITICAL parent artifact', path: '/supply-chain' },
];

function getBreadcrumbs(pathname) {
  if (pathname.startsWith('/scans/') && pathname.endsWith('/progress')) {
    return [
      { label: 'Scan History', path: '/scans' },
      { label: 'Live Progress' },
    ];
  }
  if (pathname.startsWith('/scans/')) {
    return [
      { label: 'Scan History', path: '/scans' },
      { label: 'Scan Report' },
    ];
  }
  if (pathname.startsWith('/artifacts/')) {
    return [
      { label: 'Artifact Registry', path: '/artifacts' },
      { label: 'Artifact Details' },
    ];
  }
  if (pathname.startsWith('/investigations/')) {
    return [
      { label: 'Vulnerability Analysis', path: '/vulnerabilities' },
      { label: 'Investigation Workspace' },
    ];
  }
  const found = ALL_PAGES.find((p) => pathname === p.path);
  if (found) {
    return [{ label: found.section }, { label: found.label, path: found.path }];
  }
  return [{ label: 'Workspace' }];
}

function getRiskColor(level) {
  const r = (level || '').toUpperCase();
  if (r === 'CRITICAL') return { color: '#ef4444', bg: 'rgba(239,68,68,0.14)' };
  if (r === 'HIGH') return { color: '#f97316', bg: 'rgba(249,115,22,0.14)' };
  if (r === 'MEDIUM') return { color: '#eab308', bg: 'rgba(234,179,8,0.14)' };
  return { color: '#10b981', bg: 'rgba(16,185,129,0.14)' };
}

function SectionLabel({ children, isCollapsed }) {
  if (isCollapsed) {
    return <div style={{ height: 1, background: 'var(--color-border)', margin: '0.45rem 0.5rem', opacity: 0.7 }} />;
  }
  return (
    <div
      style={{
        fontSize: '0.66rem',
        fontWeight: 700,
        textTransform: 'uppercase',
        letterSpacing: '0.09em',
        color: 'var(--color-text-muted)',
        padding: '0 0.75rem',
        marginBottom: '0.3rem',
        marginTop: '0.35rem',
      }}
    >
      {children}
    </div>
  );
}

function NavItem({ item, unreadCount, isCollapsed, onHoverItem, onLeaveItem }) {
  const Icon = item.icon;
  return (
    <NavLink
      to={item.path}
      end={item.path === '/dashboard'}
      className={`nav-menu-item ${isCollapsed ? 'nav-menu-item--collapsed' : ''}`}
      style={({ isActive }) => ({
        display: 'flex',
        alignItems: 'center',
        justifyContent: isCollapsed ? 'center' : 'flex-start',
        gap: isCollapsed ? 0 : '0.65rem',
        padding: isCollapsed ? '0.52rem 0' : '0.5rem 0.75rem',
        width: isCollapsed ? 42 : '100%',
        height: isCollapsed ? 40 : 'auto',
        margin: isCollapsed ? '0.08rem auto' : '0',
        borderRadius: 9,
        fontSize: '0.82rem',
        fontWeight: isActive ? 600 : 500,
        color: isActive ? '#ffffff' : 'var(--color-text-muted)',
        background: isActive ? 'var(--color-primary)' : 'transparent',
        boxShadow: isActive ? '0 2px 8px rgba(59, 130, 246, 0.25)' : 'none',
        textDecoration: 'none',
        position: 'relative',
      })}
      onMouseEnter={(e) => {
        if (!e.currentTarget.classList.contains('active')) {
          e.currentTarget.style.background = 'var(--color-btn-ghost-bg)';
          e.currentTarget.style.color = 'var(--color-text)';
        }
        if (isCollapsed && onHoverItem) onHoverItem(item, e);
      }}
      onMouseLeave={(e) => {
        if (!e.currentTarget.classList.contains('active')) {
          e.currentTarget.style.background = 'transparent';
          e.currentTarget.style.color = 'var(--color-text-muted)';
        }
        if (isCollapsed && onLeaveItem) onLeaveItem();
      }}
    >
      {({ isActive }) => (
        <>
          <Icon
            size={isCollapsed ? 18 : 16}
            className="nav-item-icon"
            style={{ color: isActive ? '#ffffff' : 'var(--color-text-muted)', flexShrink: 0 }}
          />
          {!isCollapsed && (
            <span
              style={{
                color: isActive ? '#ffffff' : 'var(--color-text)',
                flex: 1,
                minWidth: 0,
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              {item.label}
            </span>
          )}
          {item.hasBadge && unreadCount > 0 && (
            isCollapsed ? (
              <span
                style={{
                  position: 'absolute',
                  top: 7,
                  right: 7,
                  width: 7,
                  height: 7,
                  borderRadius: '50%',
                  background: '#ef4444',
                  boxShadow: '0 0 0 2px var(--color-sidebar-bg)',
                }}
              />
            ) : (
              <span
                style={{
                  background: isActive ? 'rgba(255,255,255,0.22)' : '#ef4444',
                  color: '#ffffff',
                  fontSize: '0.66rem',
                  fontWeight: 700,
                  padding: '0.1rem 0.42rem',
                  borderRadius: 999,
                  minWidth: 18,
                  textAlign: 'center',
                }}
              >
                {unreadCount}
              </span>
            )
          )}
        </>
      )}
    </NavLink>
  );
}

export default function Layout({ children }) {
  const { user, logout, isAdmin } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();

  const [navOpen, setNavOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => {
    try {
      return localStorage.getItem('aisecguard-sidebar-collapsed') === 'true';
    } catch {
      return false;
    }
  });
  const [hoveredNav, setHoveredNav] = useState(null);

  const [unreadCount, setUnreadCount] = useState(0);
  const [recentNotifications, setRecentNotifications] = useState([]);
  const [notificationOpen, setNotificationOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);

  const searchContainerRef = useRef(null);
  const searchInputRef = useRef(null);
  const notificationDropdownRef = useRef(null);
  const profileDropdownRef = useRef(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [cachedScans, setCachedScans] = useState(() => {
    try {
      return deviceCache.getScans() || [];
    } catch {
      return [];
    }
  });

  const [lastPath, setLastPath] = useState(location.pathname);
  if (location.pathname !== lastPath) {
    setLastPath(location.pathname);
    setNavOpen(false);
    setNotificationOpen(false);
    setProfileOpen(false);
    setHoveredNav(null);
  }

  const toggleSidebar = () => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('aisecguard-sidebar-collapsed', String(next));
      } catch {
        // storage unavailable
      }
      return next;
    });
  };

  useEffect(() => {
    let active = true;
    const syncHeaderData = async () => {
      try {
        const [notifRes, scanRes] = await Promise.allSettled([
          notificationsApi.list(),
          scansApi.list({ limit: 40 }),
        ]);
        if (!active) return;
        if (notifRes.status === 'fulfilled') {
          setUnreadCount(notifRes.value.data?.unread_count ?? 0);
          setRecentNotifications((notifRes.value.data?.notifications || []).slice(0, 4));
        }
        if (scanRes.status === 'fulfilled' && scanRes.value.data?.scans) {
          setCachedScans(scanRes.value.data.scans);
        }
      } catch {
        // silent background sync
      }
    };
    syncHeaderData();
    const timer = window.setInterval(syncHeaderData, 30000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [location.pathname]);

  useEffect(() => {
    const onOutside = (e) => {
      if (searchContainerRef.current && !searchContainerRef.current.contains(e.target)) setSearchOpen(false);
      if (notificationDropdownRef.current && !notificationDropdownRef.current.contains(e.target)) setNotificationOpen(false);
      if (profileDropdownRef.current && !profileDropdownRef.current.contains(e.target)) setProfileOpen(false);
    };
    const onKey = (e) => {
      if (
        (e.key === '/' || ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k')) &&
        !['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)
      ) {
        e.preventDefault();
        searchInputRef.current?.focus();
        setSearchOpen(true);
      } else if (e.key === 'Escape') {
        setSearchOpen(false);
        setNotificationOpen(false);
        setProfileOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      window.removeEventListener('keydown', onKey);
    };
  }, []);

  const query = searchQuery.trim().toLowerCase();
  const filteredPages = useMemo(() => {
    if (!query) return ALL_PAGES.slice(0, 5);
    return ALL_PAGES.filter((p) => p.label.toLowerCase().includes(query) || p.section.toLowerCase().includes(query)).slice(0, 5);
  }, [query]);

  const filteredScans = useMemo(() => {
    if (!query) return cachedScans.slice(0, 4);
    return cachedScans
      .filter((s) => {
        const fname = s.artifact?.original_filename?.toLowerCase() || '';
        const sha = s.artifact?.sha256?.toLowerCase() || '';
        const risk = s.risk_level?.toLowerCase() || '';
        return fname.includes(query) || sha.includes(query) || risk.includes(query) || s.id?.toLowerCase().includes(query);
      })
      .slice(0, 5);
  }, [cachedScans, query]);

  const filteredRules = useMemo(() => {
    if (!query) return [];
    return KNOWN_RULES.filter(
      (r) => r.id.toLowerCase().includes(query) || r.label.toLowerCase().includes(query) || r.desc.toLowerCase().includes(query)
    ).slice(0, 3);
  }, [query]);

  const handleSearchKeyDown = (e) => {
    if (e.key !== 'Enter' || !query) return;
    e.preventDefault();
    if (filteredScans.length > 0) navigate(`/scans/${filteredScans[0].id}`);
    else if (filteredPages.length > 0) navigate(filteredPages[0].path);
    else if (filteredRules.length > 0) navigate(filteredRules[0].path);
    else navigate(`/scans?search=${encodeURIComponent(query)}`);
    setSearchOpen(false);
    setSearchQuery('');
  };

  const handleNotificationItemClick = async (item) => {
    if (!item.is_read) {
      try {
        await notificationsApi.markAsRead(item.id);
        setUnreadCount((c) => Math.max(0, c - 1));
        setRecentNotifications((prev) => prev.map((n) => (n.id === item.id ? { ...n, is_read: true } : n)));
      } catch {
        // silent
      }
    }
    setNotificationOpen(false);
    navigate(item.link || '/notifications');
  };

  const handleMarkAllRead = async () => {
    try {
      await notificationsApi.markAllAsRead();
      setUnreadCount(0);
      setRecentNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
    } catch {
      // silent
    }
  };

  const handleLogout = () => {
    logout();
    toast.info('Signed out successfully.');
    navigate('/login');
  };

  const breadcrumbs = getBreadcrumbs(location.pathname);
  const canScan = user?.role !== 'AUDITOR';

  return (
    <MotionConfig reducedMotion="user">
      <div style={{ display: 'flex', height: '100vh', width: '100vw', overflow: 'hidden', background: 'var(--color-bg)', color: 'var(--color-text)' }}>
        {navOpen && <div className="app-sidebar-backdrop" onClick={() => setNavOpen(false)} aria-hidden="true" />}

        {/* ── Sidebar ─────────────────────────────────────────────── */}
        <aside className={`app-sidebar ${navOpen ? 'app-sidebar--open' : ''} ${sidebarCollapsed ? 'app-sidebar--desktop-collapsed' : ''}`}>
          {/* Brand Header */}
          <div
            style={{
              padding: sidebarCollapsed ? '0.9rem 0.4rem' : '1rem 1rem',
              borderBottom: '1px solid var(--color-border)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: sidebarCollapsed ? 'center' : 'space-between',
              gap: '0.5rem',
              height: 60,
              flexShrink: 0,
            }}
          >
            <Link
              to="/dashboard"
              style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', textDecoration: 'none', minWidth: 0 }}
            >
              <img
                src="/logos/logo-icon.png"
                alt="AISecGuard"
                style={{ width: 32, height: 32, borderRadius: 8, objectFit: 'contain', flexShrink: 0 }}
              />
              {!sidebarCollapsed && (
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 800, fontSize: '0.96rem', color: 'var(--color-text)', letterSpacing: '-0.02em', lineHeight: 1.15 }}>
                    AISecGuard
                  </div>
                  <div style={{ fontSize: '0.66rem', color: 'var(--color-text-muted)', fontWeight: 600 }}>
                    Analyst Console
                  </div>
                </div>
              )}
            </Link>

            {!sidebarCollapsed && (
              <button
                type="button"
                onClick={() => (window.innerWidth <= 900 ? setNavOpen(false) : toggleSidebar())}
                aria-label="Collapse sidebar"
                style={{
                  background: 'var(--color-btn-ghost-bg)',
                  border: '1px solid var(--color-border)',
                  borderRadius: 7,
                  width: 30,
                  height: 30,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: 'var(--color-text-muted)',
                  cursor: 'pointer',
                  flexShrink: 0,
                }}
              >
                <span className="mobile-only"><X size={16} /></span>
                <span className="desktop-only"><PanelLeftClose size={15} /></span>
              </button>
            )}
          </div>

          {/* Nav Groups */}
          <div
            style={{
              padding: sidebarCollapsed ? '0.75rem 0.35rem' : '0.8rem 0.65rem',
              flex: 1,
              overflowY: 'auto',
              overflowX: 'hidden',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.85rem',
            }}
          >
            {[
              { title: 'Main Menu', items: MAIN_MENU },
              { title: 'Security Analysis', items: SECURITY_ANALYSIS_MENU },
              { title: 'Workspace', items: WORKSPACE_MENU },
              { title: 'System', items: SYSTEM_MENU },
            ].map((group) => (
              <div key={group.title} style={group.title === 'System' ? { marginTop: 'auto', paddingTop: '0.4rem' } : undefined}>
                <SectionLabel isCollapsed={sidebarCollapsed}>{group.title}</SectionLabel>
                <nav style={{ display: 'flex', flexDirection: 'column', gap: '0.14rem' }}>
                  {group.items.map((item) => (
                    <NavItem
                      key={item.path}
                      item={item}
                      unreadCount={unreadCount}
                      isCollapsed={sidebarCollapsed}
                      onHoverItem={(it, e) => {
                        const rect = e.currentTarget.getBoundingClientRect();
                        setHoveredNav({
                          label: it.label,
                          top: rect.top + rect.height / 2,
                          left: rect.right + 12,
                          unreadCount: it.hasBadge ? unreadCount : 0,
                        });
                      }}
                      onLeaveItem={() => setHoveredNav(null)}
                    />
                  ))}
                </nav>
              </div>
            ))}
          </div>

          {/* Sidebar Role / Expand Footer */}
          {sidebarCollapsed && (
            <div style={{ padding: '0.65rem 0.35rem', borderTop: '1px solid var(--color-border)', display: 'flex', justifyContent: 'center' }}>
              <button
                type="button"
                onClick={toggleSidebar}
                aria-label="Expand sidebar"
                title="Expand sidebar"
                style={{
                  width: 40,
                  height: 38,
                  borderRadius: 8,
                  border: '1px solid var(--color-border)',
                  background: 'var(--color-btn-ghost-bg)',
                  color: 'var(--color-text-muted)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                }}
              >
                <PanelLeftOpen size={16} />
              </button>
            </div>
          )}
        </aside>

        {/* ── Main Content Column ──────────────────────────────────── */}
        <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
          {/* Top Bar */}
          <header
            className="app-topbar"
            style={{
              height: 60,
              minHeight: 60,
              background: 'var(--color-topbar-bg)',
              borderBottom: '1px solid var(--color-border)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '0 1.25rem',
              gap: '1rem',
            }}
          >
            {/* Left: Menu trigger + Breadcrumb */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', minWidth: 0 }}>
              <button
                type="button"
                className="app-menu-button"
                onClick={() => (window.innerWidth <= 900 ? setNavOpen((v) => !v) : toggleSidebar())}
                aria-label="Toggle navigation"
              >
                {navOpen ? <X size={17} /> : sidebarCollapsed ? <PanelLeftOpen size={17} /> : <Menu size={17} className="mobile-only" />}
                {!navOpen && !sidebarCollapsed && <PanelLeftClose size={17} className="desktop-only" />}
              </button>

              <nav aria-label="Breadcrumb" style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.8rem', minWidth: 0 }}>
                <Link to="/dashboard" style={{ color: 'var(--color-text-muted)', textDecoration: 'none', fontWeight: 500 }}>
                  AISecGuard
                </Link>
                {breadcrumbs.map((crumb, idx) => (
                  <span key={`${crumb.label}-${idx}`} style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', minWidth: 0 }}>
                    <ChevronRight size={13} style={{ color: 'var(--color-text-muted)', flexShrink: 0 }} />
                    {crumb.path && idx < breadcrumbs.length - 1 ? (
                      <Link to={crumb.path} style={{ color: 'var(--color-text-muted)', textDecoration: 'none', fontWeight: 500 }}>
                        {crumb.label}
                      </Link>
                    ) : (
                      <span
                        style={{
                          color: idx === breadcrumbs.length - 1 ? 'var(--color-text)' : 'var(--color-text-muted)',
                          fontWeight: idx === breadcrumbs.length - 1 ? 600 : 500,
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        {crumb.label}
                      </span>
                    )}
                  </span>
                ))}
              </nav>
            </div>

            {/* Center: Global Search */}
            <div ref={searchContainerRef} className="topbar-search-container" style={{ flex: 1, maxWidth: 420, position: 'relative' }}>
              <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                <Search size={14} style={{ position: 'absolute', left: '0.8rem', color: 'var(--color-text-muted)', pointerEvents: 'none' }} />
                <input
                  ref={searchInputRef}
                  type="text"
                  placeholder="Search artifacts, scans, rule IDs…"
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setSearchOpen(true);
                  }}
                  onFocus={() => setSearchOpen(true)}
                  onKeyDown={handleSearchKeyDown}
                  className="input"
                  style={{
                    paddingLeft: '2.2rem',
                    paddingRight: searchQuery ? '3.8rem' : '2.2rem',
                    paddingTop: '0.42rem',
                    paddingBottom: '0.42rem',
                    fontSize: '0.81rem',
                    background: 'var(--color-btn-ghost-bg)',
                  }}
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label="Clear search"
                    style={{ position: 'absolute', right: '2rem', background: 'none', border: 'none', color: 'var(--color-text-muted)', cursor: 'pointer' }}
                  >
                    <X size={13} />
                  </button>
                )}
                <kbd
                  style={{
                    position: 'absolute',
                    right: '0.65rem',
                    fontSize: '0.68rem',
                    fontWeight: 700,
                    color: 'var(--color-text-muted)',
                    background: 'var(--color-surface)',
                    border: '1px solid var(--color-border)',
                    padding: '0.08rem 0.35rem',
                    borderRadius: 4,
                    pointerEvents: 'none',
                  }}
                >
                  /
                </kbd>
              </div>

              {searchOpen && (
                <div
                  style={{
                    position: 'absolute',
                    top: 'calc(100% + 6px)',
                    left: 0,
                    right: 0,
                    background: 'var(--color-surface)',
                    border: '1px solid var(--color-border)',
                    borderRadius: 12,
                    boxShadow: '0 16px 36px rgba(0,0,0,0.22)',
                    maxHeight: 420,
                    overflowY: 'auto',
                    zIndex: 1000,
                    padding: '0.45rem 0',
                  }}
                >
                  {filteredPages.length > 0 && (
                    <div>
                      <div style={{ fontSize: '0.66rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.07em', color: 'var(--color-text-muted)', padding: '0.3rem 0.85rem' }}>
                        Pages
                      </div>
                      {filteredPages.map((p) => {
                        const PIcon = p.icon;
                        return (
                          <button
                            key={p.path}
                            type="button"
                            onClick={() => {
                              navigate(p.path);
                              setSearchOpen(false);
                              setSearchQuery('');
                            }}
                            style={{
                              width: '100%',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              gap: '0.6rem',
                              padding: '0.45rem 0.85rem',
                              background: 'none',
                              border: 'none',
                              color: 'var(--color-text)',
                              cursor: 'pointer',
                              textAlign: 'left',
                              fontSize: '0.8rem',
                            }}
                            className="table-row-hover"
                          >
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.55rem' }}>
                              <PIcon size={14} style={{ color: 'var(--color-primary)' }} />
                              <span style={{ fontWeight: 600 }}>{p.label}</span>
                              <span style={{ fontSize: '0.72rem', color: 'var(--color-text-muted)' }}>· {p.section}</span>
                            </span>
                            <ArrowRight size={12} style={{ color: 'var(--color-text-muted)' }} />
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {filteredScans.length > 0 && (
                    <div style={{ borderTop: '1px solid var(--color-border)', marginTop: '0.35rem', paddingTop: '0.35rem' }}>
                      <div style={{ fontSize: '0.66rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.07em', color: 'var(--color-text-muted)', padding: '0.3rem 0.85rem' }}>
                        Recent Scans & Artifacts
                      </div>
                      {filteredScans.map((s) => {
                        const r = getRiskColor(s.risk_level);
                        return (
                          <button
                            key={s.id}
                            type="button"
                            onClick={() => {
                              navigate(`/scans/${s.id}`);
                              setSearchOpen(false);
                              setSearchQuery('');
                            }}
                            style={{
                              width: '100%',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              gap: '0.6rem',
                              padding: '0.45rem 0.85rem',
                              background: 'none',
                              border: 'none',
                              color: 'var(--color-text)',
                              cursor: 'pointer',
                              textAlign: 'left',
                              fontSize: '0.8rem',
                            }}
                          >
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem', minWidth: 0 }}>
                              <Activity size={13} style={{ color: 'var(--color-primary)', flexShrink: 0 }} />
                              <span style={{ fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                {s.artifact?.original_filename || `Scan ${s.id.slice(0, 8)}`}
                              </span>
                            </span>
                            <span style={{ fontSize: '0.68rem', fontWeight: 700, padding: '0.12rem 0.45rem', borderRadius: 4, color: r.color, background: r.bg }}>
                              {s.risk_level || 'UNKNOWN'}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {filteredRules.length > 0 && (
                    <div style={{ borderTop: '1px solid var(--color-border)', marginTop: '0.35rem', paddingTop: '0.35rem' }}>
                      <div style={{ fontSize: '0.66rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.07em', color: 'var(--color-text-muted)', padding: '0.3rem 0.85rem' }}>
                        Security Rules
                      </div>
                      {filteredRules.map((rule) => (
                        <button
                          key={rule.id}
                          type="button"
                          onClick={() => {
                            navigate(rule.path);
                            setSearchOpen(false);
                            setSearchQuery('');
                          }}
                          style={{
                            width: '100%',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '0.55rem',
                            padding: '0.45rem 0.85rem',
                            background: 'none',
                            border: 'none',
                            color: 'var(--color-text)',
                            cursor: 'pointer',
                            textAlign: 'left',
                            fontSize: '0.8rem',
                          }}
                        >
                          <span className="font-mono" style={{ fontSize: '0.7rem', fontWeight: 700, color: '#ef4444' }}>{rule.id}</span>
                          <span style={{ fontWeight: 600 }}>{rule.label}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Right Actions: Live Clock, Notifications, Theme, New Scan, User Profile */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexShrink: 0 }}>
              <LiveClock />
              {/* Notifications */}
              <div ref={notificationDropdownRef} style={{ position: 'relative' }}>
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => setNotificationOpen((o) => !o)}
                  aria-label="Notifications"
                  style={{ width: 36, height: 36, padding: 0, position: 'relative' }}
                >
                  <Bell size={16} />
                  {unreadCount > 0 && (
                    <span
                      style={{
                        position: 'absolute',
                        top: 6,
                        right: 6,
                        width: 7,
                        height: 7,
                        borderRadius: '50%',
                        background: '#ef4444',
                      }}
                    />
                  )}
                </button>

                {notificationOpen && (
                  <div
                    style={{
                      position: 'absolute',
                      top: 'calc(100% + 8px)',
                      right: 0,
                      width: 340,
                      maxWidth: 'calc(100vw - 24px)',
                      background: 'var(--color-surface)',
                      border: '1px solid var(--color-border)',
                      borderRadius: 12,
                      boxShadow: '0 16px 36px rgba(0,0,0,0.22)',
                      zIndex: 1050,
                      overflow: 'hidden',
                    }}
                  >
                    <div style={{ padding: '0.7rem 0.9rem', borderBottom: '1px solid var(--color-border)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', background: 'var(--color-table-header-bg)' }}>
                      <span style={{ fontWeight: 700, fontSize: '0.82rem' }}>Notifications ({unreadCount} unread)</span>
                      {unreadCount > 0 && (
                        <button type="button" onClick={handleMarkAllRead} style={{ background: 'none', border: 'none', color: 'var(--color-primary)', fontSize: '0.72rem', fontWeight: 600, cursor: 'pointer' }}>
                          Mark all read
                        </button>
                      )}
                    </div>
                    <div style={{ maxHeight: 300, overflowY: 'auto' }}>
                      {recentNotifications.length === 0 ? (
                        <div style={{ padding: '1.5rem', textAlign: 'center', fontSize: '0.8rem', color: 'var(--color-text-muted)' }}>
                          No recent security alerts.
                        </div>
                      ) : (
                        recentNotifications.map((n) => (
                          <button
                            key={n.id}
                            type="button"
                            onClick={() => handleNotificationItemClick(n)}
                            style={{
                              width: '100%',
                              textAlign: 'left',
                              padding: '0.7rem 0.9rem',
                              borderBottom: '1px solid var(--color-border)',
                              background: n.is_read ? 'transparent' : 'var(--color-primary-light)',
                              borderLeft: 'none',
                              borderRight: 'none',
                              borderTop: 'none',
                              cursor: 'pointer',
                              display: 'flex',
                              gap: '0.6rem',
                            }}
                          >
                            <CheckCircle2 size={14} style={{ color: n.severity === 'CRITICAL' ? '#ef4444' : 'var(--color-primary)', flexShrink: 0, marginTop: 2 }} />
                            <div style={{ minWidth: 0 }}>
                              <div style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--color-text)' }}>{n.title}</div>
                              <div style={{ fontSize: '0.72rem', color: 'var(--color-text-muted)', marginTop: 2 }}>{n.message}</div>
                            </div>
                          </button>
                        ))
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setNotificationOpen(false);
                        navigate('/notifications');
                      }}
                      style={{
                        width: '100%',
                        padding: '0.6rem',
                        background: 'var(--color-table-header-bg)',
                        border: 'none',
                        borderTop: '1px solid var(--color-border)',
                        color: 'var(--color-primary)',
                        fontSize: '0.76rem',
                        fontWeight: 600,
                        cursor: 'pointer',
                      }}
                    >
                      Open Notification Center →
                    </button>
                  </div>
                )}
              </div>

              {/* Theme Toggle */}
              <button
                id="btn-theme-toggle"
                type="button"
                className="btn btn-ghost"
                onClick={toggleTheme}
                aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
                title={`Switch to ${theme === 'dark' ? 'Light' : 'Dark'} mode`}
                style={{ width: 36, height: 36, padding: 0 }}
              >
                {theme === 'dark' ? <Sun size={16} style={{ color: '#fbbf24' }} /> : <Moon size={16} style={{ color: '#4f46e5' }} />}
              </button>

              {/* New Scan Shortcut */}
              {canScan && (
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => navigate('/upload')}
                  style={{ fontSize: '0.8rem', padding: '0.44rem 0.85rem' }}
                >
                  <UploadCloud size={15} />
                  <span className="desktop-only">New Scan</span>
                </button>
              )}

              {/* User Profile Menu */}
              <div ref={profileDropdownRef} style={{ position: 'relative' }}>
                <button
                  type="button"
                  onClick={() => setProfileOpen((o) => !o)}
                  aria-label="User profile menu"
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.5rem',
                    padding: '0.25rem 0.55rem 0.25rem 0.3rem',
                    borderRadius: 999,
                    border: '1px solid var(--color-border)',
                    background: 'var(--color-surface)',
                    color: 'var(--color-text)',
                    cursor: 'pointer',
                  }}
                >
                  <span
                    style={{
                      width: 28,
                      height: 28,
                      borderRadius: '50%',
                      background: 'var(--color-primary)',
                      color: '#fff',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: '0.75rem',
                      fontWeight: 700,
                    }}
                  >
                    {(user?.full_name || user?.email || 'A')[0].toUpperCase()}
                  </span>
                  <span className="desktop-only" style={{ fontSize: '0.78rem', fontWeight: 600, maxWidth: 110, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {user?.full_name || 'Analyst'}
                  </span>
                </button>

                {profileOpen && (
                  <div
                    style={{
                      position: 'absolute',
                      top: 'calc(100% + 8px)',
                      right: 0,
                      width: 236,
                      background: 'var(--color-surface)',
                      border: '1px solid var(--color-border)',
                      borderRadius: 12,
                      boxShadow: '0 16px 36px rgba(0,0,0,0.22)',
                      zIndex: 1050,
                      overflow: 'hidden',
                    }}
                  >
                    <div style={{ padding: '0.85rem 1rem', borderBottom: '1px solid var(--color-border)', background: 'var(--color-table-header-bg)' }}>
                      <div style={{ fontSize: '0.84rem', fontWeight: 700, color: 'var(--color-text)' }}>
                        {user?.full_name || 'Security Analyst'}
                      </div>
                      <div style={{ fontSize: '0.72rem', color: 'var(--color-text-muted)', marginTop: 2, overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {user?.email || 'Guest Session'}
                      </div>
                      <span
                        style={{
                          display: 'inline-block',
                          marginTop: '0.45rem',
                          fontSize: '0.65rem',
                          fontWeight: 700,
                          textTransform: 'uppercase',
                          padding: '0.12rem 0.45rem',
                          borderRadius: 4,
                          background: 'var(--color-primary-light)',
                          color: 'var(--color-primary)',
                        }}
                      >
                        {user?.role || 'ANALYST'}
                      </span>
                    </div>

                    <div style={{ padding: '0.35rem' }}>
                      <button
                        type="button"
                        onClick={() => { setProfileOpen(false); navigate('/settings'); }}
                        style={{ width: '100%', display: 'flex', alignItems: 'center', gap: '0.55rem', padding: '0.5rem 0.7rem', background: 'none', border: 'none', color: 'var(--color-text)', fontSize: '0.8rem', borderRadius: 7, cursor: 'pointer' }}
                      >
                        <UserIcon size={14} style={{ color: 'var(--color-text-muted)' }} />
                        <span>Account & API Keys</span>
                      </button>
                      {isAdmin && (
                        <button
                          type="button"
                          onClick={() => { setProfileOpen(false); navigate('/admin/dashboard'); }}
                          style={{ width: '100%', display: 'flex', alignItems: 'center', gap: '0.55rem', padding: '0.5rem 0.7rem', background: 'none', border: 'none', color: 'var(--color-primary)', fontSize: '0.8rem', fontWeight: 600, borderRadius: 7, cursor: 'pointer' }}
                        >
                          <Shield size={14} />
                          <span>Admin Portal</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={handleLogout}
                        style={{ width: '100%', display: 'flex', alignItems: 'center', gap: '0.55rem', padding: '0.5rem 0.7rem', background: 'none', border: 'none', color: '#ef4444', fontSize: '0.8rem', fontWeight: 600, borderRadius: 7, cursor: 'pointer' }}
                      >
                        <LogOut size={14} />
                        <span>Sign out</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </header>

          {/* Main Workspace Scroll Area */}
          <main className="app-main" style={{ flex: 1, overflowY: 'auto', background: 'var(--color-bg)' }}>
            {children}
          </main>
        </div>

        {/* Collapsed Sidebar Tooltip */}
        {sidebarCollapsed && hoveredNav && (
          <div
            className="sidebar-floating-tooltip"
            style={{ position: 'fixed', top: hoveredNav.top, left: hoveredNav.left, transform: 'translateY(-50%)' }}
          >
            <span>{hoveredNav.label}</span>
            {hoveredNav.unreadCount > 0 && (
              <span style={{ background: '#ef4444', color: '#fff', fontSize: '0.65rem', fontWeight: 700, padding: '0.1rem 0.4rem', borderRadius: 10 }}>
                {hoveredNav.unreadCount}
              </span>
            )}
          </div>
        )}
      </div>
    </MotionConfig>
  );
}
