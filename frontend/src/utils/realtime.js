import { useEffect, useRef } from 'react';
import { io } from 'socket.io-client';
import { clearAuthSession } from './auth';

const SOCKET_URL = (import.meta.env.VITE_API_URL || 'http://localhost:5001').replace(/\/$/, '');

let sharedSocket = null;
let sharedToken = null;
const listeners = new Set();

function handleServerEvent(payload) {
  if (!payload || typeof payload !== 'object') return;

  if (payload.scope === 'profile' && payload.user && typeof window !== 'undefined') {
    try {
      const serialized = JSON.stringify(payload.user);
      if (localStorage.getItem('forgeUser') !== serialized) {
        localStorage.setItem('forgeUser', serialized);
        window.dispatchEvent(new Event('forge-auth-changed'));
      }
    } catch {
      // ignore storage errors
    }
  }

  if (payload.scope === 'security' && payload.action === 'password-changed' && payload.token) {
    if (typeof window !== 'undefined' && localStorage.getItem('forgeToken') !== payload.token) {
      localStorage.setItem('forgeToken', payload.token);
      ensureRealtimeSocket(true);
    }
  }

  if (payload.scope === 'users' && payload.action === 'deleted') {
    clearAuthSession();
  }

  for (const fn of listeners) {
    try {
      fn(payload);
    } catch {
      // isolate subscriber errors
    }
  }
}

export function ensureRealtimeSocket(forceReconnect = false) {
  if (typeof window === 'undefined') return null;

  const currentToken = localStorage.getItem('forgeToken') || null;
  if (sharedSocket && !forceReconnect && sharedToken === currentToken) {
    return sharedSocket;
  }

  if (sharedSocket) {
    sharedSocket.off('forge:update', handleServerEvent);
    sharedSocket.off('project:evicted');
    sharedSocket.disconnect();
    sharedSocket = null;
  }

  sharedToken = currentToken;
  sharedSocket = io(SOCKET_URL, {
    auth: currentToken ? { token: currentToken } : { guest: true },
    transports: ['websocket', 'polling'],
  });
  sharedSocket.on('forge:update', handleServerEvent);
  sharedSocket.on('project:evicted', (payload) => {
    handleServerEvent({
      scope: 'teams',
      action: 'member-removed',
      evicted: true,
      projectId: payload?.projectId,
      reason: payload?.reason || 'Access revoked',
    });
  });

  return sharedSocket;
}

if (typeof window !== 'undefined') {
  window.addEventListener('forge-auth-changed', () => {
    const nextToken = localStorage.getItem('forgeToken') || null;
    if (nextToken !== sharedToken) {
      ensureRealtimeSocket(true);
    }
  });
}

/**
 * Subscribe a page/component to real-time backend updates for matching scopes.
 */
export function useRealtimeSync(scopes, onUpdate) {
  const scopesRef = useRef(scopes);
  const callbackRef = useRef(onUpdate);

  useEffect(() => {
    scopesRef.current = scopes;
    callbackRef.current = onUpdate;
  });

  useEffect(() => {
    ensureRealtimeSocket(false);
    let timer = null;

    const handler = (payload) => {
      const allowed = scopesRef.current;
      if (Array.isArray(allowed) && allowed.length > 0 && !allowed.includes(payload.scope)) {
        return;
      }
      clearTimeout(timer);
      timer = setTimeout(() => {
        callbackRef.current?.(payload);
      }, 120);
    };

    listeners.add(handler);
    return () => {
      clearTimeout(timer);
      listeners.delete(handler);
    };
  }, []);
}
