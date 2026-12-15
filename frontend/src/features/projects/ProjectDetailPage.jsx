import { useEffect, useState } from 'react';
import {
  ArrowRight,
  Check,
  CheckCircle2,
  Clock,
  Code2,
  ExternalLink,
  FileText,
  Flag,
  MessageSquare,
  Send,
  ShieldCheck,
  Tag,
  Trash2,
  UserMinus,
  Users,
  X,
} from 'lucide-react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../../app/providers/AuthProvider';
import {
  applicationsApi,
  citizenApi,
  projectsApi,
  reportsApi,
  teamsApi,
} from '../../shared/api/client';
import { useMyApplicationsQuery, useProjectQuery } from '../../shared/api/queries';
import { queryKeys } from '../../shared/api/queryKeys';
import { Badge, Button, Dialog, DialogContent, EmptyState, Skeleton, useToast } from '../../shared/ui';
import styles from './projects.module.css';

export default function ProjectDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const { user: currentUser } = useAuth();
  const { pushToast } = useToast();
  const queryClient = useQueryClient();

  const { data: projRes, isLoading, error } = useProjectQuery(id);
  const { data: appsRes } = useMyApplicationsQuery(Boolean(currentUser?._id));

  const project = projRes?.project;
  const myApplication = (appsRes?.applications || []).find(
    (app) => (app.project?._id || app.project) === id
  );

  const [showApplyModal, setShowApplyModal] = useState(false);
  const [applyForm, setApplyForm] = useState({
    requestedRole: '',
    experienceLevel: 'Intermediate',
    availability: '10-15 hrs/week',
    relevantSkills: [],
    portfolioUrl: '',
    message: '',
    screeningAnswers: {},
  });
  const [qualification, setQualification] = useState(null);
  const [applying, setApplying] = useState(false);
  const [applyError, setApplyError] = useState('');

  const hasProjectGate = Boolean(
    project?.organization ||
      project?.hiringGate?.minProofScore ||
      project?.hiringGate?.minApprovedTasks ||
      project?.hiringGate?.requirePortfolio ||
      project?.hiringGate?.screeningQuestions?.length
  );

  useEffect(() => {
    if (!currentUser?._id || !id || !hasProjectGate) return;
    citizenApi
      .checkQualification(id, {
        experienceLevel: applyForm.experienceLevel,
        portfolioUrl: applyForm.portfolioUrl,
      })
      .then((res) => {
        if (res?.success) setQualification(res);
      })
      .catch(() => {});
  }, [currentUser?._id, id, hasProjectGate, applyForm.experienceLevel, applyForm.portfolioUrl]);

  const [showReportModal, setShowReportModal] = useState(false);
  const [reportForm, setReportForm] = useState({
    reason: 'Inappropriate Content',
    details: '',
  });
  const [reporting, setReporting] = useState(false);
  const [deletingProject, setDeletingProject] = useState(false);
  const [removingMemberId, setRemovingMemberId] = useState(null);

  if (isLoading) {
    return (
      <div className={styles.pageWrap}>
        <Skeleton height={260} />
      </div>
    );
  }

  if (error || !project) {
    return (
      <div className={styles.pageWrap}>
        <EmptyState
          title="Project Not Found"
          description={error?.message || 'The requested project could not be loaded.'}
          actions={
            <Button as={Link} to="/explore">
              Back to Explore
            </Button>
          }
        />
      </div>
    );
  }

  const creatorId = project.creator?._id || project.creator;
  const isCreator = Boolean(currentUser) && String(creatorId) === String(currentUser._id);
  const teamMembers = project.team?.members || [];
  const isMember =
    Boolean(currentUser) &&
    teamMembers.some((m) => String(m.user?._id || m.user) === String(currentUser._id));
  const spotsLeft = Math.max(0, project.maxTeamSize - (teamMembers.length || 1));
  const isFull = spotsLeft <= 0;

  const openApplyDialog = () => {
    setApplyError('');
    setApplyForm((prev) => ({
      ...prev,
      requestedRole: prev.requestedRole || project.requiredRoles?.[0] || 'Contributor',
    }));
    setShowApplyModal(true);
  };

  const handleApply = async (e) => {
    e.preventDefault();
    if (!applyForm.message.trim()) {
      setApplyError('Please add a brief note explaining your skills and interest.');
      return;
    }
    try {
      setApplying(true);
      setApplyError('');
      const screeningQuestions = project.hiringGate?.screeningQuestions || [];
      const screeningAnswers = screeningQuestions.map((q, idx) => ({
        question: q,
        answer: (applyForm.screeningAnswers[idx] || '').trim(),
      }));

      const res = await applicationsApi.apply({
        projectId: id,
        requestedRole: applyForm.requestedRole || 'Contributor',
        experienceLevel: applyForm.experienceLevel,
        availability: applyForm.availability,
        relevantSkills: applyForm.relevantSkills,
        portfolioUrl: applyForm.portfolioUrl.trim(),
        message: applyForm.message.trim(),
        screeningAnswers,
      });
      if (res.success) {
        pushToast('Application sent to the project lead!', 'success');
        setShowApplyModal(false);
        queryClient.invalidateQueries({ queryKey: queryKeys.myApplications });
      }
    } catch (err) {
      setApplyError(err.message || 'Failed to submit application.');
    } finally {
      setApplying(false);
    }
  };

  const handleDeleteProject = async () => {
    if (!window.confirm(`Delete "${project.title}"? This removes the project, team, and applications.`)) {
      return;
    }
    try {
      setDeletingProject(true);
      const res = await projectsApi.delete(id);
      if (res.success) {
        pushToast('Project deleted.', 'info');
        queryClient.invalidateQueries({ queryKey: queryKeys.myProjects });
        navigate('/app/projects');
      }
    } catch (err) {
      pushToast(err.message || 'Could not delete project.', 'error');
    } finally {
      setDeletingProject(false);
    }
  };

  const handleRemoveMember = async (userId, memberName) => {
    if (!window.confirm(`Remove ${memberName} from this team?`)) return;
    try {
      setRemovingMemberId(userId);
      const res = await teamsApi.removeMember(id, userId);
      if (res.success) {
        pushToast(`Removed ${memberName} from roster.`, 'info');
        queryClient.invalidateQueries({ queryKey: queryKeys.project(id) });
      }
    } catch (err) {
      pushToast(err.message || 'Could not remove member.', 'error');
    } finally {
      setRemovingMemberId(null);
    }
  };

  const handleReportSubmit = async (e) => {
    e.preventDefault();
    try {
      setReporting(true);
      const res = await reportsApi.create({
        projectId: id,
        reason: reportForm.reason,
        details: reportForm.details.trim(),
      });
      if (res.success) {
        pushToast('Report submitted to platform administrators.', 'success');
        setShowReportModal(false);
        setReportForm({ reason: 'Inappropriate Content', details: '' });
      }
    } catch (err) {
      pushToast(err.message || 'Could not submit report.', 'error');
    } finally {
      setReporting(false);
    }
  };

  return (
    <div className={styles.pageWrap}>
      <div className={styles.overviewGrid}>
        <div className={styles.mainCol}>
          <article className={styles.sectionCard}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
              <h2 className={styles.cardTitle}>
                <FileText size={18} /> Project Brief
              </h2>
              {currentUser && !isCreator && (
                <Button size="sm" variant="ghost" onClick={() => setShowReportModal(true)}>
                  <Flag size={13} /> Report
                </Button>
              )}
            </div>

            <p className={styles.proseBody}>{project.description}</p>

            <div className={styles.metaBar}>
              <div className={styles.metaCell}>
                <span>PROJECT LEAD</span>
                <strong>{project.creator?.name || 'Lead'}</strong>
              </div>
              <div className={styles.metaCell}>
                <span>CAPACITY</span>
                <strong>
                  {teamMembers.length} / {project.maxTeamSize} Members
                </strong>
              </div>
              <div className={styles.metaCell}>
                <span>TRACK</span>
                <strong>{project.projectType?.toUpperCase() || 'COLLABORATION'}</strong>
              </div>
              {project.deadline && (
                <div className={styles.metaCell}>
                  <span>DEADLINE</span>
                  <strong>{new Date(project.deadline).toLocaleDateString()}</strong>
                </div>
              )}
            </div>
          </article>

          {project.requiredSkills?.length > 0 && (
            <article className={styles.sectionCard}>
              <h2 className={styles.cardTitle}>
                <Tag size={18} /> Required Stack
              </h2>
              <div className={styles.pillRow}>
                {project.requiredSkills.map((s) => (
                  <Badge key={s} variant="skill">
                    {s}
                  </Badge>
                ))}
              </div>
            </article>
          )}

          {project.requiredRoles?.length > 0 && (
            <article className={styles.sectionCard}>
              <h2 className={styles.cardTitle}>
                <Users size={18} /> Roles Needed
              </h2>
              <div className={styles.rolesGrid}>
                {project.requiredRoles.map((role) => (
                  <div key={role} className={styles.roleBox}>
                    <strong>{role}</strong>
                    <Badge variant="success">Recruiting</Badge>
                  </div>
                ))}
              </div>
            </article>
          )}
        </div>

        <aside className={styles.sideCol}>
          <article className={styles.sectionCard}>
            {isCreator && (
              <>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <ShieldCheck size={18} style={{ color: 'var(--accent-secondary)' }} />
                  <strong>You Lead This Project</strong>
                </div>
                <p className="field-hint">
                  Manage incoming applicants, assign tasks, and review live builds.
                </p>
                <div className={styles.actionStack}>
                  <Button as={Link} to={`/projects/${project._id}/control`} block>
                    Open Mission Control
                  </Button>
                  <Button as={Link} to={`/projects/${project._id}/applicants`} variant="secondary" block>
                    <Users size={15} /> Review Applicants
                  </Button>
                  <Button as={Link} to={`/projects/${project._id}/chat`} variant="secondary" block>
                    <MessageSquare size={15} /> Team Chat
                  </Button>
                  <Button
                    variant="danger"
                    block
                    loading={deletingProject}
                    onClick={handleDeleteProject}
                  >
                    <Trash2 size={14} /> Delete Project
                  </Button>
                </div>
              </>
            )}

            {!isCreator && isMember && (
              <>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <CheckCircle2 size={18} style={{ color: 'var(--status-success)' }} />
                  <strong>Active Team Contributor</strong>
                </div>
                <p className="field-hint">
                  Open your assigned Kanban tasks or launch the full-screen Code Editor tab.
                </p>
                <div className={styles.actionStack}>
                  <Button as={Link} to={`/projects/${project._id}/board`} block>
                    Open My Tasks
                  </Button>
                  <Button
                    as="a"
                    href={`/projects/${project._id}/editor`}
                    target="_blank"
                    rel="noopener noreferrer"
                    variant="secondary"
                    block
                  >
                    <Code2 size={15} /> Open Full Code Editor <ExternalLink size={12} />
                  </Button>
                  <Button as={Link} to={`/projects/${project._id}/chat`} variant="secondary" block>
                    <MessageSquare size={15} /> Team Chat
                  </Button>
                </div>
              </>
            )}

            {!isCreator && !isMember && myApplication && (
              <>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <Clock size={18} style={{ color: 'var(--accent-primary)' }} />
                  <strong>Application {myApplication.status.toUpperCase()}</strong>
                </div>
                <p className="field-hint">
                  Applied as <strong>{myApplication.requestedRole || 'Contributor'}</strong>
                </p>
                {myApplication.status === 'rejected' && !isFull && project.status === 'open' && (
                  <Button size="sm" block onClick={openApplyDialog}>
                    Re-apply to Join Team <ArrowRight size={14} />
                  </Button>
                )}
                <Button as={Link} to="/app/applications" variant="ghost" size="sm" block>
                  View my applications
                </Button>
              </>
            )}

            {!currentUser && (
              <>
                <strong>Join this build</strong>
                <p className="field-hint">Sign in to apply for an open role on this roster.</p>
                <Button as={Link} to="/login" state={{ from: location }} block>
                  Sign In to Apply <ArrowRight size={15} />
                </Button>
              </>
            )}

            {currentUser && !isCreator && !isMember && !myApplication && (
              <>
                <strong>Open for Applications</strong>
                <p className="field-hint">
                  {isFull || project.status !== 'open'
                    ? 'This project is currently not accepting new applications.'
                    : `${spotsLeft} open seat${spotsLeft === 1 ? '' : 's'} remaining on this team.`}
                </p>

                {hasProjectGate && qualification && (
                  <div
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.35rem',
                      padding: '0.65rem',
                      borderRadius: 'var(--radius-md)',
                      background: 'var(--bg-subtle)',
                      border: '1px solid var(--border-subtle)',
                      fontSize: '0.78rem',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <strong>Startup Qualification Check</strong>
                      <Badge
                        variant={
                          qualification.qualificationStatus === 'QUALIFIED'
                            ? 'success'
                            : qualification.qualificationStatus === 'NEEDS_REVIEW'
                            ? 'warning'
                            : 'danger'
                        }
                      >
                        {qualification.readinessScore}% Readiness
                      </Badge>
                    </div>
                    {(qualification.gateChecks || [])
                      .filter((g) => g.key !== 'screening')
                      .map((g) => (
                        <div key={g.key} style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                          {g.passed ? (
                            <Check size={13} style={{ color: 'var(--status-success)' }} />
                          ) : (
                            <X size={13} style={{ color: 'var(--status-danger)' }} />
                          )}
                          <span>
                            {g.label} (yours: {String(g.actual)})
                          </span>
                        </div>
                      ))}
                    {qualification.failedReasons?.length > 0 && (
                      <div className="field-hint" style={{ color: 'var(--status-danger)', marginTop: '0.25rem' }}>
                        Why not qualified yet: {qualification.failedReasons.join(' · ')}
                      </div>
                    )}
                  </div>
                )}

                {project.trialTerms?.scope && (
                  <div
                    style={{
                      padding: '0.65rem',
                      borderRadius: 'var(--radius-md)',
                      background: 'var(--bg-subtle)',
                      border: '1px solid var(--border-subtle)',
                      fontSize: '0.78rem',
                    }}
                  >
                    <strong>Trial Terms Before Acceptance</strong>
                    <div className="field-hint">
                      Duration: <strong>{project.trialTerms.durationDays || 7} days</strong> ·{' '}
                      <strong>{project.trialTerms.compensationType || 'UNPAID'}</strong>
                      {project.trialTerms.compensationAmount
                        ? ` (${project.trialTerms.compensationAmount})`
                        : ''}
                    </div>
                    <div className="field-hint">Scope: {project.trialTerms.scope}</div>
                  </div>
                )}

                {!isFull && project.status === 'open' && (
                  <Button size="lg" block onClick={openApplyDialog}>
                    Apply to Join Team <ArrowRight size={16} />
                  </Button>
                )}
              </>
            )}
          </article>

          <article className={styles.sectionCard}>
            <h2 className={styles.cardTitle}>
              <Users size={18} /> Active Roster ({teamMembers.length})
            </h2>
            <div className={styles.rosterList}>
              {teamMembers.map((m, idx) => {
                const u = m.user || {};
                const isLead =
                  m.role === 'Project Lead' || String(u._id || m.user) === String(creatorId);
                return (
                  <div key={u._id || idx} className={styles.rosterItem}>
                    <div className={styles.rosterPerson}>
                      <span className={styles.avatar}>{(u.name || 'M').charAt(0).toUpperCase()}</span>
                      <div className={styles.rosterMeta}>
                        <strong>
                          {u.name || 'Member'} {isLead && '· Lead'}
                        </strong>
                        <small>{m.role || 'Contributor'}</small>
                      </div>
                    </div>
                    {isCreator && !isLead && u._id && (
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={removingMemberId === u._id}
                        onClick={() => handleRemoveMember(u._id, u.name || 'Member')}
                        aria-label={`Remove ${u.name}`}
                      >
                        <UserMinus size={14} />
                      </Button>
                    )}
                  </div>
                );
              })}
            </div>
          </article>
        </aside>
      </div>

      {/* Radix Apply Dialog */}
      <Dialog open={showApplyModal} onOpenChange={setShowApplyModal}>
        <DialogContent
          kicker="APPLICATION DISPATCH"
          title={`Apply to ${project.title}`}
          description="Your relevant skills help calculate an automatic skill-match score for the Lead."
        >
          {applyError && (
            <div className="banner-notice is-error" style={{ marginBottom: '0.75rem' }}>
              {applyError}
            </div>
          )}
          <form onSubmit={handleApply} className={styles.modalForm}>
            <div className="field-group">
              <label htmlFor="apply-role" className="field-label">
                Preferred Role
              </label>
              <select
                id="apply-role"
                className="field-select"
                value={applyForm.requestedRole}
                onChange={(e) => setApplyForm((p) => ({ ...p, requestedRole: e.target.value }))}
              >
                {(project.requiredRoles?.length
                  ? project.requiredRoles
                  : ['Frontend Developer', 'Backend Engineer', 'Contributor']
                ).map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>

            <div className={styles.formRow2}>
              <div className="field-group">
                <label htmlFor="apply-exp" className="field-label">
                  Experience
                </label>
                <select
                  id="apply-exp"
                  className="field-select"
                  value={applyForm.experienceLevel}
                  onChange={(e) =>
                    setApplyForm((p) => ({ ...p, experienceLevel: e.target.value }))
                  }
                >
                  <option value="Beginner">Beginner</option>
                  <option value="Intermediate">Intermediate</option>
                  <option value="Advanced">Advanced</option>
                </select>
              </div>
              <div className="field-group">
                <label htmlFor="apply-avail" className="field-label">
                  Availability
                </label>
                <select
                  id="apply-avail"
                  className="field-select"
                  value={applyForm.availability}
                  onChange={(e) => setApplyForm((p) => ({ ...p, availability: e.target.value }))}
                >
                  <option value="5-10 hrs/week">5-10 hrs/week</option>
                  <option value="10-15 hrs/week">10-15 hrs/week</option>
                  <option value="15+ hrs/week">15+ hrs/week</option>
                </select>
              </div>
            </div>

            {project.requiredSkills?.length > 0 && (
              <div className="field-group">
                <span className="field-label">Select matching skills you hold</span>
                <div className={styles.pillRow}>
                  {project.requiredSkills.map((sk) => {
                    const selected = applyForm.relevantSkills.includes(sk);
                    return (
                      <button
                        key={sk}
                        type="button"
                        className={styles.suggestionChip}
                        style={
                          selected
                            ? {
                                background: 'var(--accent-primary-subtle)',
                                borderColor: 'var(--border-accent)',
                                color: 'var(--accent-primary)',
                              }
                            : undefined
                        }
                        onClick={() =>
                          setApplyForm((p) => ({
                            ...p,
                            relevantSkills: selected
                              ? p.relevantSkills.filter((x) => x !== sk)
                              : [...p.relevantSkills, sk],
                          }))
                        }
                      >
                        {selected ? '✓ ' : '+ '}
                        {sk}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="field-group">
              <label htmlFor="apply-portfolio" className="field-label">
                GitHub / Portfolio URL{' '}
                {project.hiringGate?.requirePortfolio ? '(Required by Startup Gate)' : '(Optional)'}
              </label>
              <input
                id="apply-portfolio"
                type="url"
                className="field-input"
                placeholder="https://github.com/username"
                value={applyForm.portfolioUrl}
                onChange={(e) => setApplyForm((p) => ({ ...p, portfolioUrl: e.target.value }))}
                required={Boolean(project.hiringGate?.requirePortfolio)}
              />
            </div>

            {project.hiringGate?.screeningQuestions?.length > 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
                <span className="field-label">Startup Screening Questions</span>
                {project.hiringGate.screeningQuestions.map((q, idx) => (
                  <div key={idx} className="field-group">
                    <label htmlFor={`screen-q-${idx}`} className="field-hint" style={{ color: 'var(--text-primary)' }}>
                      Q{idx + 1}: {q}
                    </label>
                    <textarea
                      id={`screen-q-${idx}`}
                      rows={2}
                      className="field-textarea"
                      placeholder="Concise, concrete answer..."
                      value={applyForm.screeningAnswers[idx] || ''}
                      onChange={(e) =>
                        setApplyForm((p) => ({
                          ...p,
                          screeningAnswers: { ...p.screeningAnswers, [idx]: e.target.value },
                        }))
                      }
                      required
                    />
                  </div>
                ))}
              </div>
            )}

            <div className="field-group">
              <label htmlFor="apply-msg" className="field-label">
                Statement of Interest
              </label>
              <textarea
                id="apply-msg"
                rows={3}
                className="field-textarea"
                placeholder="Tell the Lead what you've built and how you'd contribute..."
                value={applyForm.message}
                onChange={(e) => setApplyForm((p) => ({ ...p, message: e.target.value }))}
                required
              />
            </div>

            <Button type="submit" block loading={applying}>
              <Send size={15} /> Submit Application
            </Button>
          </form>
        </DialogContent>
      </Dialog>

      {/* Radix Report Dialog */}
      <Dialog open={showReportModal} onOpenChange={setShowReportModal}>
        <DialogContent
          kicker="MODERATION"
          title="Report Project"
          description="Provide context for Forge administrators to review."
        >
          <form onSubmit={handleReportSubmit} className={styles.modalForm}>
            <div className="field-group">
              <label htmlFor="report-reason" className="field-label">
                Reason
              </label>
              <select
                id="report-reason"
                className="field-select"
                value={reportForm.reason}
                onChange={(e) => setReportForm((p) => ({ ...p, reason: e.target.value }))}
              >
                <option value="Inappropriate Content">Inappropriate Content</option>
                <option value="Spam">Spam / Advertising</option>
                <option value="Misleading Information">Misleading Information</option>
                <option value="Other">Other</option>
              </select>
            </div>
            <div className="field-group">
              <label htmlFor="report-details" className="field-label">
                Details
              </label>
              <textarea
                id="report-details"
                rows={3}
                className="field-textarea"
                placeholder="Describe the concern..."
                value={reportForm.details}
                onChange={(e) => setReportForm((p) => ({ ...p, details: e.target.value }))}
              />
            </div>
            <Button type="submit" variant="danger" block loading={reporting}>
              Submit Report
            </Button>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
