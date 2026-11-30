/**
 * AISecGuard — Root Application Router
 * Provides ThemeProvider, ToastProvider, AuthProvider, AdminAuthProvider,
 * protected user application shell, dedicated admin control portal shell,
 * public homepage, login/register, and route authorization.
 */

import { useEffect, useState } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { AdminAuthProvider, useAdminAuth } from './admin/context/AdminAuthContext';
import { ThemeProvider } from './context/ThemeContext';
import { ToastProvider } from './context/ToastContext';
import Layout from './components/Layout';
import AdminLayout from './admin/components/AdminLayout';

// Public & User Portal Pages
import HomePage from './pages/HomePage';
import ErrorPage from './pages/ErrorPage';
import LoginPage from './pages/LoginPage';
import RegisterPage from './pages/RegisterPage';
import DashboardPage from './pages/DashboardPage';
import UploadPage from './pages/UploadPage';
import ScansPage from './pages/ScansPage';
import ScanDetailPage from './pages/ScanDetailPage';
import QuarantinePage from './pages/QuarantinePage';
import SupplyChainPage from './pages/SupplyChainPage';
import SettingsPage from './pages/SettingsPage';
import ScanProgressPage from './pages/ScanProgressPage';
import ArtifactRegistryPage from './pages/ArtifactRegistryPage';
import ReportsPage from './pages/ReportsPage';
import VulnerabilitiesPage from './pages/VulnerabilitiesPage';
import ModelAnalysisPage from './pages/ModelAnalysisPage';
import DatasetAnalysisPage from './pages/DatasetAnalysisPage';
import DependencyAnalysisPage from './pages/DependencyAnalysisPage';
import IntegrityProvenancePage from './pages/IntegrityProvenancePage';
import NotificationsPage from './pages/NotificationsPage';
import ActivityLogsPage from './pages/ActivityLogsPage';
import SecurityPoliciesPage from './pages/SecurityPoliciesPage';
import AboutPage from './pages/AboutPage';
import InvestigationPage from './pages/InvestigationPage';

// Admin Control Portal Pages
import AdminLoginPage from './admin/pages/AdminLoginPage';
import AdminDashboardPage from './admin/pages/AdminDashboardPage';
import AdminUsersPage from './admin/pages/AdminUsersPage';
import AdminRolesPage from './admin/pages/AdminRolesPage';
import AdminActivityLogsPage from './admin/pages/AdminActivityLogsPage';
import AdminAuditReportsPage from './admin/pages/AdminAuditReportsPage';
import AdminSecurityEventsPage from './admin/pages/AdminSecurityEventsPage';
import AdminLoginHistoryPage from './admin/pages/AdminLoginHistoryPage';
import AdminSettingsPage from './admin/pages/AdminSettingsPage';
import AdminSecurityPoliciesPage from './admin/pages/AdminSecurityPoliciesPage';
import AdminScanConfigPage from './admin/pages/AdminScanConfigPage';
import AdminSystemHealthPage from './admin/pages/AdminSystemHealthPage';
import AdminBackupsPage from './admin/pages/AdminBackupsPage';

function NetworkStatusBanner() {
  const [offlineMsg, setOfflineMsg] = useState(null);

  useEffect(() => {
    const onNetError = (e) => {
      setOfflineMsg(e?.detail?.message || 'Unable to reach AISecGuard backend service.');
    };
    const onNetOk = () => setOfflineMsg(null);
    const onOffline = () => setOfflineMsg('Your browser appears offline. Waiting for connection…');
    const onOnline = () => setOfflineMsg(null);

    window.addEventListener('aisecguard:network-error', onNetError);
    window.addEventListener('aisecguard:network-ok', onNetOk);
    window.addEventListener('offline', onOffline);
    window.addEventListener('online', onOnline);
    return () => {
      window.removeEventListener('aisecguard:network-error', onNetError);
      window.removeEventListener('aisecguard:network-ok', onNetOk);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('online', onOnline);
    };
  }, []);

  if (!offlineMsg) return null;

  return (
    <div
      role="status"
      style={{
        position: 'fixed',
        bottom: '1rem',
        right: '1rem',
        zIndex: 9999,
        display: 'flex',
        alignItems: 'center',
        gap: '0.75rem',
        padding: '0.75rem 1rem',
        borderRadius: 12,
        background: '#1e1b4b',
        color: '#fef3c7',
        border: '1px solid rgba(245, 158, 11, 0.45)',
        boxShadow: '0 12px 28px rgba(0,0,0,0.35)',
        fontSize: '0.82rem',
        fontWeight: 600,
        maxWidth: 420,
      }}
    >
      <span>{offlineMsg}</span>
      <button
        type="button"
        onClick={() => window.location.reload()}
        style={{
          background: '#f59e0b',
          color: '#111827',
          border: 'none',
          borderRadius: 6,
          padding: '0.25rem 0.6rem',
          fontSize: '0.75rem',
          fontWeight: 700,
          cursor: 'pointer',
          flexShrink: 0,
        }}
      >
        Retry
      </button>
    </div>
  );
}

