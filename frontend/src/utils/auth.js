export function readAuthUser() {
  try {
    const raw = typeof window !== 'undefined' ? localStorage.getItem('forgeUser') : null;
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function isTokenValid() {
  if (typeof window === 'undefined') return false;
  const token = localStorage.getItem('forgeToken');
  if (!token) return false;

  try {
    const parts = token.split('.');
    if (parts.length !== 3) return false;
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const payload = JSON.parse(atob(base64));
    if (payload.exp && payload.exp * 1000 < Date.now()) {
      clearAuthSession();
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function saveAuthSession(token, user) {
  if (typeof window === 'undefined') return;
  if (token) localStorage.setItem('forgeToken', token);
  if (user) localStorage.setItem('forgeUser', JSON.stringify(user));
  window.dispatchEvent(new Event('forge-auth-changed'));
}

export function clearAuthSession() {
  if (typeof window === 'undefined') return;
  localStorage.removeItem('forgeToken');
  localStorage.removeItem('forgeUser');
  window.dispatchEvent(new Event('forge-auth-changed'));
}

export function hasOrganizationMembership(user) {
  if (!user) return false;
  return Boolean(user.organization || (Array.isArray(user.organizations) && user.organizations.length > 0));
}

export function isAdminOrLead(user) {
  if (!user) return false;
  if (user.role === 'admin') return true;
  if (hasOrganizationMembership(user)) return true;
  if ((user.ledProjectsCount || 0) > 0) return true;
  if (typeof user.isLeadOrAdmin === 'boolean') return user.isLeadOrAdmin;
  return false;
}

/**
 * Derives dashboard overview focus purely from live memberships rather than account portals.
 */
export function getUserPersona(user) {
  if (!user) return 'citizen';
  if (user.role === 'admin') return 'admin';
  if (hasOrganizationMembership(user)) return 'startup';
  if ((user.ledProjectsCount || 0) > 0 || Boolean(user.isLeadOrAdmin)) return 'leader';
  return 'citizen';
}
