import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api, getToken, setToken } from '../api/client';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [admin, setAdmin] = useState(null);
  const [loading, setLoading] = useState(true);
  const [setupRequired, setSetupRequired] = useState(false);

  const checkSession = useCallback(async () => {
    setLoading(true);
    try {
      const status = await api.get('/api/auth/status');
      setSetupRequired(Boolean(status.setup_required));

      if (getToken()) {
        const me = await api.get('/api/auth/me');
        setAdmin(me);
      } else {
        setAdmin(null);
      }
    } catch {
      setToken(null);
      setAdmin(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    checkSession();
    const onUnauthorized = () => setAdmin(null);
    window.addEventListener('staydesk:unauthorized', onUnauthorized);
    return () => window.removeEventListener('staydesk:unauthorized', onUnauthorized);
  }, [checkSession]);

  const login = async (username, password) => {
    const res = await api.post('/api/auth/login', { username, password });
    setToken(res.access_token);
    setAdmin(res.admin);
    setSetupRequired(false);
    return res.admin;
  };

  const setup = async (payload) => {
    const res = await api.post('/api/auth/setup', payload);
    setToken(res.access_token);
    setAdmin(res.admin);
    setSetupRequired(false);
    return res.admin;
  };

  const logout = async () => {
    try {
      if (getToken()) {
        await api.post('/api/auth/logout', {});
      }
    } catch {
      // ignore network error on logout
    } finally {
      setToken(null);
      setAdmin(null);
    }
  };

  return (
    <AuthContext.Provider value={{ admin, loading, setupRequired, login, setup, logout, refreshAuth: checkSession }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
