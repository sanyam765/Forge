import { useState } from 'react';
import {
  Check,
  Clock,
  Code2,
  GraduationCap,
  Lock,
  Mail,
  ShieldCheck,
  Trophy,
  Users,
  X,
} from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../../app/providers/AuthProvider';
import { applicationsApi, startupApi } from '../../shared/api/client';
import { useProjectApplicationsQuery, useProjectQuery } from '../../shared/api/queries';
import { queryKeys } from '../../shared/api/queryKeys';
import { Badge, Button, EmptyState, Skeleton, useToast } from '../../shared/ui';
import styles from './applications.module.css';

export default function ProjectApplicationsPage() {
  const { id: projectId } = useParams();
  const { user: currentUser } = useAuth();
  const { pushToast } = useToast();
  const queryClient = useQueryClient();

  const [activeFilter, setActiveFilter] = useState('all');
  const [busyId, setBusyId] = useState(null);
  const [triageNotes, setTriageNotes] = useState({});

  const { data: projRes, isLoading: loadingProj } = useProjectQuery(projectId);
  const project = projRes?.project;
  const isLeadOrAdminUser =
    currentUser?.role === 'admin' ||
    (project &&
      currentUser &&
      String(project.creator?._id || project.creator) === String(currentUser._id));

  const { data: appsRes, isLoading: loadingApps, error } = useProjectApplicationsQuery(
    projectId,
    Boolean(project && isLeadOrAdminUser)
  );

  const applications = appsRes?.applications || [];
  const loading = loadingProj || (Boolean(isLeadOrAdminUser) && loadingApps);

  if (!loadingProj && project && !isLeadOrAdminUser) {
    return (
      <div className={styles.pageWrap}>
        <EmptyState
          icon={Lock}
          title="Project Lead & Admin Access Only"
          description="Only the creator of this project, Startup Owner, or platform admin can triage applicants."
          actions={
            <Button as={Link} to={`/projects/${projectId}/overview`}>
              Back to Project
            </Button>
          }
        />
      </div>
    );
  }

  const handleDecision = async (app, action) => {
    try {
      setBusyId(app._id);
      const note = triageNotes[app._id]?.trim();
      const res = note
        ? await startupApi.fastTrackApplication(app._id, {
            action,
            startupNotes: note,
            version: app.version,
          })
        : action === 'accept'
        ? await applicationsApi.accept(app._id, app.version)
        : await applicationsApi.reject(app._id, app.version);

      if (res.success) {
        if (action === 'accept') {
          pushToast('Applicant accepted into team on a 7-day trial.', 'success');
        } else {
          pushToast('Application declined.', 'info');
        }
        queryClient.invalidateQueries({ queryKey: queryKeys.projectApplications(projectId) });
        queryClient.invalidateQueries({ queryKey: queryKeys.project(projectId) });
      }
    } catch (err) {
      pushToast(err.message || `Could not ${action} application.`, 'error');
      queryClient.invalidateQueries({ queryKey: queryKeys.projectApplications(projectId) });
    } finally {
      setBusyId(null);
    }
  };

  const isStartupProject = Boolean(
    project?.organization ||
      project?.hiringGate?.minProofScore ||
      project?.hiringGate?.minApprovedTasks ||
      project?.hiringGate?.requirePortfolio ||
      project?.hiringGate?.screeningQuestions?.length
  );

  const filtered = applications.filter((a) => {
    if (isStartupProject) {
      if (activeFilter === 'qualified') {
        return a.status === 'pending' && a.qualificationStatus === 'QUALIFIED';
      }
      if (activeFilter === 'below') {
        return a.status === 'pending' && a.qualificationStatus === 'BELOW_GATE';
      }
    }
    if (activeFilter === 'all') return true;
    return a.status === activeFilter;
  });

  const counts = {
    all: applications.length,
    qualified: applications.filter(
      (a) => a.status === 'pending' && a.qualificationStatus === 'QUALIFIED'
    ).length,
    pending: applications.filter((a) => a.status === 'pending').length,
    below: applications.filter(
      (a) => a.status === 'pending' && a.qualificationStatus === 'BELOW_GATE'
    ).length,
    accepted: applications.filter((a) => a.status === 'accepted').length,
    rejected: applications.filter((a) => a.status === 'rejected').length,
  };

  const filterTabs = isStartupProject
    ? [
        { key: 'all', label: `All Ranked (${counts.all})` },
        { key: 'qualified', label: `Fast-Track Qualified (${counts.qualified})` },
        { key: 'pending', label: `All Pending (${counts.pending})` },
        { key: 'below', label: `Below Gate (${counts.below})` },
        { key: 'accepted', label: `Accepted (${counts.accepted})` },
        { key: 'rejected', label: `Rejected (${counts.rejected})` },
      ]
    : [
        { key: 'all', label: `All (${counts.all})` },
        { key: 'pending', label: `Pending Review (${counts.pending})` },
        { key: 'accepted', label: `Accepted (${counts.accepted})` },
        { key: 'rejected', label: `Rejected (${counts.rejected})` },
      ];

  return (
    <div className={styles.pageWrap}>
      <div className={styles.filterRow}>
        {filterTabs.map((f) => (
          <button
            key={f.key}
            type="button"
            className={[styles.filterTab, activeFilter === f.key ? styles.filterTabActive : '']
              .filter(Boolean)
              .join(' ')}
            onClick={() => setActiveFilter(f.key)}
          >
            {f.label}
          </button>
        ))}
      </div>

      {error && <div className="banner-notice is-error">{error.message}</div>}

      {loading ? (
        <div className={styles.grid}>
          <Skeleton height={220} />
          <Skeleton height={220} />
        </div>
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={Users}
          title="No applications in this filter"
          description={
            activeFilter === 'all'
              ? 'No Citizens have applied yet. Share your hiring call to recruit proof-verified builders.'
              : `No ${activeFilter} applications right now.`
          }
        />
      ) : (
        <div className={styles.grid}>
          {filtered.map((app) => {
            const applicant = app.applicant || {};
            const isBusy = busyId === app._id;
            const proof = app.proofSnapshot || {
              reputationScore: applicant.reputation || 0,
              approvedTasksCount: 0,
              codeEditsCount: 0,
            };

            return (
              <article key={app._id} className={styles.card}>
                <div className={styles.cardTop}>
                  <div className={styles.profileRow}>
                    <span className={styles.avatar}>
                      {applicant.name ? applicant.name.charAt(0).toUpperCase() : 'S'}
                    </span>
                    <div>
                      <strong>{applicant.name || 'Candidate'}</strong>
                      <div className={styles.subLine}>
                        {applicant.college && (
                          <span>
                            <GraduationCap size={12} style={{ display: 'inline', marginRight: 3 }} />
                            {applicant.college}
                          </span>
                        )}
                        <span>
                          <Mail size={12} style={{ display: 'inline', marginRight: 3 }} />
                          {applicant.email}
                        </span>
                      </div>
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
                    {isStartupProject && app.qualificationStatus && (
                      <Badge
                        variant={
                          app.qualificationStatus === 'QUALIFIED'
                            ? 'success'
                            : app.qualificationStatus === 'NEEDS_REVIEW'
                            ? 'warning'
                            : 'danger'
                        }
                      >
                        <ShieldCheck size={11} /> {app.readinessScore ?? 100}% ·{' '}
                        {app.qualificationStatus}
                      </Badge>
                    )}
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
                  </div>
                </div>

                <div className={styles.pillRow}>
                  {isStartupProject && (
                    <>
                      <Badge variant="accent">
                        <Trophy size={11} /> {proof.reputationScore} Proof pts
                      </Badge>
                      <Badge>
                        <Check size={11} /> {proof.approvedTasksCount} Approved Tasks
                      </Badge>
                      <Badge>
                        <Code2 size={11} /> {proof.codeEditsCount} Code Edits
                      </Badge>
                    </>
                  )}
                  <Badge variant="brass">Role: {app.requestedRole || 'Contributor'}</Badge>
                  {typeof app.skillMatchScore === 'number' && (
                    <Badge variant="accent">Skill Match: {app.skillMatchScore}%</Badge>
                  )}
                  {app.experienceLevel && <Badge>{app.experienceLevel}</Badge>}
                  {app.portfolioUrl && /^https?:\/\//i.test(app.portfolioUrl) && (
                    <a href={app.portfolioUrl} target="_blank" rel="noopener noreferrer">
                      <Badge variant="accent">Portfolio ↗</Badge>
                    </a>
                  )}
                </div>

                {app.relevantSkills?.length > 0 && (
                  <div className={styles.pillRow}>
                    {app.relevantSkills.map((s) => (
                      <Badge key={s} variant="skill">
                        {s}
                      </Badge>
                    ))}
                  </div>
                )}

                <div className={styles.statement}>
                  &ldquo;{app.message || 'No statement provided.'}&rdquo;
                </div>

                {isStartupProject && app.screeningAnswers?.length > 0 && (
                  <div
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.4rem',
                      padding: '0.6rem 0.75rem',
                      borderRadius: 'var(--radius-md)',
                      background: 'var(--bg-subtle)',
                      border: '1px solid var(--border-subtle)',
                      fontSize: '0.78rem',
                    }}
                  >
                    <strong>Startup Screening Answers</strong>
                    {app.screeningAnswers.map((qa, idx) => (
                      <div key={idx}>
                        <div className="field-hint">
                          Q{idx + 1}: {qa.question}
                        </div>
                        <div>{qa.answer || 'No answer'}</div>
                      </div>
                    ))}
                  </div>
                )}

                {isStartupProject && app.status === 'pending' && (
                  <input
                    className="field-input"
                    placeholder="Optional internal evaluation note..."
                    value={triageNotes[app._id] ?? app.startupNotes ?? ''}
                    onChange={(e) =>
                      setTriageNotes((prev) => ({ ...prev, [app._id]: e.target.value }))
                    }
                  />
                )}

                <div className={styles.cardFoot}>
                  <span className="field-hint">
                    <Clock size={12} style={{ display: 'inline', marginRight: 4 }} />
                    {new Date(app.createdAt).toLocaleDateString()}
                  </span>
                  {app.status === 'pending' && (
                    <div className={styles.decisionRow}>
                      <Button
                        size="sm"
                        loading={isBusy}
                        onClick={() => handleDecision(app, 'accept')}
                      >
                        <Check size={14} /> {isStartupProject ? 'Fast-Track Accept' : 'Accept'}
                      </Button>
                      <Button
                        size="sm"
                        variant="secondary"
                        loading={isBusy}
                        onClick={() => handleDecision(app, 'reject')}
                      >
                        <X size={14} /> Reject
                      </Button>
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