/**
 * Authentication and authorization guard wrapping protected user dashboard pages.
 * Redirects unauthenticated sessions to /login, or displays network recovery view if server is offline.
 */
function AppShell({ children }) {
  const { loading, isAuthenticated, networkError, retryAuth } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', height: '100vh', gap: '1rem', background: 'var(--color-bg)' }}>
        <span className="spinner" style={{ width: 36, height: 36 }} />
        <span style={{ color: 'var(--color-text-muted)', fontSize: '0.85rem' }}>Verifying security credentials…</span>
      </div>
    );
  }

  if (networkError && !isAuthenticated) {
    return <ErrorPage mode="network" message={networkError} onRetry={retryAuth} />;
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  return <Layout>{children}</Layout>;
}

/**
 * Privileged security guard wrapping administrative control portal pages.
 * Enforces Super-Admin / Admin role authentication and redirects unauthorized sessions to /admin/login.
 */
function AdminShell({ children }) {
  const { loading, isAdminAuthenticated } = useAdminAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', height: '100vh', gap: '1rem', background: '#0b1120', color: '#94a3b8' }}>
        <span className="spinner" style={{ width: 36, height: 36 }} />
        <span style={{ fontSize: '0.85rem' }}>Verifying administrative security credentials…</span>
      </div>
    );
  }

  if (!isAdminAuthenticated) {
    return <Navigate to="/admin/login" state={{ from: location }} replace />;
  }

  return <AdminLayout>{children}</AdminLayout>;
}

