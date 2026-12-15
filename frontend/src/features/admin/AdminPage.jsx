import { useCallback, useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  AlertTriangle,
  CheckCircle2,
  FileCheck,
  FolderKanban,
  Search,
  Shield,
  Trash2,
  Users,
  XCircle,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { adminApi } from '../../shared/api/client';
import {
  Badge,
  Button,
  EmptyState,
  Skeleton,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  useToast,
} from '../../shared/ui';
import { useRealtimeSync } from '../../utils/realtime';
import styles from './admin.module.css';

export default function AdminPage() {
  const { pushToast } = useToast();
  const [activeTab, setActiveTab] = useState('overview');
  const [stats, setStats] = useState({
    totalUsers: 0,
    totalProjects: 0,
    totalApplications: 0,
    totalTeams: 0,
    pendingReports: 0,
  });
  const [users, setUsers] = useState([]);
  const [projects, setProjects] = useState([]);
  const [reports, setReports] = useState([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState(null);

  const loadAdminData = useCallback(async ({ silent = false } = {}) => {
    try {
      if (!silent) setLoading(true);
      const [statsRes, usersRes, projectsRes, reportsRes] = await Promise.all([
        adminApi.getStats(),
        adminApi.getUsers(),
        adminApi.getProjects(),
        adminApi.getReports(),
      ]);
      if (statsRes.success && statsRes.stats) setStats(statsRes.stats);
      if (usersRes.success && Array.isArray(usersRes.users)) setUsers(usersRes.users);
      if (projectsRes.success && Array.isArray(projectsRes.projects)) setProjects(projectsRes.projects);
      if (reportsRes.success && Array.isArray(reportsRes.reports)) setReports(reportsRes.reports);
    } catch (err) {
      if (!silent) pushToast(err.message || 'Failed to load admin console.', 'error');
    } finally {
      if (!silent) setLoading(false);
    }
  }, [pushToast]);

  useEffect(() => {
    loadAdminData();
  }, [loadAdminData]);

  useRealtimeSync(['users', 'projects', 'reports', 'applications', 'teams'], () => {
    loadAdminData({ silent: true });
  });

  const handleDeleteUser = async (userId, userName) => {
    if (!window.confirm(`Delete account "${userName}" and their projects?`)) return;
    try {
      setBusyId(userId);
      const res = await adminApi.deleteUser(userId);
      if (res.success) {
        pushToast(`Removed user "${userName}".`, 'info');
        await loadAdminData();
      }
    } catch (err) {
      pushToast(err.message || 'Could not delete user.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteProject = async (projectId, title) => {
    if (!window.confirm(`Delete project "${title}"?`)) return;
    try {
      setBusyId(projectId);
      const res = await adminApi.deleteProject(projectId);
      if (res.success) {
        pushToast(`Removed project "${title}".`, 'info');
        await loadAdminData();
      }
    } catch (err) {
      pushToast(err.message || 'Could not delete project.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleReportStatus = async (reportId, status) => {
    try {
      setBusyId(reportId);
      const res = await adminApi.updateReportStatus(reportId, status);
      if (res.success) {
        pushToast(`Report marked ${status}.`, 'success');
        await loadAdminData();
      }
    } catch (err) {
      pushToast(err.message || 'Could not update report.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return users;
    return users.filter(
      (u) =>
        u.name?.toLowerCase().includes(q) ||
        u.email?.toLowerCase().includes(q) ||
        u.college?.toLowerCase().includes(q)
    );
  }, [users, search]);

  const filteredProjects = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return projects;
    return projects.filter(
      (p) =>
        p.title?.toLowerCase().includes(q) ||
        p.category?.toLowerCase().includes(q) ||
        p.creator?.name?.toLowerCase().includes(q)
    );
  }, [projects, search]);

  return (
    <div className={styles.pageWrap}>
      <header className={styles.intro}>
        <div>
          <span className="eyebrow">
            <i className="eyebrow-dot" /> PLATFORM ADMINISTRATION
          </span>
          <h1>Admin Control Console</h1>
          <p>Monitor users, audit active projects, and resolve flagged content reports.</p>
        </div>
        <Badge variant="brass">
          <Shield size={13} /> ADMIN PRIVILEGED
        </Badge>
      </header>

      <div className={styles.statsGrid}>
        <motion.div className={styles.statCard} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25 }} whileHover={{ y: -2 }}>
          <Users size={20} style={{ color: 'var(--accent-primary)' }} />
          <div>
            <strong>{stats.totalUsers}</strong>
            <span>Registered Users</span>
          </div>
        </motion.div>
        <motion.div className={styles.statCard} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25, delay: 0.05 }} whileHover={{ y: -2 }}>
          <FolderKanban size={20} style={{ color: 'var(--accent-secondary)' }} />
          <div>
            <strong>{stats.totalProjects}</strong>
            <span>Total Projects</span>
          </div>
        </motion.div>
        <motion.div className={styles.statCard} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25, delay: 0.1 }} whileHover={{ y: -2 }}>
          <FileCheck size={20} style={{ color: 'var(--status-success)' }} />
          <div>
            <strong>{stats.totalApplications}</strong>
            <span>Applications ({stats.totalTeams} teams)</span>
          </div>
        </motion.div>
        <motion.div className={styles.statCard} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25, delay: 0.15 }} whileHover={{ y: -2 }}>
          <AlertTriangle size={20} style={{ color: 'var(--status-warning)' }} />
          <div>
            <strong>{stats.pendingReports}</strong>
            <span>Pending Reports</span>
          </div>
        </motion.div>
      </div>

      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <div className={styles.toolbar}>
          <TabsList>
            <TabsTrigger value="overview">Overview</TabsTrigger>
            <TabsTrigger value="users">Users ({users.length})</TabsTrigger>
            <TabsTrigger value="projects">Projects ({projects.length})</TabsTrigger>
            <TabsTrigger value="reports">Reports ({reports.length})</TabsTrigger>
          </TabsList>

          {(activeTab === 'users' || activeTab === 'projects') && (
            <div className={styles.searchWrap}>
              <Search size={15} />
              <input
                className="field-input"
                placeholder={activeTab === 'users' ? 'Search user...' : 'Search project...'}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
          )}
        </div>

        {loading ? (
          <Skeleton height={240} />
        ) : (
          <>
            <TabsContent value="overview" style={{ marginTop: '1rem' }}>
              <div className={styles.overviewGrid}>
                <section className={styles.card}>
                  <h2>Newest Users</h2>
                  {users.slice(0, 5).map((u) => (
                    <div key={u._id} className={styles.miniRow}>
                      <div>
                        <strong>{u.name}</strong>
                        <div className="field-hint">{u.email}</div>
                      </div>
                      <Badge variant={u.role === 'admin' ? 'accent' : 'default'}>
                        {u.role.toUpperCase()}
                      </Badge>
                    </div>
                  ))}
                </section>

                <section className={styles.card}>
                  <h2>Recent Projects</h2>
                  {projects.slice(0, 5).map((p) => (
                    <div key={p._id} className={styles.miniRow}>
                      <div>
                        <Link to={`/projects/${p._id}/overview`}>
                          <strong>{p.title}</strong>
                        </Link>
                        <div className="field-hint">
                          {p.category} · {p.creator?.name || 'Lead'}
                        </div>
                      </div>
                      <Badge variant={p.status === 'open' ? 'success' : 'warning'}>
                        {p.status.toUpperCase()}
                      </Badge>
                    </div>
                  ))}
                </section>
              </div>
            </TabsContent>

            <TabsContent value="users" style={{ marginTop: '1rem' }}>
              <div className={styles.tableWrap}>
                <table className={styles.table}>
                  <thead>
                    <tr>
                      <th>User</th>
                      <th>College</th>
                      <th>Role</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredUsers.map((u) => (
                      <tr key={u._id}>
                        <td>
                          <strong>{u.name}</strong>
                          <div className="field-hint">{u.email}</div>
                        </td>
                        <td>{u.college || '—'}</td>
                        <td>
                          <Badge variant={u.role === 'admin' ? 'accent' : 'default'}>
                            {u.role.toUpperCase()}
                          </Badge>
                        </td>
                        <td>
                          {u.role === 'admin' ? (
                            <span className="field-hint">Protected</span>
                          ) : (
                            <Button
                              size="sm"
                              variant="danger"
                              loading={busyId === u._id}
                              onClick={() => handleDeleteUser(u._id, u.name)}
                            >
                              <Trash2 size={13} /> Remove
                            </Button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </TabsContent>

            <TabsContent value="projects" style={{ marginTop: '1rem' }}>
              <div className={styles.tableWrap}>
                <table className={styles.table}>
                  <thead>
                    <tr>
                      <th>Project</th>
                      <th>Lead</th>
                      <th>Category</th>
                      <th>Status</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredProjects.map((p) => (
                      <tr key={p._id}>
                        <td>
                          <Link to={`/projects/${p._id}/overview`}>
                            <strong>{p.title}</strong>
                          </Link>
                        </td>
                        <td>{p.creator?.name || 'Lead'}</td>
                        <td>{p.category}</td>
                        <td>
                          <Badge variant={p.status === 'open' ? 'success' : 'warning'}>
                            {p.status.toUpperCase()}
                          </Badge>
                        </td>
                        <td>
                          <Button
                            size="sm"
                            variant="danger"
                            loading={busyId === p._id}
                            onClick={() => handleDeleteProject(p._id, p.title)}
                          >
                            <Trash2 size={13} /> Delete
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </TabsContent>

            <TabsContent value="reports" style={{ marginTop: '1rem' }}>
              {reports.length === 0 ? (
                <EmptyState
                  icon={CheckCircle2}
                  title="No reported content"
                  description="All projects on Forge are clean."
                />
              ) : (
                <div className={styles.reportsStack}>
                  {reports.map((r) => (
                    <article key={r._id} className={styles.card}>
                      <div className={styles.reportActions}>
                        <div>
                          <strong>{r.project?.title || 'Project Removed'}</strong>
                          <div className="field-hint">
                            Reported by {r.reporter?.name || 'User'} · Reason: {r.reason}
                          </div>
                        </div>
                        <Badge
                          variant={
                            r.status === 'reviewed'
                              ? 'success'
                              : r.status === 'dismissed'
                              ? 'default'
                              : 'warning'
                          }
                        >
                          {r.status.toUpperCase()}
                        </Badge>
                      </div>
                      {r.details && <p className="field-hint">{r.details}</p>}
                      <div className={styles.reportActions}>
                        <span className="field-hint">
                          {new Date(r.createdAt).toLocaleDateString()}
                        </span>
                        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                          {r.status === 'pending' && (
                            <>
                              <Button
                                size="sm"
                                variant="secondary"
                                loading={busyId === r._id}
                                onClick={() => handleReportStatus(r._id, 'reviewed')}
                              >
                                <CheckCircle2 size={13} /> Mark Reviewed
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                loading={busyId === r._id}
                                onClick={() => handleReportStatus(r._id, 'dismissed')}
                              >
                                <XCircle size={13} /> Dismiss
                              </Button>
                            </>
                          )}
                          {r.project?._id && (
                            <Button
                              size="sm"
                              variant="danger"
                              loading={busyId === r.project._id}
                              onClick={() => handleDeleteProject(r.project._id, r.project.title)}
                            >
                              <Trash2 size={13} /> Remove Project
                            </Button>
                          )}
                        </div>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </TabsContent>
          </>
        )}
      </Tabs>
    </div>
  );
}
