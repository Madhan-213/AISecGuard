/**
 * AISecGuard — Axios API Client
 * Week 5: Configured with base URL, JWT Bearer interceptor, and token refresh logic.
 */

import axios from 'axios';

const API_BASE = import.meta.env.VITE_API_BASE_URL || '';

export const apiClient = axios.create({
  baseURL: API_BASE,
  timeout: 25000,
  headers: { 'Content-Type': 'application/json' },
});

function readStoredToken(key) {
  return localStorage.getItem(key) || sessionStorage.getItem(key);
}

function storeTokens(accessToken, refreshToken, remember = true) {
  const storage = remember ? localStorage : sessionStorage;
  const other = remember ? sessionStorage : localStorage;
  storage.setItem('access_token', accessToken);
  if (refreshToken) storage.setItem('refresh_token', refreshToken);
  other.removeItem('access_token');
  other.removeItem('refresh_token');
}

function clearStoredTokens() {
  localStorage.removeItem('access_token');
  localStorage.removeItem('refresh_token');
  sessionStorage.removeItem('access_token');
  sessionStorage.removeItem('refresh_token');
}

function isNetworkOutage(error) {
  if (!error) return false;
  if (!error.response) return true;
  return error.response.status === 502 || error.response.status === 503 || error.response.status === 504;
}

// --- Request interceptor: attach access token ---
apiClient.interceptors.request.use((config) => {
  const token = readStoredToken('access_token');
  if (token) {
    config.headers['Authorization'] = `Bearer ${token}`;
  }
  return config;
});

// --- Response interceptor: handle network outages and 401 token expiry ---
apiClient.interceptors.response.use(
  (response) => {
    window.dispatchEvent(new CustomEvent('aisecguard:network-ok'));
    return response;
  },
  async (error) => {
    const original = error.config || {};

    if (isNetworkOutage(error)) {
      window.dispatchEvent(
        new CustomEvent('aisecguard:network-error', {
          detail: {
            message:
              error.code === 'ECONNABORTED'
                ? 'Security server request timed out.'
                : 'Cannot connect to the AISecGuard backend service.',
            status: error.response?.status || 0,
          },
        })
      );
      return Promise.reject(error);
    }

    if (error.response?.status === 401 && !original._retry && !original._skipAuthRedirect) {
      original._retry = true;
      const refreshToken = readStoredToken('refresh_token');
      if (refreshToken) {
        try {
          const res = await axios.post(
            `${API_BASE}/api/v1/auth/refresh`,
            { refresh_token: refreshToken },
            { timeout: 15000 }
          );
          const { access_token, refresh_token } = res.data;
          const remember = Boolean(localStorage.getItem('refresh_token'));
          storeTokens(access_token, refresh_token, remember);
          original.headers['Authorization'] = `Bearer ${access_token}`;
          return apiClient(original);
        } catch (refreshErr) {
          if (isNetworkOutage(refreshErr)) {
            return Promise.reject(refreshErr);
          }
        }
      }

      clearStoredTokens();
      const path = window.location.pathname;
      const publicPaths = ['/login', '/register', '/home', '/'];
      if (!publicPaths.includes(path) && !path.startsWith('/admin')) {
        window.location.href = '/login?session_expired=true';
      }
    }
    return Promise.reject(error);
  }
);

export const tokenStorage = {
  read: readStoredToken,
  store: storeTokens,
  clear: clearStoredTokens,
  isNetworkOutage,
};

// --- Auth helpers ---
export const authApi = {
  register: (email, password, full_name, role) =>
    apiClient.post('/api/v1/auth/register', { email, password, full_name, role }),
  login: (email, password) =>
    apiClient.post('/api/v1/auth/login', { email, password }),
  me: () => apiClient.get('/api/v1/auth/me', { _skipAuthRedirect: true }),
};

