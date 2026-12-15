/**
 * API Client — Central configuration for all backend requests.
 */
import { clearAuthSession } from '../utils/auth';

const BASE_URL = (import.meta.env.VITE_API_URL || 'http://localhost:5001').replace(/\/$/, '');

async function request(endpoint, options = {}) {
  const url = `${BASE_URL}${endpoint}`;
  const token = typeof window !== 'undefined' ? localStorage.getItem('forgeToken') : null;

  const config = {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...options.headers,
    },
  };

  if (config.body && typeof config.body === 'object') {
    config.body = JSON.stringify(config.body);
  }

  try {
    const response = await fetch(url, config);
    const responseText = await response.text();
    let data = {};
    if (responseText) {
      try {
        data = JSON.parse(responseText);
      } catch {
        const error = new Error(
          response.ok
            ? 'The server response could not be parsed.'
            : `The backend returned an unexpected response (HTTP ${response.status}).`
        );
        if (!response.ok) error.status = response.status;
        throw error;
      }
    }

    if (!response.ok) {
      const isWrongCurrentPassword =
        endpoint === '/api/users/me/password' &&
        data?.message === 'Current password is incorrect.';
      if (
        response.status === 401 &&
        token &&
        !endpoint.startsWith('/api/auth/login') &&
        !isWrongCurrentPassword
      ) {
        clearAuthSession();
      }
      const error = new Error(data.message || `Request failed with status ${response.status}`);
      error.status = response.status;
      error.data = data;
      throw error;
    }

    return data;
  } catch (error) {
    if (error.status || error.message.startsWith('The server response') || error.data) {
      throw error;
    }
    throw new Error('Network error — is the backend server running on port 5001?');
  }
}

export const api = {
  get: (endpoint) => request(endpoint, { method: 'GET' }),
  post: (endpoint, body, headers = {}) => request(endpoint, { method: 'POST', body, headers }),
  put: (endpoint, body, headers = {}) => request(endpoint, { method: 'PUT', body, headers }),
  delete: (endpoint) => request(endpoint, { method: 'DELETE' }),
};

function newIdempotencyHeaders() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return { 'Idempotency-Key': crypto.randomUUID() };
  }
  return {};
}

// Auth API
export const authApi = {
  register: (details) => api.post('/api/auth/register', details),
  login: (credentials) => api.post('/api/auth/login', credentials),
  verifyEmail: (token) => api.post('/api/auth/verify-email', { token }),
  resendVerification: (email) => api.post('/api/auth/resend-verification', { email }),
  forgotPassword: (email) => api.post('/api/auth/forgot-password', { email }),
  resetPassword: (token, newPassword) => api.post('/api/auth/reset-password', { token, newPassword }),
  adminMfaSetup: (mfaChallengeToken) => api.post('/api/auth/admin/mfa/setup', { mfaChallengeToken }),
  adminMfaVerify: (mfaChallengeToken, code) => api.post('/api/auth/admin/mfa/verify', { mfaChallengeToken, code }),
  getDevOutbox: (email) =>
    api.get(`/api/auth/dev-outbox${email ? `?email=${encodeURIComponent(email)}` : ''}`),
  me: () => api.get('/api/users/me'),
  updateProfile: (data) => api.put('/api/users/me', data),
  changePassword: (data) => api.put('/api/users/me/password', data),
  getNotifications: () => api.get('/api/users/me/notifications'),
  markAllNotificationsRead: () => api.put('/api/users/me/notifications/read-all', {}),
  markNotificationRead: (id) => api.put(`/api/users/me/notifications/${id}/read`, {}),
  getUser: (id) => api.get(`/api/users/${id}`),
};

