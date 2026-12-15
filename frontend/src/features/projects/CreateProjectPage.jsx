import { useState } from 'react';
import { ArrowLeft, ArrowRight, Plus, ShieldCheck, Sparkles, X } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../../app/providers/AuthProvider';
import { projectsApi } from '../../shared/api/client';
import { useHiringTemplatesQuery } from '../../shared/api/queries';
import { queryKeys } from '../../shared/api/queryKeys';
import { Badge, Button, FormInput, useToast } from '../../shared/ui';
import { hasOrganizationMembership } from '../../utils/auth';
import styles from './projects.module.css';

const CATEGORIES = [
  'Web Development',
  'Mobile Apps',
  'Developer Tools',
  'AI & Machine Learning',
  'Cybersecurity & Networks',
  'Health & Fitness',
  'Education',
  'Cloud & DevOps',
  'Other',
];

const COMMON_SKILLS = ['React', 'Node.js', 'Python', 'MongoDB', 'TypeScript', 'Next.js', 'Docker', 'Figma'];
const COMMON_ROLES = ['Frontend Developer', 'Backend Engineer', 'Fullstack Developer', 'UI/UX Designer', 'ML Specialist', 'DevOps Engineer'];

export default function CreateProjectPage() {
  const navigate = useNavigate();
  const { user, setUser } = useAuth();
  const { pushToast } = useToast();
  const queryClient = useQueryClient();
  const hasOrg = hasOrganizationMembership(user);
  const { data: templatesRes } = useHiringTemplatesQuery(Boolean(user?._id));
  const blueprints = templatesRes?.templates || [];

  const [formData, setFormData] = useState({
    title: '',
    description: '',
    category: 'Web Development',
    projectType: 'college',
    maxTeamSize: hasOrg ? 10 : 4,
    department: 'Engineering',
    organizationId: user?.organizations?.[0]?._id || user?.organization || '',
    deadline: '',
  });
  const [hiringGate, setHiringGate] = useState({
    presetKey: 'custom',
    minProofScore: 0,
    minApprovedTasks: 0,
    minExperienceLevel: 'Any',
    requirePortfolio: false,
    strictMode: false,
    allowedProofLevels: ['PEER_REVIEWED', 'MACHINE_CHECKED', 'INDEPENDENTLY_VERIFIED'],
    screeningQuestions: [],
    evaluationRubric: [],
  });
  const [trialTerms, setTrialTerms] = useState({
    scope: '7-day sprint deliverable with reviewed code diff',
    durationDays: 7,
    compensationType: 'UNPAID',
    compensationAmount: '',
  });
  const [questionInput, setQuestionInput] = useState('');
  const [requiredSkills, setRequiredSkills] = useState([]);
  const [skillInput, setSkillInput] = useState('');
  const [requiredRoles, setRequiredRoles] = useState([]);
  const [roleInput, setRoleInput] = useState('');
  const [errors, setErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [serverError, setServerError] = useState('');

  const addSkill = (s) => {
    const clean = s.trim();
    if (clean && !requiredSkills.includes(clean)) {
      setRequiredSkills((prev) => [...prev, clean]);
      setSkillInput('');
    }
  };

  const addRole = (r) => {
    const clean = r.trim();
    if (clean && !requiredRoles.includes(clean)) {
      setRequiredRoles((prev) => [...prev, clean]);
      setRoleInput('');
    }
  };

  const applyBlueprint = (bp) => {
    setHiringGate({
      presetKey: bp.key,
      minProofScore: bp.minProofScore,
      minApprovedTasks: bp.minApprovedTasks,
      minExperienceLevel: bp.minExperienceLevel,
      requirePortfolio: bp.requirePortfolio,
      strictMode: hiringGate.strictMode,
      screeningQuestions: [...(bp.screeningQuestions || [])],
      evaluationRubric: [...(bp.evaluationRubric || [])],
    });
    setRequiredSkills((prev) => {
      const merged = new Set([...prev, ...(bp.recommendedSkills || [])]);
      return Array.from(merged);
    });
    pushToast(`Applied "${bp.label}" hiring blueprint & questions.`, 'info');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const errs = {};
    if (formData.title.trim().length < 5) errs.title = 'Title must be at least 5 characters.';
    if (formData.description.trim().length < 20) errs.description = 'Describe your idea in at least 20 characters.';
    const size = Number(formData.maxTeamSize);
    if (!Number.isInteger(size) || size < 2 || size > 400) {
      errs.maxTeamSize = 'Team capacity must be a whole number between 2 and 400.';
    }
    if (requiredSkills.length === 0) errs.skills = 'Add at least one required skill.';
    setErrors(errs);
    if (Object.keys(errs).length) return;

    try {
      setSubmitting(true);
      setServerError('');
      const res = await projectsApi.create({
        title: formData.title.trim(),
        description: formData.description.trim(),
        category: formData.category,
        projectType: formData.projectType,
        maxTeamSize: size,
        department: formData.organizationId ? formData.department : 'General',
        ...(formData.organizationId ? { organizationId: formData.organizationId } : {}),
        deadline: formData.deadline ? new Date(formData.deadline).toISOString() : undefined,
        requiredSkills,
        requiredRoles,
        hiringGate,
        trialTerms,
      });
      if (res.success && res.project?._id) {
        if (user && !user.isLeadOrAdmin) {
          const nextUser = { ...user, isLeadOrAdmin: true };
          localStorage.setItem('forgeUser', JSON.stringify(nextUser));
          setUser(nextUser);
          window.dispatchEvent(new Event('forge-auth-changed'));
        }
        pushToast('Project launched on Forge!', 'success');
        queryClient.invalidateQueries({ queryKey: queryKeys.myProjects });
        queryClient.invalidateQueries({ queryKey: ['projects'] });
        navigate(`/projects/${res.project._id}/control`);
      }
    } catch (err) {
      setServerError(err.message || 'Could not create project.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className={styles.pageWrap}>
      <div>
        <Button as={Link} to="/app/today" variant="ghost" size="sm">
          <ArrowLeft size={14} /> Back to Today
        </Button>
      </div>

      <header className={styles.pageIntro}>
        <div>
          <span className="eyebrow">
            <i className="eyebrow-dot" /> PROJECT &amp; TEAM LAUNCH BRIEF
          </span>
          <h1>Launch a Team Project</h1>
          <p>
            Publish your scope, team size, optional proof qualification gates, and screening prompts.
          </p>
        </div>
      </header>

      <div className={styles.formCard}>
        {serverError && <div className="banner-notice is-error">{serverError}</div>}

        <form onSubmit={handleSubmit} className={styles.modalForm} noValidate>
          <FormInput
            label="Project Title"
            id="create-title"
            placeholder="e.g. CampusRoute — Accessible Indoor Navigation"
            value={formData.title}
            onChange={(e) => setFormData((p) => ({ ...p, title: e.target.value }))}
            error={errors.title}
            required
          />

          <div className="field-group">
            <label htmlFor="create-desc" className="field-label">
              Project Description
            </label>
            <textarea
              id="create-desc"
              rows={4}
              className="field-textarea"
              placeholder="Describe the problem, architecture, and what collaborators will build..."
              value={formData.description}
              onChange={(e) => setFormData((p) => ({ ...p, description: e.target.value }))}
            />
            {errors.description && <span className="field-error">{errors.description}</span>}
          </div>

          <div className={styles.formRow2}>
            <div className="field-group">
              <label htmlFor="create-cat" className="field-label">
                Category
              </label>
              <select
                id="create-cat"
                className="field-select"
                value={formData.category}
                onChange={(e) => setFormData((p) => ({ ...p, category: e.target.value }))}
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div className="field-group">
              <label htmlFor="create-type" className="field-label">
                Track
              </label>
              <select
                id="create-type"
                className="field-select"
                value={formData.projectType}
                onChange={(e) => setFormData((p) => ({ ...p, projectType: e.target.value }))}
              >
                <option value="college">College Project</option>
                <option value="hackathon">Hackathon Build</option>
                <option value="personal">Open Source / Startup</option>
              </select>
            </div>
          </div>

          <div className={styles.formRow2}>
            <div className="field-group">
              <label htmlFor="create-cap" className="field-label">
                Team Capacity (2–400)
              </label>
              <input
                id="create-cap"
                type="number"
                min={2}
                max={400}
                className="field-input"
                value={formData.maxTeamSize}
                onChange={(e) => setFormData((p) => ({ ...p, maxTeamSize: e.target.value }))}
              />
              {errors.maxTeamSize && <span className="field-error">{errors.maxTeamSize}</span>}
            </div>

            <FormInput
              label="Target Deadline (Optional)"
              id="create-deadline"
              type="date"
              value={formData.deadline}
              onChange={(e) => setFormData((p) => ({ ...p, deadline: e.target.value }))}
            />
          </div>

          {Array.isArray(user?.organizations) && user.organizations.length > 0 && (
            <div className="field-group">
              <label htmlFor="create-org" className="field-label">
                Organization Scope (Optional)
              </label>
              <select
                id="create-org"
                className="field-select"
                value={formData.organizationId}
                onChange={(e) => setFormData((p) => ({ ...p, organizationId: e.target.value }))}
              >
                <option value="">Standalone Project (Personal Lead)</option>
                {user.organizations.map((org) => (
                  <option key={org._id} value={org._id}>
                    {org.name} ({org.role})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="field-group">
            <label htmlFor="create-skill" className="field-label">
              Required Skills
            </label>
            <div className={styles.tagInputBox}>
              <input
                id="create-skill"
                className="field-input"
                placeholder="Type a skill and press Enter..."
                value={skillInput}
                onChange={(e) => setSkillInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ',') {
                    e.preventDefault();
                    addSkill(skillInput);
                  }
                }}
              />
              <Button type="button" size="sm" variant="secondary" onClick={() => addSkill(skillInput)}>
                <Plus size={14} /> Add
              </Button>
            </div>
            {errors.skills && <span className="field-error">{errors.skills}</span>}
            <div className={styles.pillRow} style={{ marginTop: '0.4rem' }}>
              {requiredSkills.map((sk) => (
                <Badge key={sk} variant="skill">
                  {sk}{' '}
                  <button
                    type="button"
                    aria-label={`Remove ${sk}`}
                    onClick={() => setRequiredSkills((p) => p.filter((x) => x !== sk))}
                  >
                    <X size={11} />
                  </button>
                </Badge>
              ))}
              {COMMON_SKILLS.filter((s) => !requiredSkills.includes(s)).map((s) => (
                <button
                  key={s}
                  type="button"
                  className={styles.suggestionChip}
                  onClick={() => addSkill(s)}
                >
                  + {s}
                </button>
              ))}
            </div>
          </div>

          <div className="field-group">
            <label htmlFor="create-role" className="field-label">
              Open Roles (Optional)
            </label>
            <div className={styles.tagInputBox}>
              <input
                id="create-role"
                className="field-input"
                placeholder="e.g. Backend Engineer..."
                value={roleInput}
                onChange={(e) => setRoleInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ',') {
                    e.preventDefault();
                    addRole(roleInput);
                  }
                }}
              />
              <Button type="button" size="sm" variant="secondary" onClick={() => addRole(roleInput)}>
                <Plus size={14} /> Add
              </Button>
            </div>
            <div className={styles.pillRow} style={{ marginTop: '0.4rem' }}>
              {requiredRoles.map((r) => (
                <Badge key={r} variant="brass">
                  {r}{' '}
                  <button
                    type="button"
                    aria-label={`Remove ${r}`}
                    onClick={() => setRequiredRoles((p) => p.filter((x) => x !== r))}
                  >
                    <X size={11} />
                  </button>
                </Badge>
              ))}
              {COMMON_ROLES.filter((r) => !requiredRoles.includes(r)).map((r) => (
                <button
                  key={r}
                  type="button"
                  className={styles.suggestionChip}
                  onClick={() => addRole(r)}
                >
                  + {r}
                </button>
              ))}
            </div>
          </div>

          <div
            className="field-group"
            style={{
              borderTop: '1px solid var(--border-subtle)',
              paddingTop: '1rem',
              marginTop: '0.25rem',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
              <span className="field-label" style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
                <ShieldCheck size={15} /> Optional Qualification Gate &amp; Screening Prompts
              </span>
              <Badge variant="accent">Role Blueprints</Badge>
            </div>
            <p className="field-hint">
              Not sure what to ask Citizens? Pick a role blueprint to auto-fill proven screening
              questions and minimum Forge Proof thresholds.
            </p>

            {blueprints.length > 0 && (
              <div className={styles.pillRow} style={{ marginTop: '0.35rem' }}>
                {blueprints.map((bp) => (
                  <button
                    key={bp.key}
                    type="button"
                    className={styles.suggestionChip}
                    style={
                      hiringGate.presetKey === bp.key
                        ? {
                            background: 'var(--accent-primary-subtle)',
                            borderColor: 'var(--border-accent)',
                            color: 'var(--accent-primary)',
                          }
                        : undefined
                    }
                    onClick={() => applyBlueprint(bp)}
                  >
                    <Sparkles size={11} style={{ display: 'inline', marginRight: 4 }} />
                    {bp.label} ({bp.minProofScore}+ pts)
                  </button>
                ))}
              </div>
            )}

            <div className={styles.formRow2} style={{ marginTop: '0.5rem' }}>
              <FormInput
                label="Min Proof Score (pts)"
                id="gate-proof"
                type="number"
                min={0}
                value={hiringGate.minProofScore}
                onChange={(e) =>
                  setHiringGate((g) => ({ ...g, minProofScore: Number(e.target.value) || 0 }))
                }
              />
              <FormInput
                label="Min Verified Tasks Done"
                id="gate-tasks"
                type="number"
                min={0}
                value={hiringGate.minApprovedTasks}
                onChange={(e) =>
                  setHiringGate((g) => ({ ...g, minApprovedTasks: Number(e.target.value) || 0 }))
                }
              />
            </div>

            <div className={styles.formRow2}>
              <div className="field-group">
                <label htmlFor="gate-exp" className="field-label">
                  Min Experience Level
                </label>
                <select
                  id="gate-exp"
                  className="field-select"
                  value={hiringGate.minExperienceLevel}
                  onChange={(e) =>
                    setHiringGate((g) => ({ ...g, minExperienceLevel: e.target.value }))
                  }
                >
                  <option value="Any">Any Level</option>
                  <option value="Beginner">Beginner+</option>
                  <option value="Intermediate">Intermediate+</option>
                  <option value="Advanced">Advanced Only</option>
                </select>
              </div>
              <div className="field-group" style={{ justifyContent: 'center', gap: '0.5rem' }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', fontSize: '0.85rem' }}>
                  <input
                    type="checkbox"
                    checked={hiringGate.requirePortfolio}
                    onChange={(e) =>
                      setHiringGate((g) => ({ ...g, requirePortfolio: e.target.checked }))
                    }
                  />
                  Require GitHub / Portfolio link
                </label>
                <label style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', fontSize: '0.85rem' }}>
                  <input
                    type="checkbox"
                    checked={hiringGate.strictMode}
                    onChange={(e) =>
                      setHiringGate((g) => ({ ...g, strictMode: e.target.checked }))
                    }
                  />
                  Strict Gate (block unqualified applicants automatically)
                </label>
              </div>
            </div>

            <div className="field-group" style={{ marginTop: '0.35rem' }}>
              <label htmlFor="gate-q" className="field-label">
                Screening Questions for Applicants (max 4)
              </label>
              <div className={styles.tagInputBox}>
                <input
                  id="gate-q"
                  className="field-input"
                  placeholder="Add a technical question to ask Citizens..."
                  value={questionInput}
                  onChange={(e) => setQuestionInput(e.target.value)}
                />
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    const clean = questionInput.trim();
                    if (clean && hiringGate.screeningQuestions.length < 4) {
                      setHiringGate((g) => ({
                        ...g,
                        screeningQuestions: [...g.screeningQuestions, clean],
                      }));
                      setQuestionInput('');
                    }
                  }}
                >
                  <Plus size={14} /> Add Question
                </Button>
              </div>
              {hiringGate.screeningQuestions.length > 0 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', marginTop: '0.4rem' }}>
                  {hiringGate.screeningQuestions.map((q, idx) => (
                    <div
                      key={idx}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: '0.5rem',
                        padding: '0.4rem 0.65rem',
                        borderRadius: 'var(--radius-sm)',
                        background: 'var(--bg-subtle)',
                        border: '1px solid var(--border-subtle)',
                        fontSize: '0.82rem',
                      }}
                    >
                      <span>
                        <strong>Q{idx + 1}:</strong> {q}
                      </span>
                      <button
                        type="button"
                        aria-label="Remove question"
                        onClick={() =>
                          setHiringGate((g) => ({
                            ...g,
                            screeningQuestions: g.screeningQuestions.filter((_, i) => i !== idx),
                          }))
                        }
                      >
                        <X size={13} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div
            className="field-group"
            style={{
              borderTop: '1px solid var(--border-subtle)',
              paddingTop: '1rem',
              marginTop: '0.25rem',
            }}
          >
            <span className="field-label">Trial Terms Before Acceptance</span>
            <p className="field-hint">
              Applicants see scope, duration, and paid/unpaid terms before accepting a trial offer.
            </p>
            <FormInput
              label="Trial Scope"
              id="trial-scope"
              value={trialTerms.scope}
              onChange={(e) => setTrialTerms((t) => ({ ...t, scope: e.target.value }))}
            />
            <div className={styles.formRow2}>
              <FormInput
                label="Duration (days)"
                id="trial-days"
                type="number"
                min={1}
                max={60}
                value={trialTerms.durationDays}
                onChange={(e) =>
                  setTrialTerms((t) => ({ ...t, durationDays: Number(e.target.value) || 7 }))
                }
              />
              <div className="field-group">
                <label htmlFor="trial-comp" className="field-label">
                  Compensation
                </label>
                <select
                  id="trial-comp"
                  className="field-select"
                  value={trialTerms.compensationType}
                  onChange={(e) =>
                    setTrialTerms((t) => ({ ...t, compensationType: e.target.value }))
                  }
                >
                  <option value="UNPAID">UNPAID</option>
                  <option value="PAID">PAID</option>
                </select>
              </div>
            </div>
            {trialTerms.compensationType === 'PAID' && (
              <FormInput
                label="Stipend / Amount"
                id="trial-amt"
                placeholder="e.g. $500 fixed sprint stipend"
                value={trialTerms.compensationAmount}
                onChange={(e) =>
                  setTrialTerms((t) => ({ ...t, compensationAmount: e.target.value }))
                }
              />
            )}
          </div>

          <Button type="submit" size="lg" loading={submitting}>
            Launch Project <ArrowRight size={16} />
          </Button>
        </form>
      </div>
    </div>
  );
}