// --- Artifacts ---
export const artifactsApi = {
  list: (params) => apiClient.get('/api/v1/artifacts/', { params }),
  get: (id) => apiClient.get(`/api/v1/artifacts/${id}`),
  upload: (formData, onUploadProgress) =>
    apiClient.post('/api/v1/artifacts/upload', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
      timeout: 120000,
      onUploadProgress,
    }),
  quarantine: (id, reason) =>
    apiClient.post(`/api/v1/artifacts/${id}/quarantine`, { reason }),
  release: (id, reason) =>
    apiClient.post(`/api/v1/artifacts/${id}/release`, { reason }),
  events: (id) => apiClient.get(`/api/v1/artifacts/${id}/events`),
  downloadUrl: (id) => `${API_BASE}/api/v1/artifacts/${id}/download`,
  delete: (id) => apiClient.delete(`/api/v1/artifacts/${id}`),
};

// --- Scans ---
export const scansApi = {
  list: (params) => apiClient.get('/api/v1/scans/', { params }),
  get: (id) => apiClient.get(`/api/v1/scans/${id}`),
  create: (artifact_id) => apiClient.post('/api/v1/scans/', { artifact_id }),
  cancel: (id) => apiClient.post(`/api/v1/scans/${id}/cancel`),
  delete: (id, deleteFile = true) =>
    apiClient.delete(`/api/v1/scans/${id}`, { params: { delete_file: deleteFile } }),
  scanModel: (formData) =>
    apiClient.post('/api/v1/scans/model', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    }),
  scanDataset: (formData) =>
    apiClient.post('/api/v1/scans/dataset', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    }),
  scanDependency: (formData) =>
    apiClient.post('/api/v1/scans/dependency', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    }),
  reportUrl: (id, format = 'json') =>
    `${API_BASE}/api/v1/scans/${id}/report?format=${format}`,
  statusStreamUrl: (id) => `${API_BASE}/api/v1/scans/${id}/status`,
};

// --- Findings ---
export const findingsApi = {
  list: (params) => apiClient.get('/api/v1/findings/', { params }),
  get: (id) => apiClient.get(`/api/v1/findings/${id}`),
};

// --- Finding Investigation Workspace (Phase 1) ---
export const investigationsApi = {
  get: (findingId) => apiClient.get(`/api/v1/investigations/${findingId}`),
  updateStatus: (findingId, payload) =>
    apiClient.patch(`/api/v1/investigations/${findingId}/status`, payload),
  listNotes: (findingId) => apiClient.get(`/api/v1/investigations/${findingId}/notes`),
  addNote: (findingId, content) =>
    apiClient.post(`/api/v1/investigations/${findingId}/notes`, { content }),
  updateRemediation: (findingId, payload) =>
    apiClient.patch(`/api/v1/investigations/${findingId}/remediation`, payload),
  verify: (findingId, sync = true) =>
    apiClient.post(`/api/v1/investigations/${findingId}/verify`, null, {
      params: { sync },
    }),
  timeline: (findingId) => apiClient.get(`/api/v1/investigations/${findingId}/timeline`),
};

// --- Stats (dashboard aggregate) ---
export const statsApi = {
  get: () => apiClient.get('/api/v1/stats/'),
};