// Projects API
export const projectsApi = {
  getAll: (params = {}) => {
    const query = new URLSearchParams();
    if (params.search) query.append('search', params.search);
    if (params.category && params.category !== 'All') query.append('category', params.category);
    if (params.skill && params.skill !== 'Any') query.append('skill', params.skill);
    if (params.status && params.status !== 'all') query.append('status', params.status);
    if (params.projectType && params.projectType !== 'all') query.append('projectType', params.projectType);
    const qs = query.toString();
    return api.get(`/api/projects${qs ? `?${qs}` : ''}`);
  },
  getById: (id) => api.get(`/api/projects/${id}`),
  getMyProjects: () => api.get('/api/projects/user/my'),
  create: (data) => api.post('/api/projects', data),
  update: (id, data) => api.put(`/api/projects/${id}`, data),
  delete: (id) => api.delete(`/api/projects/${id}`),
};

// Applications API
export const applicationsApi = {
  apply: (data) => api.post('/api/applications', data, newIdempotencyHeaders()),
  getMyApplications: () => api.get('/api/applications/my'),
  getProjectApplications: (projectId) => api.get(`/api/applications/project/${projectId}`),
  accept: (id, version, extra = {}) =>
    api.put(
      `/api/applications/${id}/accept`,
      { ...(version !== undefined ? { version } : {}), ...extra },
      newIdempotencyHeaders()
    ),
  respondTrial: (id, accept) =>
    api.put(`/api/applications/${id}/respond-trial`, { accept }, newIdempotencyHeaders()),
  reject: (id, version) =>
    api.put(`/api/applications/${id}/reject`, version !== undefined ? { version } : {}, newIdempotencyHeaders()),
  withdraw: (id) => api.delete(`/api/applications/${id}`),
};

// Teams API
export const teamsApi = {
  getByProject: (projectId) => api.get(`/api/teams/project/${projectId}`),
  getMyTeams: () => api.get('/api/teams/my'),
  manageTrial: (projectId, userId, action) =>
    api.put(`/api/teams/${projectId}/members/${userId}/trial`, { action }),
  removeMember: (projectId, userId) => api.delete(`/api/teams/${projectId}/members/${userId}`),
};

// Seed & Admin API
export const seedApi = {
  seed: () => api.post('/api/seed'),
};

export const adminApi = {
  getStats: () => api.get('/api/admin/stats'),
  getUsers: () => api.get('/api/admin/users'),
  getProjects: () => api.get('/api/admin/projects'),
  getReports: () => api.get('/api/admin/reports'),
  updateReportStatus: (id, status) => api.put(`/api/admin/reports/${id}`, { status }),
  deleteUser: (id) => api.delete(`/api/admin/users/${id}`),
  deleteProject: (id) => api.delete(`/api/admin/projects/${id}`),
};

export const reportsApi = {
  create: (data) => api.post('/api/reports', data),
};

export const messagesApi = {
  getByProject: (projectId, afterSeq) =>
    api.get(
      afterSeq !== undefined
        ? `/api/messages/project/${projectId}?afterSeq=${afterSeq}`
        : `/api/messages/project/${projectId}`
    ),
  send: (projectId, text, clientMsgId) =>
    api.post(`/api/messages/project/${projectId}`, { text, clientMsgId }),
};

export const workspaceApi = {
  getTasks: (projectId) => api.get(`/api/workspace/${projectId}/tasks`),
  createTask: (projectId, data) => api.post(`/api/workspace/${projectId}/tasks`, data),
  updateTask: (projectId, taskId, data) => api.put(`/api/workspace/${projectId}/tasks/${taskId}`, data),
  deleteTask: (projectId, taskId) => api.delete(`/api/workspace/${projectId}/tasks/${taskId}`),
  getFiles: (projectId) => api.get(`/api/workspace/${projectId}/files`),
  getFile: (projectId, fileId) => api.get(`/api/workspace/${projectId}/files/${fileId}`),
  createFile: (projectId, data) => api.post(`/api/workspace/${projectId}/files`, data),
  renameFile: (projectId, fileId, path) =>
    api.put(`/api/workspace/${projectId}/files/${fileId}/rename`, { path }),
  deleteFile: (projectId, fileId) => api.delete(`/api/workspace/${projectId}/files/${fileId}`),
  saveFile: (projectId, fileId, data) => api.put(`/api/workspace/${projectId}/files/${fileId}`, data),
  restoreSnapshot: (projectId, fileId, snapshotId) =>
    api.post(`/api/workspace/${projectId}/files/${fileId}/restore/${snapshotId}`),
  addComment: (projectId, fileId, data) =>
    api.post(`/api/workspace/${projectId}/files/${fileId}/comments`, data),
  resolveComment: (projectId, fileId, commentId) =>
    api.put(`/api/workspace/${projectId}/files/${fileId}/comments/${commentId}/resolve`, {}),
  syncGithub: (projectId, repoUrl) =>
    api.post(`/api/workspace/${projectId}/github-sync`, { repoUrl }),
  getAnalytics: (projectId) => api.get(`/api/workspace/${projectId}/analytics`),
  getExplainQuestions: (projectId, taskId) =>
    api.get(`/api/workspace/${projectId}/tasks/${taskId}/explain-questions`),
  linkPullRequest: (projectId, taskId, payload) =>
    api.post(`/api/workspace/${projectId}/tasks/${taskId}/pr`, payload),
  getYjsState: (projectId, fileId) =>
    api.get(`/api/workspace/${projectId}/files/${fileId}/yjs-state`),
};

