/**
 * AISecGuard — Authentication & Authorization Context
 * Real JWT authentication, user session persistence, and isolated workspace management.
 */

import { createContext, useContext, useState, useEffect, useCallback, useMemo } from 'react';
import { apiErrorMessage, authApi, tokenStorage } from '../api/client';
import { deviceCache } from '../utils/deviceCache';

export const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState(null);
  const [networkError, setNetworkError] = useState(null);

  const loadSession = useCallback(async () => {
    const token = tokenStorage.read('access_token');
    if (!token) {
      setUser(null);
      setNetworkError(null);
      deviceCache.setCurrentUser(null);
      setLoading(false);
      return;
    }

    setLoading(true);
    setNetworkError(null);
    try {
      const res = await authApi.me();
      setUser(res.data);
      deviceCache.setCurrentUser(res.data);
    } catch (err) {
      if (tokenStorage.isNetworkOutage(err)) {
        // Keep stored tokens during transient backend outages or offline states
        setNetworkError(apiErrorMessage(err, 'Unable to reach security server.'));
      } else {
        tokenStorage.clear();
        setUser(null);
        deviceCache.setCurrentUser(null);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  // Restore authenticated session on startup
  useEffect(() => {
    loadSession();
  }, [loadSession]);

  /**
   * Login with email and password
   */
  const login = useCallback(async (email, password, rememberMe = true) => {
    setAuthError(null);
    setNetworkError(null);
    try {
      const res = await authApi.login(email, password);
      const { access_token, refresh_token } = res.data;
      tokenStorage.store(access_token, refresh_token, rememberMe);

      // Fetch user profile from backend
      const meRes = await authApi.me();
      setUser(meRes.data);
      deviceCache.setCurrentUser(meRes.data);
      return meRes.data;
    } catch (err) {
      const msg = apiErrorMessage(err, 'Authentication failed. Please verify credentials.');
      setAuthError(msg);
      throw err;
    }
  }, []);

  /**
   * Register a new user account with complete access
   */
  const register = useCallback(async (email, password, full_name) => {
    setAuthError(null);
    try {
      const res = await authApi.register(email, password, full_name, 'ANALYST');
      return res.data;
    } catch (err) {
      const msg = apiErrorMessage(err, 'Registration failed. Please check your inputs.');
      setAuthError(msg);
      throw err;
    }
  }, []);

  /**
   * Sign out and clear stored tokens & user cache
   */
  const logout = useCallback(() => {
    tokenStorage.clear();
    deviceCache.setCurrentUser(null);
    setUser(null);
    setNetworkError(null);
  }, []);

  const role = user?.role || 'ANALYST';
  const isAdmin = Boolean(user?.is_admin || user?.role === 'ADMIN' || user?.role === 'SUPER_ADMIN');
  const isAuthenticated = Boolean(user);

  const value = useMemo(() => ({
    user,
    loading,
    authError,
    networkError,
    isAuthenticated,
    role,
    isAdmin,
    login,
    register,
    logout,
    retryAuth: loadSession,
  }), [
    user,
    loading,
    authError,
    networkError,
    isAuthenticated,
    role,
    isAdmin,
    login,
    register,
    logout,
    loadSession,
  ]);

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside an AuthProvider');
  return ctx;
}
