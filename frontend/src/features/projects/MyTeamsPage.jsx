import { useState } from 'react';
import {
  ArrowUpRight,
  Code2,
  ExternalLink,
  GraduationCap,
  MessageSquare,
  UserMinus,
  Users,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../../app/providers/AuthProvider';
import { teamsApi } from '../../shared/api/client';
import { useMyTeamsQuery } from '../../shared/api/queries';
import { queryKeys } from '../../shared/api/queryKeys';
import { Badge, Button, EmptyState, Skeleton, useToast } from '../../shared/ui';
import styles from './projects.module.css';

export default function MyTeamsPage() {
  const { user: currentUser } = useAuth();
  const { pushToast } = useToast();
  const queryClient = useQueryClient();
  const { data: res, isLoading, error } = useMyTeamsQuery(Boolean(currentUser?._id));
  const teams = res?.teams || [];
  const [removingKey, setRemovingKey] = useState(null);

  const handleRemoveMember = async (projectId, userId, name) => {
    if (!window.confirm(`Remove ${name} from this team?`)) return;
    try {
      setRemovingKey(`${projectId}:${userId}`);
      const del = await teamsApi.removeMember(projectId, userId);
      if (del.success) {
        pushToast(`Removed ${name} from team.`, 'info');
        queryClient.invalidateQueries({ queryKey: queryKeys.myTeams });
      }
    } catch (err) {
      pushToast(err.message || 'Could not remove team member.', 'error');
    } finally {
      setRemovingKey(null);
    }
  };

  return (
    <div className={styles.pageWrap}>
      <header className={styles.pageIntro}>
        <div>
          <span className="eyebrow">
            <i className="eyebrow-dot" /> ACTIVE COLLABORATIONS
          </span>
          <h1>My Teams</h1>
          <p>Teams you belong to as Project Lead or Contributor.</p>
        </div>
        <Button as={Link} to="/explore" size="sm" variant="secondary">
          Find New Teams
        </Button>
      </header>

      {error && <div className="banner-notice is-error">{error.message}</div>}

      {isLoading ? (
        <div className={styles.recordList}>
          <Skeleton height={200} />
          <Skeleton height={200} />
        </div>
      ) : teams.length === 0 ? (
        <EmptyState
          icon={Users}
          title="No active teams yet"
          description="Explore open project calls or join a team to collaborate."
          actions={
            <Button as={Link} to="/explore">
              Explore Projects
            </Button>
          }
        />
      ) : (
        <div className={styles.recordList}>
          {teams.map((team) => {
            const proj = team.project || {};
            const members = team.members || [];
            const creatorId = proj.creator?._id || proj.creator;
            const viewerIsLead =
              currentUser && creatorId && String(currentUser._id) === String(creatorId);

            return (
              <article key={team._id} className={styles.sectionCard}>
                <div className={styles.pageIntro}>
                  <div>
                    <div className={styles.pillRow} style={{ marginBottom: '0.4rem' }}>
                      <Badge>{proj.category || 'General'}</Badge>
                      <Badge variant={proj.status === 'open' ? 'success' : 'warning'}>
                        {proj.status?.toUpperCase() || 'ACTIVE'}
                      </Badge>
                      <Badge>{members.length} members</Badge>
                    </div>
                    <h2>
                      {proj._id ? (
                        <Link to={`/projects/${proj._id}/overview`}>{proj.title}</Link>
                      ) : (
                        'Project'
                      )}
                    </h2>
                  </div>

                  {proj._id && (
                    <div className={styles.recordActions}>
                      <Button
                        as={Link}
                        to={viewerIsLead ? `/projects/${proj._id}/control` : `/projects/${proj._id}/board`}
                        size="sm"
                      >
                        {viewerIsLead ? 'Mission Control' : 'My Tasks'}
                      </Button>
                      {!viewerIsLead && (
                        <Button
                          as="a"
                          href={`/projects/${proj._id}/editor`}
                          target="_blank"
                          rel="noopener noreferrer"
                          size="sm"
                          variant="secondary"
                        >
                          <Code2 size={14} /> Code Editor <ExternalLink size={12} />
                        </Button>
                      )}
                      <Button as={Link} to={`/projects/${proj._id}/chat`} size="sm" variant="secondary">
                        <MessageSquare size={14} /> Chat
                      </Button>
                      <Button as={Link} to={`/projects/${proj._id}/overview`} size="sm" variant="ghost">
                        Overview <ArrowUpRight size={13} />
                      </Button>
                    </div>
                  )}
                </div>

                <div className={styles.teamMembersGrid}>
                  {members.map((m, idx) => {
                    const u = m.user || {};
                    const isLead =
                      m.role === 'Project Lead' || (creatorId && String(u._id) === String(creatorId));
                    const key = `${proj._id}:${u._id}`;

                    return (
                      <div key={u._id || idx} className={styles.rosterItem}>
                        <div className={styles.rosterPerson}>
                          <span className={styles.avatar}>
                            {u.name ? u.name.charAt(0).toUpperCase() : 'M'}
                          </span>
                          <div className={styles.rosterMeta}>
                            <strong>
                              {u.name || 'Member'} {isLead ? '· Lead' : ''}
                            </strong>
                            <small>
                              {m.role || 'Contributor'}
                              {u.college ? ` · ${u.college}` : ''}
                            </small>
                            {viewerIsLead && !isLead && m.membershipStatus === 'TRIAL' && (
                              <small style={{ color: 'var(--status-warning)' }}>
                                7-Day Trial
                                {m.trialEndsAt
                                  ? ` (ends ${new Date(m.trialEndsAt).toLocaleDateString()})`
                                  : ''}
                              </small>
                            )}
                          </div>
                        </div>

                        {viewerIsLead && !isLead && u._id && (
                          <div className={styles.recordActions}>
                            {m.membershipStatus === 'TRIAL' && (
                              <Button
                                size="sm"
                                variant="secondary"
                                onClick={async () => {
                                  await teamsApi.manageTrial(proj._id, u._id, 'confirm');
                                  pushToast(`Confirmed ${u.name}.`, 'success');
                                  queryClient.invalidateQueries({ queryKey: queryKeys.myTeams });
                                }}
                              >
                                <GraduationCap size={12} /> Confirm
                              </Button>
                            )}
                            <Button
                              size="sm"
                              variant="ghost"
                              disabled={removingKey === key}
                              onClick={() => handleRemoveMember(proj._id, u._id, u.name || 'Member')}
                              aria-label={`Remove ${u.name}`}
                            >
                              <UserMinus size={13} />
                            </Button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