export const proofApi = {
  getDefinitions: () => api.get('/api/proof/definitions'),
  getReceipt: (idOrCode) => api.get(`/api/proof/receipts/${encodeURIComponent(idOrCode)}`),
  verifyCode: (receiptCode) => api.get(`/api/proof/verify/${encodeURIComponent(receiptCode)}`),
  getUserHistory: (userId) => api.get(`/api/proof/user/${userId}`),
  reverseReceipt: (id, reason) => api.post(`/api/proof/receipts/${id}/reverse`, { reason }),
  createDispute: (payload) => api.post('/api/proof/disputes', payload),
  listDisputes: () => api.get('/api/proof/disputes'),
  resolveDispute: (id, payload) => api.put(`/api/proof/disputes/${id}/resolve`, payload),
  shareProfile: (rotate = false) => api.post('/api/proof/profile/share', { rotate }),
  revokeProfile: () => api.post('/api/proof/profile/revoke', {}),
  getPublicProfile: (slug) => api.get(`/api/proof/public/${encodeURIComponent(slug)}`),
};

export const challengesApi = {
  list: () => api.get('/api/challenges'),
  submit: (key, payload) => api.post(`/api/challenges/${encodeURIComponent(key)}/submit`, payload),
};

export const startupApi = {
  createOrganization: (name, department = 'Engineering') =>
    api.post('/api/startup/organizations', { name, department }),
  getDashboard: () => api.get('/api/startup/dashboard'),
  upsertMember: (data) => api.post('/api/startup/members', data),
  addDepartment: (name) => api.post('/api/startup/departments', { name }),
  getHiringTemplates: () => api.get('/api/startup/hiring-templates'),
  getTalentPool: (params = {}) => {
    const q = new URLSearchParams();
    if (params.minPoints) q.append('minPoints', String(params.minPoints));
    if (params.skill) q.append('skill', params.skill);
    const qs = q.toString();
    return api.get(`/api/startup/talent-pool${qs ? `?${qs}` : ''}`);
  },
  updateHiringGate: (projectId, hiringGate) =>
    api.put(`/api/startup/projects/${projectId}/hiring-gate`, { hiringGate }),
  fastTrackApplication: (id, payload) =>
    api.put(`/api/startup/applications/${id}/fast-track`, payload, newIdempotencyHeaders()),
};

export const citizenApi = {
  getOverview: () => api.get('/api/citizen/overview'),
  checkQualification: (projectId, params = {}) => {
    const q = new URLSearchParams();
    if (params.experienceLevel) q.append('experienceLevel', params.experienceLevel);
    if (params.portfolioUrl) q.append('portfolioUrl', params.portfolioUrl);
    const qs = q.toString();
    return api.get(`/api/citizen/qualification/${projectId}${qs ? `?${qs}` : ''}`);
  },
};

export const leaderApi = {
  getOverview: () => api.get('/api/leader/overview'),
};
