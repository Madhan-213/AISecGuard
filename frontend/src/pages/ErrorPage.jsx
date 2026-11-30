/**
 * AISecGuard — ErrorPage (404 Not Found & Network / Server Unreachable views)
 */

import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  AlertOctagon,
  ArrowLeft,
  Home,
  LayoutDashboard,
  RefreshCw,
  WifiOff,
} from 'lucide-react';
import { apiClient } from '../api/client';

export default function ErrorPage({
  mode = '404',
  title,
  message,
  onRetry,
  homePath = '/dashboard',
  homeLabel = 'Back to Dashboard',
}) {
  const navigate = useNavigate();
  const location = useLocation();
  const [retrying, setRetrying] = useState(false);
  const [retryStatus, setRetryStatus] = useState('');

  const isNetwork = mode === 'network';
  const Icon = isNetwork ? WifiOff : AlertOctagon;

  const heading =
    title ||
    (isNetwork ? 'Backend Service Unreachable' : '404 — Security Route Not Found');
  const body =
    message ||
    (isNetwork
      ? 'AISecGuard could not connect to the analysis API server. Verify the backend service is running or check your network connection.'
      : `The requested path "${location.pathname}" does not exist or has been relocated.`);

  const handleRetry = async () => {
    setRetrying(true);
    setRetryStatus('');
    try {
      if (onRetry) {
        await onRetry();
      } else {
        await apiClient.get('/health', { timeout: 6000, _skipAuthRedirect: true });
        window.dispatchEvent(new CustomEvent('aisecguard:network-ok'));
        window.location.reload();
      }
    } catch {
      setRetryStatus('Server is still unreachable. Check API status and try again.');
    } finally {
      setRetrying(false);
    }
  };

  return (
    <div
      style={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '2rem',
        background: 'var(--color-bg)',
        color: 'var(--color-text)',
      }}
    >
      <div
        className="card"
        style={{
          maxWidth: 520,
          width: '100%',
          textAlign: 'center',
          padding: '2.5rem 2rem',
          borderRadius: 20,
          border: '1px solid var(--color-border)',
          background: 'var(--color-surface-card)',
          boxShadow: 'var(--card-shadow)',
        }}
      >
        <div
          style={{
            width: 64,
            height: 64,
            margin: '0 auto 1.25rem',
            borderRadius: 16,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            background: isNetwork ? 'rgba(245, 158, 11, 0.14)' : 'rgba(239, 68, 68, 0.12)',
            border: `1px solid ${isNetwork ? 'rgba(245, 158, 11, 0.3)' : 'rgba(239, 68, 68, 0.25)'}`,
            color: isNetwork ? '#f59e0b' : '#ef4444',
          }}
        >
          <Icon size={30} />
        </div>

        <div
          style={{
            fontSize: '0.72rem',
            fontWeight: 700,
            letterSpacing: '0.1em',
            textTransform: 'uppercase',
            color: isNetwork ? '#f59e0b' : '#8b5cf6',
            marginBottom: '0.5rem',
          }}
        >
          {isNetwork ? 'Connection Interrupted' : 'HTTP 404 · Not Found'}
        </div>

        <h1 style={{ fontSize: '1.45rem', fontWeight: 800, margin: '0 0 0.6rem', color: 'var(--color-text)' }}>
          {heading}
        </h1>

        <p style={{ fontSize: '0.88rem', lineHeight: 1.6, color: 'var(--color-text-muted)', margin: '0 0 1.5rem' }}>
          {body}
        </p>

        {retryStatus && (
          <div
            style={{
              marginBottom: '1.25rem',
              padding: '0.65rem 0.9rem',
              borderRadius: 10,
              background: 'rgba(239, 68, 68, 0.1)',
              border: '1px solid rgba(239, 68, 68, 0.25)',
              color: '#ef4444',
              fontSize: '0.8rem',
            }}
          >
            {retryStatus}
          </div>
        )}

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.65rem', justifyContent: 'center' }}>
          {isNetwork ? (
            <button
              type="button"
              onClick={handleRetry}
              disabled={retrying}
              className="btn btn-primary"
              style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem' }}
            >
              <RefreshCw size={15} className={retrying ? 'spin' : ''} />
              <span>{retrying ? 'Reconnecting…' : 'Retry Connection'}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => navigate(homePath)}
              className="btn btn-primary"
              style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem' }}
            >
              <LayoutDashboard size={15} />
              <span>{homeLabel}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => navigate(-1)}
            className="btn btn-ghost"
            style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}
          >
            <ArrowLeft size={15} />
            <span>Go Back</span>
          </button>

          <button
            type="button"
            onClick={() => navigate('/')}
            className="btn btn-ghost"
            style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}
          >
            <Home size={15} />
            <span>Home</span>
          </button>
        </div>
      </div>
    </div>
  );
}