// --- Supply chain: signing, lineage, ML-BOM, compliance, audit (Week 8) ---
export const supplyChainApi = {
  sign: (artifactId) => apiClient.post(`/api/v1/artifacts/${artifactId}/sign`),
  signature: (artifactId) => apiClient.get(`/api/v1/artifacts/${artifactId}/signature`),
  publicKey: () => apiClient.get('/api/v1/signing/public-key'),
  keys: () => apiClient.get('/api/v1/signing/keys'),
  rotateKey: () => apiClient.post('/api/v1/signing/rotate'),
  lineage: (artifactId) => apiClient.get(`/api/v1/artifacts/${artifactId}/lineage`),
  globalGraph: (includeIsolated = false) =>
    apiClient.get('/api/v1/lineage/graph', { params: { include_isolated: includeIsolated } }),
  link: (parent_id, child_id, relation, note) =>
    apiClient.post('/api/v1/lineage', { parent_id, child_id, relation, note: note || null }),
  unlink: (edgeId) => apiClient.delete(`/api/v1/lineage/${edgeId}`),
  compliance: (artifactId) => apiClient.get(`/api/v1/artifacts/${artifactId}/compliance`),
  mlbom: (artifactId, spec_version = '1.6') =>
    apiClient.get(`/api/v1/artifacts/${artifactId}/mlbom`, { params: { spec_version } }),
  modelCard: (artifactId) =>
    apiClient.get(`/api/v1/artifacts/${artifactId}/model-card`, { responseType: 'text' }),
  verifyAudit: () => apiClient.get('/api/v1/audit/verify'),
};

/** Human-readable message from an API error. */
export function apiErrorMessage(error, fallback = 'Request failed.') {
  if (!error) return fallback;
  if (error.code === 'ECONNABORTED') {
    return 'Request timed out. The server may still be busy or unreachable.';
  }
  if (!error.response) {
    return 'Unable to reach AISecGuard server. Please verify the backend is running.';
  }
  const detail = error?.response?.data?.detail;
  if (typeof detail === 'string') return detail;
  if (Array.isArray(detail)) return detail.map((d) => d.msg).join('; ');
  return error?.message || fallback;
}

// --- System info, data export, API keys (Week 9) ---
export const systemApi = {
  info: () => apiClient.get('/api/v1/system/info'),
};

export const exportsApi = {
  /** Download all findings (latest scan per artifact) as a CSV or JSON file. */
  downloadFindings: async (format = 'csv', params = {}) => {
    const res = await apiClient.get('/api/v1/exports/findings', {
      params: { format, ...params },
      responseType: format === 'csv' ? 'blob' : 'json',
    });
    const blob = format === 'csv' ? res.data : new Blob([JSON.stringify(res.data, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `aisecguard-findings-${new Date().toISOString().slice(0, 10)}.${format}`;
    a.click();
    URL.revokeObjectURL(a.href);
  },
};

export const apiKeysApi = {
  list: () => apiClient.get('/api/v1/api-keys'),
  create: (name) => apiClient.post('/api/v1/api-keys', { name }),
  revoke: (id) => apiClient.delete(`/api/v1/api-keys/${id}`),
};

// --- Activity Logs ---
export const activityLogsApi = {
  list: (params) => apiClient.get('/api/v1/activity-logs/', { params }),
  create: (data) => apiClient.post('/api/v1/activity-logs/', data),
};

// --- Security Policies ---
export const policiesApi = {
  list: () => apiClient.get('/api/v1/policies/'),
  update: (id, data) => apiClient.put(`/api/v1/policies/${id}`, data),
};

// --- Notifications ---
export const notificationsApi = {
  list: () => apiClient.get('/api/v1/notifications/'),
  markAsRead: (id) => apiClient.patch(`/api/v1/notifications/${id}/read`),
  markAllAsRead: () => apiClient.post('/api/v1/notifications/read-all'),
  delete: (id) => apiClient.delete(`/api/v1/notifications/${id}`),
};

// --- Security Reports ---
export const reportsApi = {
  list: (params) => apiClient.get('/api/v1/reports/', { params }),
  get: (scanId, format = 'json') =>
    apiClient.get(`/api/v1/scans/${scanId}/report`, {
      params: { format },
      responseType: format === 'pdf' ? 'blob' : 'json',
    }),
};

// --- Cryptographic Integrity & Provenance ---
export const integrityApi = {
  overview: () => apiClient.get('/api/v1/integrity/overview'),
};

/** Where the browser reaches the API: VITE_API_BASE_URL, or this site's own origin. */
export const API_ORIGIN = API_BASE || (typeof window !== 'undefined' ? window.location.origin : '');
