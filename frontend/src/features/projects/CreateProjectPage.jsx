import { useState } from 'react';
import { ArrowLeft, ArrowRight, Plus, X } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../../app/providers/AuthProvider';
import { projectsApi } from '../../shared/api/client';
import { queryKeys } from '../../shared/api/queryKeys';
import { Badge, Button, FormInput, useToast } from '../../shared/ui';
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

  const [formData, setFormData] = useState({
    title: '',
    description: '',
    category: 'Web Development',
    projectType: 'college',
    maxTeamSize: 4,
    deadline: '',
  });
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
        deadline: formData.deadline ? new Date(formData.deadline).toISOString() : undefined,
        requiredSkills,
        requiredRoles,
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
            Publish your scope, team size, required stack, and open roles for instant team collaboration.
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

          <Button type="submit" size="lg" loading={submitting}>
            Launch Project <ArrowRight size={16} />
          </Button>
        </form>
      </div>
    </div>
  );
}
