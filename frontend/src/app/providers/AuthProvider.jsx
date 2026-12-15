/* eslint-disable react-refresh/only-export-components */
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { authApi } from '../../shared/api/client';
import { clearAuthSession, isTokenValid, readAuthUser, saveAuthSession } from '../../utils/auth';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => (isTokenValid() ? readAuthUser() : null));
  const syncedIdRef = useRef(null);

  const syncFromStorage = useCallback(() => {
    setUser(isTokenValid() ? readAuthUser() : null);
  }, []);

  useEffect(() => {
    window.addEventListener('forge-auth-changed', syncFromStorage);
    window.addEventListener('storage', syncFromStorage);
    return () => {
      window.removeEventListener('forge-auth-changed', syncFromStorage);
      window.removeEventListener('storage', syncFromStorage);
    };
  }, [syncFromStorage]);

  // Verify live role & account flags against /api/users/me once per user session
  useEffect(() => {
    if (!user?._id) {
      syncedIdRef.current = null;
      return;
    }
    if (syncedIdRef.current === user._id) return;
    syncedIdRef.current = user._id;

    authApi
      .me()
      .then((res) => {
        if (res.success && res.user) {
          const changed =
            res.user.isLeadOrAdmin !== user.isLeadOrAdmin ||
            res.user.role !== user.role ||
            (res.user.organizations?.length || 0) !== (user.organizations?.length || 0) ||
            (res.user.ledProjectsCount || 0) !== (user.ledProjectsCount || 0) ||
            res.user.name !== user.name;
          if (changed || user.isLeadOrAdmin === undefined) {
            localStorage.setItem('forgeUser', JSON.stringify(res.user));
            setUser(res.user);
            window.dispatchEvent(new Event('forge-auth-changed'));
          }
        }
      })
      .catch(() => {});
  }, [user?._id, user?.isLeadOrAdmin, user?.role, user?.organizations?.length, user?.ledProjectsCount, user?.name]);

  const signInSession = useCallback((token, userData) => {
    saveAuthSession(token, userData);
    setUser(userData);
  }, []);

  const signOutSession = useCallback(() => {
    syncedIdRef.current = null;
    clearAuthSession();
    setUser(null);
  }, []);

  return (
    <AuthContext.Provider value={{ user, setUser, signInSession, signOutSession }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
