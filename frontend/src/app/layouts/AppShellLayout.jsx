import { useState } from 'react';
import { motion } from 'motion/react';
import {
  Bell,
  Building2,
  CheckCheck,
  Compass,
  FileCheck,
  FolderKanban,
  Hammer,
  LayoutDashboard,
  LogOut,
  Menu,
  Plus,
  Search,
  Shield,
  Terminal,
  User,
  UsersRound,
  X,
} from 'lucide-react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '../providers/AuthProvider';
import { authApi } from '../../shared/api/client';
import { useNotificationsQuery } from '../../shared/api/queries';
import { queryKeys } from '../../shared/api/queryKeys';
import { Button, CommandPalette, Dialog, DialogContent } from '../../shared/ui';
import { hasOrganizationMembership } from '../../utils/auth';
import { useQueryClient } from '@tanstack/react-query';
import styles from './layouts.module.css';

export function AppShellLayout() {
  const { user, signOutSession } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [mobileOpen, setMobileOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [cmdOpen, setCmdOpen] = useState(false);

  const isAdmin = user?.role === 'admin';
  const hasOrg = hasOrganizationMembership(user);
  const { data: notifRes } = useNotificationsQuery(Boolean(user?._id));
  const notifications = notifRes?.notifications || [];
  const unreadCount = notifRes?.unreadCount || 0;

  const closeMobile = () => setMobileOpen(false);

  const handleSignOut = () => {
    signOutSession();
    closeMobile();
    navigate('/login');
  };

  const handleOpenNotification = async (item) => {
    if (!item.read) {
      await authApi.markNotificationRead(item._id).catch(() => {});
      queryClient.invalidateQueries({ queryKey: queryKeys.notifications });
    }
    setNotifOpen(false);
    closeMobile();
    navigate(item.link || '/app/today');
  };

  const handleMarkAllRead = async () => {
    await authApi.markAllNotificationsRead().catch(() => {});
    queryClient.invalidateQueries({ queryKey: queryKeys.notifications });
  };

  const initials =
    user?.name
      ?.trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase())
      .join('') || 'F';

  const identitySubtitle = isAdmin
    ? 'PLATFORM ADMIN'
    : hasOrg && user?.organizationName
    ? `ORG · ${user.organizationName.toUpperCase()}`
    : (user?.ledProjectsCount || 0) > 0
    ? 'PROJECT LEAD & MEMBER'
    : 'FORGE MEMBER';

  const sections = [
    {
      label: 'Workspace',
      items: [
        { to: '/app/today', label: 'Today', icon: LayoutDashboard },
        { to: '/explore', label: 'Explore Roles', icon: Compass },
        { to: '/app/projects', label: 'Projects', icon: FolderKanban },
        { to: '/app/teams', label: 'Teams', icon: UsersRound },
        { to: '/app/applications', label: 'Applications', icon: FileCheck },
        { to: '/app/challenges', label: 'Starter Challenges', icon: Terminal },
      ],
    },
    {
      label: 'Organization & Identity',
      items: [
        { to: '/app/startup', label: 'Organization', icon: Building2 },
        { to: '/app/profile', label: 'Profile & Proof', icon: User },
        ...(isAdmin ? [{ to: '/app/admin', label: 'Admin Console', icon: Shield }] : []),
      ],
    },
  ];

  return (
    <div className={styles.appShell}>
      <header className={styles.mobileAppBar}>
        <Link to="/app/today" className={styles.brandLink} onClick={closeMobile}>
          <span className={styles.brandMark}>
            <Hammer size={16} />
          </span>
          <span>Forge</span>
        </Link>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <button
            type="button"
            className={styles.notifBtn}
            aria-label="Open notifications"
            onClick={() => setNotifOpen(true)}
          >
            <Bell size={16} />
            {unreadCount > 0 && (
              <span className={styles.notifCount}>{unreadCount > 9 ? '9+' : unreadCount}</span>
            )}
          </button>
          <button
            type="button"
            className={styles.mobileToggle}
            style={{ display: 'grid' }}
            aria-label="Toggle sidebar menu"
            aria-expanded={mobileOpen}
            onClick={() => setMobileOpen((v) => !v)}
          >
            {mobileOpen ? <X size={18} /> : <Menu size={18} />}
          </button>
        </div>
      </header>

      {mobileOpen && (
        <div className={styles.sidebarBackdrop} onClick={closeMobile} aria-hidden="true" />
      )}

      <aside
        className={[styles.sidebar, mobileOpen ? styles.sidebarOpen : ''].filter(Boolean).join(' ')}
        aria-label="Workspace navigation"
      >
        <div className={styles.sidebarTop}>
          <div className={styles.sidebarHeaderRow}>
            <Link to="/app/today" className={styles.brandLink} onClick={closeMobile}>
              <span className={styles.brandMark}>
                {isAdmin ? <Shield size={17} /> : hasOrg ? <Building2 size={17} /> : <Hammer size={17} />}
              </span>
              <span className={styles.sidebarBrandMeta}>
                <strong>Forge</strong>
                <small>{identitySubtitle}</small>
              </span>
            </Link>

            <button
              type="button"
              className={styles.notifBtn}
              aria-label="Notifications"
              onClick={() => setNotifOpen(true)}
            >
              <Bell size={16} />
              {unreadCount > 0 && (
                <span className={styles.notifCount}>{unreadCount > 9 ? '9+' : unreadCount}</span>
              )}
            </button>
          </div>

          {isAdmin ? (
            <Button as={Link} to="/app/admin" size="sm" block onClick={closeMobile}>
              <Shield size={15} /> Open Moderation Queue
            </Button>
          ) : (
            <Button as={Link} to="/app/projects/new" size="sm" block onClick={closeMobile}>
              <Plus size={15} /> New Project
            </Button>
          )}
          <Button
            type="button"
            variant="secondary"
            size="sm"
            block
            onClick={() => setCmdOpen(true)}
          >
            <Search size={14} /> Command Palette (Ctrl+K)
          </Button>
        </div>

        <nav className={styles.sidebarNav}>
          {sections.map((section) => (
            <div key={section.label}>
              <span className={styles.navGroupLabel}>{section.label}</span>
              {section.items.map(({ to, label, icon: Icon }) => (
                <NavLink
                  key={to}
                  to={to}
                  onClick={closeMobile}
                  className={({ isActive }) =>
                    [styles.sidebarLink, isActive ? styles.sidebarLinkActive : '']
                      .filter(Boolean)
                      .join(' ')
                  }
                >
                  {({ isActive }) => (
                    <>
                      {isActive && (
                        <motion.span
                          layoutId="sidebarActivePill"
                          className={styles.sidebarActiveIndicator}
                          transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                        />
                      )}
                      <Icon size={16} />
                      <span>{label}</span>
                    </>
                  )}
                </NavLink>
              ))}
            </div>
          ))}
        </nav>

        <div className={styles.sidebarFooter}>
          <Link to="/app/profile" className={styles.userChip} onClick={closeMobile}>
            <span className={styles.userAvatar}>{initials}</span>
            <div className={styles.userMeta}>
              <strong>{user?.name || 'Builder'}</strong>
              <small>
                {hasOrg
                  ? user?.organizationName || user?.email
                  : user?.college || user?.email}
              </small>
            </div>
          </Link>
          <button type="button" className={styles.signOutBtn} onClick={handleSignOut}>
            <LogOut size={14} />
            <span>Sign out</span>
          </button>
        </div>
      </aside>

      <div className={styles.appMainWrap}>
        <main className={styles.appMain}>
          <Outlet />
        </main>
      </div>

      <Dialog open={notifOpen} onOpenChange={setNotifOpen}>
        <DialogContent
          kicker="LIVE UPDATES"
          title={`Notifications (${unreadCount} unread)`}
          description="Task assignments, inline code reviews, and team roster updates."
        >
          {unreadCount > 0 && (
            <div style={{ marginBottom: '0.75rem' }}>
              <Button size="sm" variant="secondary" onClick={handleMarkAllRead}>
                <CheckCheck size={14} /> Mark all read
              </Button>
            </div>
          )}
          <div className={styles.notifList}>
            {notifications.length === 0 ? (
              <p className="field-hint">
                You&apos;re all caught up. Task updates and review alerts arrive here in real time.
              </p>
            ) : (
              notifications.map((n) => (
                <button
                  key={n._id}
                  type="button"
                  className={[styles.notifItem, !n.read ? styles.notifItemUnread : '']
                    .filter(Boolean)
                    .join(' ')}
                  onClick={() => handleOpenNotification(n)}
                >
                  <strong>{n.title}</strong>
                  {n.message && <p>{n.message}</p>}
                  <small>{new Date(n.createdAt).toLocaleString()}</small>
                </button>
              ))
            )}
          </div>
        </DialogContent>
      </Dialog>

      <CommandPalette open={cmdOpen} onOpenChange={setCmdOpen} />
    </div>
  );
}

export default AppShellLayout;