export default function App() {
  return (
    <ThemeProvider>
      <ToastProvider>
        <BrowserRouter>
          <AuthProvider>
            <AdminAuthProvider>
              <NetworkStatusBanner />
              <Routes>
                {/* ── Public pages (no layout) ─────────────────────────── */}
                <Route path="/" element={<HomePage />} />
                <Route path="/login" element={<LoginPage />} />
                <Route path="/register" element={<RegisterPage />} />
                <Route path="/404" element={<ErrorPage mode="404" />} />

                {/* ── Protected User Portal / App Shell pages ───────────── */}
                <Route
                  path="/dashboard"
                  element={
                    <AppShell>
                      <DashboardPage />
                    </AppShell>
                  }
                />
                <Route
                  path="/upload"
                  element={
                    <AppShell>
                      <UploadPage />
                    </AppShell>
                  }
                />
                <Route
                  path="/scans"
                  element={
                    <AppShell>
                      <ScansPage />
                    </AppShell>
                  }
                />
                <Route
                  path="/scans/:scanId"
                  element={
                    <AppShell>
                      <ScanDetailPage />
                    </AppShell>
                  }
                />
                <Route
                  path="/scans/:scanId/progress"
                  element={
                    <AppShell>
                      <ScanProgressPage />
                    </AppShell>
                  }
                />
                <Route
                  path="/quarantine"
                  element={
                    <AppShell>
                      <QuarantinePage />
                    </AppShell>
                  }
                />
                <Route
                  path="/supply-chain"
                  element={
                    <AppShell>
                      <SupplyChainPage />
                    </AppShell>
                  }
                />
                <Route
                  path="/settings"
                  element={
                    <AppShell>
                      <SettingsPage />
                    </AppShell>
                  }
                />
                <Route
                  path="/artifacts"
                  element={
                    <AppShell>
                      <ArtifactRegistryPage />
                    </AppShell>
                  }
                />
                <Route
                  path="/artifacts/:artifactId"
                  element={
                    <AppShell>
                      <ArtifactRegistryPage />
                    </AppShell>
                  }
                />
                <Route
                  path="/reports"
                  element={
                    <AppShell>
                      <ReportsPage />
                    </AppShell>
                  }
                />
                <Route
                  path="/vulnerabilities"
                  element={
                    <AppShell>
                      <VulnerabilitiesPage />
                    </AppShell>
                  }
                />
                <Route
                  path="/investigations/:findingId"
                  element={
                    <AppShell>
                      <InvestigationPage />
                    </AppShell>
                  }
                />
                <Route
                  path="/models"
                  element={
                    <AppShell>
                      <ModelAnalysisPage />
                    </AppShell>
                  }
                />
                <Route
                  path="/datasets"
                  element={
                    <AppShell>
                      <DatasetAnalysisPage />
                    </AppShell>
                  }
                />
                <Route
                  path="/dependencies"
                  element={
                    <AppShell>
                      <DependencyAnalysisPage />
                    </AppShell>
                  }
                />
                <Route
                  path="/integrity"
                  element={
                    <AppShell>
                      <IntegrityProvenancePage />
                    </AppShell>
                  }
                />
                <Route
                  path="/notifications"
                  element={
                    <AppShell>
                      <NotificationsPage />
                    </AppShell>
                  }
                />
                <Route
                  path="/activity-logs"
                  element={
                    <AppShell>
                      <ActivityLogsPage />
                    </AppShell>
                  }
                />
                <Route
                  path="/policies"
                  element={
                    <AppShell>
                      <SecurityPoliciesPage />
                    </AppShell>
                  }
                />
                <Route
                  path="/about"
                  element={
                    <AppShell>
                      <AboutPage />
                    </AppShell>
                  }
                />

                {/* ── Admin Control Portal Routes ───────────────────────── */}
                <Route path="/admin/login" element={<AdminLoginPage />} />
                <Route path="/admin" element={<Navigate to="/admin/dashboard" replace />} />
                <Route
                  path="/admin/dashboard"
                  element={
                    <AdminShell>
                      <AdminDashboardPage />
                    </AdminShell>
                  }
                />
                <Route
                  path="/admin/users"
                  element={
                    <AdminShell>
                      <AdminUsersPage />
                    </AdminShell>
                  }
                />
                <Route
                  path="/admin/roles"
                  element={
                    <AdminShell>
                      <AdminRolesPage />
                    </AdminShell>
                  }
                />
                <Route
                  path="/admin/activity-logs"
                  element={
                    <AdminShell>
                      <AdminActivityLogsPage />
                    </AdminShell>
                  }
                />
                <Route
                  path="/admin/audit-reports"
                  element={
                    <AdminShell>
                      <AdminAuditReportsPage />
                    </AdminShell>
                  }
                />
                <Route
                  path="/admin/security-events"
                  element={
                    <AdminShell>
                      <AdminSecurityEventsPage />
                    </AdminShell>
                  }
                />
                <Route
                  path="/admin/login-history"
                  element={
                    <AdminShell>
                      <AdminLoginHistoryPage />
                    </AdminShell>
                  }
                />
                <Route
                  path="/admin/settings"
                  element={
                    <AdminShell>
                      <AdminSettingsPage />
                    </AdminShell>
                  }
                />
                <Route
                  path="/admin/security-policies"
                  element={
                    <AdminShell>
                      <AdminSecurityPoliciesPage />
                    </AdminShell>
                  }
                />
                <Route
                  path="/admin/scan-configuration"
                  element={
                    <AdminShell>
                      <AdminScanConfigPage />
                    </AdminShell>
                  }
                />
                <Route
                  path="/admin/system-health"
                  element={
                    <AdminShell>
                      <AdminSystemHealthPage />
                    </AdminShell>
                  }
                />
                <Route
                  path="/admin/backups"
                  element={
                    <AdminShell>
                      <AdminBackupsPage />
                    </AdminShell>
                  }
                />

                <Route
                  path="/artifacts/:artifactId"
                  element={
                    <AppShell>
                      <ArtifactRegistryPage />
                    </AppShell>
                  }
                />
                <Route
                  path="/admin/*"
                  element={<ErrorPage mode="404" homePath="/admin/dashboard" homeLabel="Admin Dashboard" />}
                />
                {/* ── Catch-all 404 Page ────────────────────────────────── */}
                <Route path="*" element={<ErrorPage mode="404" />} />
              </Routes>
            </AdminAuthProvider>
          </AuthProvider>
        </BrowserRouter>
      </ToastProvider>
    </ThemeProvider>
  );
}
