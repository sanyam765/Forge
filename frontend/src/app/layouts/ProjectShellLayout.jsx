import { useMemo } from 'react';
import { motion } from 'motion/react';
import {
  ArrowLeft,
  Code2,
  Crown,
  ExternalLink,
  Eye,
  FileText,
  Kanban,
  MessageSquare,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { Link, NavLink, Outlet, useParams } from 'react-router-dom';
import { useAuth } from '../providers/AuthProvider';
import { useProjectQuery, useProjectTasksQuery } from '../../shared/api/queries';
import { Badge, Skeleton } from '../../shared/ui';
import styles from './layouts.module.css';

export function ProjectShellLayout() {
  const { id: projectId } = useParams();
  const { user } = useAuth();

  const { data: projRes, isLoading: projLoading } = useProjectQuery(projectId, Boolean(projectId));
  const project = projRes?.project || null;

  const userId = user?._id;
  const userRole = user?.role;

  const isMember = useMemo(() => {
    if (!userId || !project) return false;
    const creatorId = project.creator?._id || project.creator;
    if (String(creatorId) === String(userId) || userRole === 'admin') return true;
    return (project.team?.members || []).some(
      (m) => String(m.user?._id || m.user) === String(userId)
    );
  }, [project, userId, userRole]);

  const { data: taskRes } = useProjectTasksQuery(projectId, Boolean(projectId) && isMember);
  const isWorkspaceAdmin = Boolean(
    taskRes?.isWorkspaceAdmin ??
      (user &&
        project &&
        (user.role === 'admin' ||
          String(project.creator?._id || project.creator) === String(user._id)))
  );

  const tasks = taskRes?.tasks || [];
  const pendingReviewCount = tasks.filter((t) => t.column === 'REVIEW').length;
  const myTaskCount = tasks.filter(
    (t) => String(t.assignee?._id || t.assignee) === String(user?._id)
  ).length;

  const tabs = useMemo(() => {
    const base = [{ to: `/projects/${projectId}/overview`, label: 'Overview', icon: FileText }];
    if (!isMember) return base;

    if (isWorkspaceAdmin) {
      return [
        ...base,
        {
          to: `/projects/${projectId}/control`,
          label: 'Mission Control',
          icon: ShieldCheck,
          badge: pendingReviewCount || null,
        },
        { to: `/projects/${projectId}/board`, label: 'Team Board', icon: Kanban },
        { to: `/projects/${projectId}/code`, label: 'Code Viewer (Read-Only)', icon: Eye },
        { to: `/projects/${projectId}/applicants`, label: 'Applicants', icon: Users },
        { to: `/projects/${projectId}/chat`, label: 'Team Chat', icon: MessageSquare },
      ];
    }

    return [
      ...base,
      {
        to: `/projects/${projectId}/board`,
        label: 'My Tasks',
        icon: Kanban,
        badge: myTaskCount || null,
      },
      { to: `/projects/${projectId}/chat`, label: 'Team Chat', icon: MessageSquare },
    ];
  }, [projectId, isMember, isWorkspaceAdmin, pendingReviewCount, myTaskCount]);

  if (projLoading && !project) {
    return (
      <div className="container" style={{ padding: '2rem 1.5rem' }}>
        <Skeleton height={88} />
      </div>
    );
  }

  return (
    <div className={styles.projectShell}>
      <header className={styles.projectShellHeader}>
        <div className={styles.projectHeaderTop}>
          <div className={styles.projectBreadcrumbGroup}>
            <Link to={user ? '/app/teams' : '/explore'} className={styles.backChip}>
              <ArrowLeft size={14} /> {user ? 'Teams' : 'Explore'}
            </Link>
            <div className={styles.projectTitleBlock}>
              <h1>{project?.title || 'Project'}</h1>
              {isMember && (
                <Badge variant={isWorkspaceAdmin ? 'brass' : 'accent'}>
                  {isWorkspaceAdmin ? (
                    <>
                      <Crown size={11} /> Project Lead
                    </>
                  ) : (
                    <>
                      <Code2 size={11} /> Contributor
                    </>
                  )}
                </Badge>
              )}
            </div>
          </div>

          {project && (
            <div className={styles.projectHeaderMeta}>
              <Badge>{project.category}</Badge>
              <Badge
                variant={
                  project.status === 'open'
                    ? 'success'
                    : project.status === 'in-progress'
                    ? 'warning'
                    : 'default'
                }
              >
                {project.status?.toUpperCase()}
              </Badge>
              <Badge>
                {project.team?.members?.length || project.currentTeamSize || 1} /{' '}
                {project.maxTeamSize} seats
              </Badge>
            </div>
          )}
        </div>

        <nav className={styles.projectTabRail} aria-label="Project sections">
          {tabs.map(({ to, label, icon: Icon, badge }) => (
            <NavLink
              key={to}
              to={to}
              className={({ isActive }) =>
                [styles.projectTab, isActive ? styles.projectTabActive : '']
                  .filter(Boolean)
                  .join(' ')
              }
            >
              {({ isActive }) => (
                <>
                  <Icon size={15} />
                  <span>{label}</span>
                  {badge ? <span className={styles.tabBadge}>{badge}</span> : null}
                  {isActive && (
                    <motion.span
                      layoutId="project-shell-tab"
                      className={styles.projectTabIndicator}
                      transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                    />
                  )}
                </>
              )}
            </NavLink>
          ))}

          {isMember && !isWorkspaceAdmin && (
            <a
              href={`/projects/${projectId}/editor`}
              target="_blank"
              rel="noopener noreferrer"
              className={`${styles.projectTab} ${styles.projectTabExternal}`}
            >
              <Code2 size={15} />
              <span>Open Full Code Editor</span>
              <ExternalLink size={12} />
            </a>
          )}
        </nav>
      </header>

      <div className={styles.projectShellBody}>
        <Outlet context={{ project, isMember, isWorkspaceAdmin }} />
      </div>
    </div>
  );
}

export default ProjectShellLayout;
