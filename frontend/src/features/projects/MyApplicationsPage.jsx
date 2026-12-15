import { useState } from 'react';
import { ArrowRight, Clock, FileCheck, Trash2 } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../../app/providers/AuthProvider';
import { applicationsApi } from '../../shared/api/client';
import { useMyApplicationsQuery } from '../../shared/api/queries';
import { queryKeys } from '../../shared/api/queryKeys';
import { Badge, Button, EmptyState, Skeleton, useToast } from '../../shared/ui';
import styles from './projects.module.css';

export default function MyApplicationsPage() {
  const { user } = useAuth();
  const { pushToast } = useToast();
  const queryClient = useQueryClient();
  const { data: res, isLoading, error } = useMyApplicationsQuery(Boolean(user?._id));
  const applications = res?.applications || [];
  const [withdrawingId, setWithdrawingId] = useState(null);
  const [trialBusyId, setTrialBusyId] = useState(null);

  const handleRespondTrial = async (appId, accept) => {
    try {
      setTrialBusyId(appId);
      const out = await applicationsApi.respondTrial(appId, accept);
      if (out.success) {
        pushToast(
          accept ? 'Trial terms accepted — welcome to the team!' : 'Trial offer declined.',
          accept ? 'success' : 'info'
        );
        queryClient.invalidateQueries({ queryKey: queryKeys.myApplications });
        queryClient.invalidateQueries({ queryKey: queryKeys.myTeams });
      }
    } catch (err) {
      pushToast(err.message || 'Could not respond to trial offer.', 'error');
    } finally {
      setTrialBusyId(null);
    }
  };

  const handleWithdraw = async (appId) => {
    if (!window.confirm('Withdraw this application?')) return;
    try {
      setWithdrawingId(appId);
      const del = await applicationsApi.withdraw(appId);
      if (del.success) {
        pushToast('Application withdrawn.', 'info');
        queryClient.invalidateQueries({ queryKey: queryKeys.myApplications });
      }
    } catch (err) {
      pushToast(err.message || 'Could not withdraw application.', 'error');
    } finally {
      setWithdrawingId(null);
    }
  };

  return (
    <div className={styles.pageWrap}>
      <header className={styles.pageIntro}>
        <div>
          <span className="eyebrow">
            <i className="eyebrow-dot" /> OUTGOING TEAM REQUESTS
          </span>
          <h1>My Applications</h1>
          <p>Track applications you&apos;ve sent to join collaborative projects across Forge.</p>
        </div>
        <Button as={Link} to="/explore" size="sm" variant="secondary">
          Explore More Projects
        </Button>
      </header>

      {error && <div className="banner-notice is-error">{error.message}</div>}

      {isLoading ? (
        <div className={styles.recordList}>
          <Skeleton height={130} />
          <Skeleton height={130} />
        </div>
      ) : applications.length === 0 ? (
        <EmptyState
          icon={FileCheck}
          title="No applications sent yet"
          description="Discover open project calls on Explore and apply with your skills."
          actions={
            <Button as={Link} to="/explore">
              Explore Projects <ArrowRight size={15} />
            </Button>
          }
        />
      ) : (
        <div className={styles.recordList}>
          {applications.map((app) => {
            const proj = app.project || {};
            return (
              <article key={app._id} className={styles.recordCard}>
                <div className={styles.recordMain}>
                  <div className={styles.pillRow}>
                    <Badge>{proj.category || 'Project'}</Badge>
                    <Badge
                      variant={
                        app.status === 'accepted'
                          ? 'success'
                          : app.status === 'rejected'
                          ? 'danger'
                          : 'warning'
                      }
                    >
                      {app.status.toUpperCase()}
                    </Badge>
                    <Badge variant="brass">Role: {app.requestedRole || 'Contributor'}</Badge>
                  </div>
                  <h2>
                    {proj._id ? (
                      <Link to={`/projects/${proj._id}/overview`}>{proj.title}</Link>
                    ) : (
                      'Unavailable Project'
                    )}
                  </h2>
                  {app.message && <p className={styles.proseBody}>&ldquo;{app.message}&rdquo;</p>}
                  {Array.isArray(app.failedReasons) && app.failedReasons.length > 0 && (
                    <div className="banner-notice is-error" style={{ marginTop: '0.5rem' }}>
                      <strong>Unmet gate checks:</strong> {app.failedReasons.join(' · ')}
                    </div>
                  )}
                  {app.trialTerms?.scope && (
                    <p className="field-hint" style={{ marginTop: '0.35rem' }}>
                      Trial Terms: <strong>{app.trialTerms.durationDays || 7} days</strong> ·{' '}
                      <strong>{app.trialTerms.compensationType || 'UNPAID'}</strong>
                      {app.trialTerms.compensationAmount ? ` (${app.trialTerms.compensationAmount})` : ''} —{' '}
                      {app.trialTerms.scope}
                    </p>
                  )}
                </div>

                <div className={styles.recordSide}>
                  <span className="field-hint">
                    <Clock size={12} style={{ display: 'inline', marginRight: 4 }} />
                    Applied {new Date(app.createdAt).toLocaleDateString()}
                  </span>
                  <div className={styles.recordActions}>
                    {app.status === 'trial_offered' && (
                      <>
                        <Button
                          size="sm"
                          loading={trialBusyId === app._id}
                          onClick={() => handleRespondTrial(app._id, true)}
                        >
                          Accept Trial Terms
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          loading={trialBusyId === app._id}
                          onClick={() => handleRespondTrial(app._id, false)}
                        >
                          Decline
                        </Button>
                      </>
                    )}
                    {app.status === 'accepted' && proj._id && (
                      <Button as={Link} to={`/projects/${proj._id}/board`} size="sm">
                        Open My Tasks
                      </Button>
                    )}
                    {app.status === 'pending' && (
                      <Button
                        size="sm"
                        variant="ghost"
                        loading={withdrawingId === app._id}
                        onClick={() => handleWithdraw(app._id)}
                      >
                        <Trash2 size={13} /> Withdraw
                      </Button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
