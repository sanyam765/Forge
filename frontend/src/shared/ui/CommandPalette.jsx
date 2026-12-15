import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Award,
  Building2,
  Compass,
  FileCheck,
  FolderKanban,
  LayoutDashboard,
  Plus,
  Search,
  Shield,
  Terminal,
  User,
  UsersRound,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useMyProjectsQuery } from '../api/queries';
import { useAuth } from '../../app/providers/AuthProvider';
import styles from './CommandPalette.module.css';

export function CommandPalette({ open, onOpenChange }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef(null);

  const { data: myProjRes } = useMyProjectsQuery(Boolean(user?._id) && open);
  const projects = myProjRes?.projects || [];

  useEffect(() => {
    const onKeyDown = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        onOpenChange(!open);
      } else if (e.key === 'Escape' && open) {
        onOpenChange(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onOpenChange]);

  useEffect(() => {
    if (open) {
      setQuery('');
      setActiveIndex(0);
      setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  const items = useMemo(() => {
    const baseCommands = [
      { id: 'today', label: 'Go to Today Inbox', meta: 'G T', to: '/app/today', icon: LayoutDashboard },
      { id: 'explore', label: 'Explore Open Roles', meta: 'Directory', to: '/explore', icon: Compass },
      { id: 'new-project', label: 'Create New Project', meta: 'Action', to: '/app/projects/new', icon: Plus },
      { id: 'projects', label: 'My Led Projects', meta: 'Projects', to: '/app/projects', icon: FolderKanban },
      { id: 'teams', label: 'My Teams & Trials', meta: 'Teams', to: '/app/teams', icon: UsersRound },
      { id: 'apps', label: 'My Applications & Offers', meta: 'Hiring', to: '/app/applications', icon: FileCheck },
      { id: 'challenges', label: 'Starter Proof Challenges', meta: 'Earn Proof', to: '/app/challenges', icon: Terminal },
      { id: 'org', label: 'Organization Console', meta: 'Org RBAC', to: '/app/startup', icon: Building2 },
      { id: 'profile', label: 'Profile & Proof Ledger', meta: 'Identity', to: '/app/profile', icon: User },
      ...(user?.role === 'admin'
        ? [{ id: 'admin', label: 'Platform Admin Console', meta: 'Governance', to: '/app/admin', icon: Shield }]
        : []),
    ];

    const projectItems = projects.map((p) => ({
      id: `proj-${p._id}`,
      label: p.title,
      meta: 'Project Board',
      to: `/projects/${p._id}/board`,
      icon: Award,
    }));

    const all = [...baseCommands, ...projectItems];
    const q = query.trim().toLowerCase();
    if (!q) return all;
    return all.filter(
      (item) => item.label.toLowerCase().includes(q) || item.meta.toLowerCase().includes(q)
    );
  }, [projects, query, user?.role]);

  if (!open) return null;

  const choose = (item) => {
    onOpenChange(false);
    navigate(item.to);
  };

  const handleKeyDown = (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((i) => (items.length ? (i + 1) % items.length : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((i) => (items.length ? (i - 1 + items.length) % items.length : 0));
    } else if (e.key === 'Enter' && items[activeIndex]) {
      e.preventDefault();
      choose(items[activeIndex]);
    }
  };

  return (
    <div
      className={styles.backdrop}
      role="dialog"
      aria-modal="true"
      aria-label="Command palette"
      onClick={(e) => {
        if (e.target === e.currentTarget) onOpenChange(false);
      }}
    >
      <div className={styles.panel} onKeyDown={handleKeyDown}>
        <div className={styles.searchBar}>
          <Search size={16} aria-hidden="true" />
          <input
            ref={inputRef}
            className={styles.searchInput}
            placeholder="Jump to workspace, starter challenge, or project..."
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIndex(0);
            }}
            aria-label="Filter commands"
          />
          <span className={styles.kbd}>ESC</span>
        </div>

        <div className={styles.list} role="listbox">
          {items.length === 0 ? (
            <div className={styles.empty}>No matching routes or projects.</div>
          ) : (
            items.map((item, idx) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="option"
                  aria-selected={idx === activeIndex}
                  className={[styles.item, idx === activeIndex ? styles.itemActive : '']
                    .filter(Boolean)
                    .join(' ')}
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={() => choose(item)}
                >
                  <span className={styles.itemLeft}>
                    <Icon size={15} aria-hidden="true" />
                    <span>{item.label}</span>
                  </span>
                  <span className={styles.itemMeta}>{item.meta}</span>
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
