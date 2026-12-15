import { useState } from 'react';
import { ArrowRight, Plus, RefreshCw, Search, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../app/providers/AuthProvider';
import { seedApi } from '../../shared/api/client';
import { useProjectsQuery } from '../../shared/api/queries';
import { Button, EmptyState, Skeleton, useToast } from '../../shared/ui';
import ProjectCard from './ProjectCard';
import styles from './explore.module.css';

const POPULAR_SKILLS = ['React', 'Node.js', 'Python', 'MongoDB', 'TypeScript', 'WebSocket', 'Next.js'];

export default function ExplorePage() {
  const { user } = useAuth();
  const { pushToast } = useToast();
  const [query, setQuery] = useState('');
  const [selectedSkill, setSelectedSkill] = useState('');
  const [openOnly, setOpenOnly] = useState(false);
  const [seeding, setSeeding] = useState(false);

  const { data, isLoading, error, refetch } = useProjectsQuery({
    search: query.trim() || undefined,
    skill: selectedSkill || undefined,
    status: openOnly ? 'open' : undefined,
  });

  const projects = data?.projects || [];
  const hasFilters = Boolean(selectedSkill || openOnly || query.trim());
  const openCount = projects.filter((p) => (p.status || '').toLowerCase() === 'open').length;
  const canCreate = true;
  const canSeed = user?.role === 'admin';

  const handleSeed = async () => {
    try {
      setSeeding(true);
      const res = await seedApi.seed();
      if (res.success) {
        pushToast('Seeded demo projects & teams.', 'success');
        refetch();
      }
    } catch (err) {
      pushToast(err.message || 'Seed failed.', 'error');
    } finally {
      setSeeding(false);
    }
  };

  return (
    <section className={styles.exploreSection}>
      <div className="container">
        <header className={styles.intro}>
          <div className={styles.heading}>
            <span className="eyebrow">
              <i className="eyebrow-dot" /> DISCOVERY DIRECTORY · {projects.length} VISIBLE
            </span>
            <h1>
              Find the build that pulls <em>you forward.</em>
            </h1>
            <p>
              Search active student and startup teams by tech stack, see open roster seats, and
              apply with your verified skills.
            </p>
          </div>

          <aside className={styles.asideCard}>
            <span className="eyebrow">WORKSHOP STATUS</span>
            <strong>{openCount} open team calls right now</strong>
            {canCreate ? (
              <Button as={Link} to={user ? '/app/projects/new' : '/register'} size="sm">
                <Plus size={14} /> Post Project
              </Button>
            ) : (
              <Button as={Link} to="/app/applications" size="sm" variant="secondary">
                Track My Applications <ArrowRight size={14} />
              </Button>
            )}
          </aside>
        </header>

        <section className={styles.controls} aria-label="Filter projects">
          <div className={styles.searchWrap}>
            <Search size={17} className={styles.searchIcon} />
            <input
              id="project-search"
              className={`field-input ${styles.searchInput}`}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search ideas, categories, or stack keywords..."
            />
            {query && (
              <button
                type="button"
                className={styles.clearBtn}
                aria-label="Clear search"
                onClick={() => setQuery('')}
              >
                <X size={16} />
              </button>
            )}
          </div>

          <div className={styles.filterRow}>
            <button
              type="button"
              className={[styles.filterChip, !openOnly ? styles.filterChipActive : '']
                .filter(Boolean)
                .join(' ')}
              onClick={() => setOpenOnly(false)}
            >
              All ({projects.length})
            </button>
            <button
              type="button"
              className={[styles.filterChip, openOnly ? styles.filterChipActive : '']
                .filter(Boolean)
                .join(' ')}
              onClick={() => setOpenOnly(true)}
            >
              Open Calls ({openCount})
            </button>
            {POPULAR_SKILLS.map((skill) => (
              <button
                key={skill}
                type="button"
                className={[
                  styles.filterChip,
                  selectedSkill === skill ? styles.filterChipActive : '',
                ]
                  .filter(Boolean)
                  .join(' ')}
                onClick={() => setSelectedSkill((prev) => (prev === skill ? '' : skill))}
              >
                {skill}
              </button>
            ))}
            {hasFilters && (
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  setQuery('');
                  setSelectedSkill('');
                  setOpenOnly(false);
                }}
              >
                Clear filters
              </Button>
            )}
            {canSeed && (
              <Button size="sm" variant="secondary" loading={seeding} onClick={handleSeed}>
                <RefreshCw size={13} /> Seed Demo Data
              </Button>
            )}
          </div>
        </section>

        {error && (
          <div className="banner-notice is-error" style={{ marginBottom: '1rem' }}>
            {error.message || 'Unable to load projects.'}
          </div>
        )}

        {isLoading ? (
          <div className={styles.grid}>
            <Skeleton height={220} />
            <Skeleton height={220} />
            <Skeleton height={220} />
          </div>
        ) : projects.length > 0 ? (
          <div className={styles.grid}>
            {projects.map((p) => (
              <ProjectCard key={p._id} project={p} />
            ))}
          </div>
        ) : (
          <EmptyState
            title={hasFilters ? 'No projects match those filters' : 'No projects posted yet'}
            description={
              hasFilters
                ? 'Clear your search query or skill filter to view the full board.'
                : 'Seed demo projects or start the first build on Forge.'
            }
            actions={
              hasFilters ? (
                <Button
                  variant="secondary"
                  onClick={() => {
                    setQuery('');
                    setSelectedSkill('');
                    setOpenOnly(false);
                  }}
                >
                  Reset Filters
                </Button>
              ) : canCreate ? (
                <Button as={Link} to={user ? '/app/projects/new' : '/register'}>
                  <Plus size={15} /> Create Project
                </Button>
              ) : null
            }
          />
        )}
      </div>
    </section>
  );
}
