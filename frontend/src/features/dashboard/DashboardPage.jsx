import { motion } from 'motion/react';
import {
  AlertTriangle,
  ArrowUpRight,
  Bell,
  CheckCircle2,
  Code2,
  Compass,
  FileCheck,
  FolderKanban,
  Kanban,
  Plus,
  Shield,
  Trophy,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../app/providers/AuthProvider';
import {
  useAdminReportsQuery,
  useAdminStatsQuery,
  useCitizenOverviewQuery,
  useLeaderOverviewQuery,
  useMyProjectsQuery,
  useNotificationsQuery,
} from '../../shared/api/queries';
import { Badge, Button, EmptyState, Skeleton } from '../../shared/ui';
import styles from './dashboard.module.css';

const cardMotion = {
  initial: { opacity: 0, y: 12 },
  animate: { opacity: 1, y: 0 },
};

function InboxAside({ notifications, unreadCount, emptyText }) {
  return (
    <motion.aside
      className={styles.panel}
      initial={{ opacity: 0, x: 10 }}
      animate={{ opacity: 1, x: 0 }}
      transition={{ duration: 0.35, delay: 0.12 }}
    >
      <div className={styles.panelHead}>
        <h2>
          <Bell size={16} style={{ display: 'inline', marginRight: 6 }} />
          Inbox ({unreadCount} unread)
        </h2>
      </div>

      {notifications.length === 0 ? (
        <p className="field-hint">{emptyText}</p>
      ) : (
        <div className={styles.inboxList}>
          {notifications.slice(0, 8).map((n) => (
            <Link
              key={n._id}
              to={n.link || '/app/today'}
              className={[styles.inboxItem, !n.read ? styles.inboxItemUnread : '']
                .filter(Boolean)
                .join(' ')}
            >
              <strong>{n.title}</strong>
              {n.message && <p>{n.message}</p>}
              <small>{new Date(n.createdAt).toLocaleString()}</small>
            </Link>
          ))}
        </div>
      )}
    </motion.aside>
  );
}

export default function DashboardPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';
  const firstName = user?.name?.trim().split(/\s+/)[0] || 'Builder';

  const { data: notifRes } = useNotificationsQuery(Boolean(user?._id));
  const notifications = notifRes?.notifications || [];
  const unreadCount = notifRes?.unreadCount || 0;

  const { data: citizenRes, isLoading, error: citizenErr } = useCitizenOverviewQuery(
    Boolean(user?._id)
  );
  const { data: myProjectsRes } = useMyProjectsQuery(Boolean(user?._id));
  const ledProjects = myProjectsRes?.projects || [];
  const { data: leaderRes } = useLeaderOverviewQuery(ledProjects.length > 0 || isAdmin);
  const { data: adminStatsRes } = useAdminStatsQuery(isAdmin);
  const { data: adminReportsRes } = useAdminReportsQuery(isAdmin);

  const assignedTasks = citizenRes?.assignedTasks || [];
  const myApplications = citizenRes?.myApplications || [];
  const reviewTasks = leaderRes?.reviewTasks || [];
  const pendingApplicantsCount = leaderRes?.stats?.pendingApplicantsCount || 0;
  const reputationScore = citizenRes?.citizen?.reputation ?? user?.reputation ?? 0;
  const pendingAdminReports = (adminReportsRes?.reports || []).filter((r) => r.status === 'pending').length;

  return (
    <section className={styles.todayPage}>
      <header className={styles.headerBand}>
        <div>
          <span className="eyebrow">
            <i className="eyebrow-dot" /> TODAY INBOX · REAL-TIME WORKSPACE
          </span>
          <h1>
            Ready to ship, <em>{firstName}.</em>
          </h1>
          <p>
            One action queue for your assigned tasks, pending code reviews, project teams, and
            live notifications.
          </p>
        </div>
        <div className={styles.headerActions}>
          <Button as={Link} to="/app/projects/new" size="sm">
            <Plus size={15} /> New Project
          </Button>
          <Button as={Link} to="/explore" size="sm" variant="secondary">
            <Compass size={15} /> Explore Roles
          </Button>
          {isAdmin && (
            <Button as={Link} to="/app/admin" size="sm" variant="secondary">
              <Shield size={15} /> Admin ({pendingAdminReports})
            </Button>
          )}
        </div>
      </header>

      {citizenErr && <div className="banner-notice is-error">{citizenErr.message}</div>}

      <div className={styles.kpiGrid}>
        {[
          { to: '/app/profile', icon: Trophy, label: 'Reputation Score', value: `${reputationScore} pts` },
          { to: '/app/teams', icon: Kanban, label: 'Active Assigned Tasks', value: assignedTasks.length },
          {
            to: '/app/projects',
            icon: CheckCircle2,
            label: 'Awaiting Your Review',
            value: reviewTasks.length,
            alert: reviewTasks.length > 0,
          },
          {
            to: '/app/applications',
            icon: FileCheck,
            label: 'Sent Applications',
            value: myApplications.length,
          },
        ].map((item, i) => (
          <motion.div
            key={item.label}
            {...cardMotion}
            transition={{ duration: 0.3, delay: i * 0.05 }}
            whileHover={{ y: -2 }}
          >
            <Link
              to={item.to}
              className={[styles.kpiCard, item.alert ? styles.kpiCardAlert : '']
                .filter(Boolean)
                .join(' ')}
            >
              <span className={styles.kpiIcon}>
                <item.icon size={20} />
              </span>
              <div className={styles.kpiBody}>
                <span>{item.label}</span>
                <strong>{item.value}</strong>
              </div>
            </Link>
          </motion.div>
        ))}
      </div>

      <div className={styles.splitGrid}>
        <section className={styles.panel}>
          <div className={styles.panelHead}>
            <h2>What Needs You Today</h2>
            {pendingApplicantsCount > 0 && (
              <Button as={Link} to="/app/projects" size="sm" variant="secondary">
                {pendingApplicantsCount} Applicants Waiting <ArrowUpRight size={14} />
              </Button>
            )}
          </div>

          {isLoading ? (
            <div className={styles.skeletonStack}>
              <Skeleton height={76} />
              <Skeleton height={76} />
              <Skeleton height={76} />
            </div>
          ) : (
            <>
              {reviewTasks.length > 0 && (
                <div className={styles.subSection}>
                  <h3>Submitted Work Awaiting Your Approval</h3>
                  <div className={styles.actionList}>
                    {reviewTasks.slice(0, 5).map((task) => (
                      <article key={task._id} className={styles.actionRow}>
                        <div className={styles.actionMeta}>
                          <strong>{task.title}</strong>
                          <small>
                            {task.project?.title} · Submitted by {task.assignee?.name || 'Member'}
                          </small>
                        </div>
                        <Button
                          as={Link}
                          to={`/projects/${task.project?._id || task.project}/code?task=${task._id}`}
                          size="sm"
                        >
                          <Code2 size={14} /> Inspect Code
                        </Button>
                      </article>
                    ))}
                  </div>
                </div>
              )}

              <div className={styles.subSection}>
                <h3>Tasks Assigned to You</h3>
                {assignedTasks.length === 0 ? (
                  <EmptyState
                    icon={Kanban}
                    title="No active project tasks"
                    description="Join an open project on Explore or launch your own team project."
                    actions={
                      <Button as={Link} to="/explore" size="sm" variant="secondary">
                        Browse Roles
                      </Button>
                    }
                  />
                ) : (
                  <div className={styles.actionList}>
                    {assignedTasks.slice(0, 5).map((task) => {
                      const pid = task.project?._id || task.project;
                      return (
                        <article key={task._id} className={styles.actionRow}>
                          <div className={styles.actionMeta}>
                            <strong>{task.title}</strong>
                            <small>
                              {task.project?.title || 'Project'} · {(task.priority || 'medium').toUpperCase()} ·{' '}
                              {task.column}
                            </small>
                          </div>
                          <Button as={Link} to={`/projects/${pid}/board`} size="sm" variant="secondary">
                            Open Board
                          </Button>
                        </article>
                      );
                    })}
                  </div>
                )}
              </div>

              {isAdmin && adminStatsRes?.stats && (
                <div className={styles.subSection}>
                  <div className={styles.panelHead}>
                    <h3>Platform Admin Snapshot</h3>
                    <Button as={Link} to="/app/admin" size="sm" variant="secondary">
                      Open Moderation
                    </Button>
                  </div>
                  <div className={styles.actionRow}>
                    <div className={styles.actionMeta}>
                      <strong>
                        {adminStatsRes.stats.totalUsers} Users · {adminStatsRes.stats.totalProjects} Projects
                      </strong>
                      <small>{pendingAdminReports} open moderation reports awaiting review</small>
                    </div>
                    {pendingAdminReports > 0 && (
                      <Badge variant="danger">
                        <AlertTriangle size={12} /> {pendingAdminReports} pending
                      </Badge>
                    )}
                  </div>
                </div>
              )}

              {ledProjects.length > 0 && (
                <div className={styles.subSection}>
                  <div className={styles.panelHead}>
                    <h3>Projects You Lead</h3>
                    <Button as={Link} to="/app/projects" size="sm" variant="ghost">
                      View All <ArrowUpRight size={14} />
                    </Button>
                  </div>
                  <div className={styles.actionList}>
                    {ledProjects.slice(0, 3).map((proj) => (
                      <article key={proj._id} className={styles.actionRow}>
                        <div className={styles.actionMeta}>
                          <strong>{proj.title}</strong>
                          <small>
                            {proj.memberCount}/{proj.maxTeamSize} seats · {proj.category}
                          </small>
                        </div>
                        <Button as={Link} to={`/projects/${proj._id}/board`} size="sm" variant="secondary">
                          <FolderKanban size={14} /> Open
                        </Button>
                      </article>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </section>

        <InboxAside
          notifications={notifications}
          unreadCount={unreadCount}
          emptyText="Assigned tasks, review requests, applications, and workspace notifications arrive here in real time."
        />
      </div>
    </section>
  );
}
