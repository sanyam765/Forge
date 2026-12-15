import { useEffect, useState } from 'react';
import { KeyRound, Plus, Save, Trophy, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../app/providers/AuthProvider';
import { authApi } from '../../shared/api/client';
import { useMeQuery } from '../../shared/api/queries';
import { Badge, Button, FormInput, Skeleton, useToast } from '../../shared/ui';
import { ensureRealtimeSocket } from '../../utils/realtime';
import PasswordStrengthLive from '../auth/PasswordStrengthLive';
import styles from './profile.module.css';

const COMMON_SKILLS = [
  'React',
  'Node.js',
  'Python',
  'MongoDB',
  'TypeScript',
  'Next.js',
  'Express',
  'FastAPI',
  'Docker',
  'PostgreSQL',
  'Figma',
];

export default function ProfilePage() {
  const { setUser } = useAuth();
  const { pushToast } = useToast();
  const { data: meRes, isLoading } = useMeQuery();

  const [profile, setProfile] = useState({
    name: '',
    email: '',
    college: '',
    bio: '',
    skills: [],
    role: 'student',
    reputation: 0,
    isLeadOrAdmin: false,
  });
  const [skillInput, setSkillInput] = useState('');
  const [saving, setSaving] = useState(false);

  const [passwordForm, setPasswordForm] = useState({
    currentPassword: '',
    newPassword: '',
    confirmNewPassword: '',
  });
  const [savingPassword, setSavingPassword] = useState(false);
  const [passwordError, setPasswordError] = useState('');

  useEffect(() => {
    if (meRes?.success && meRes.user) {
      setProfile({
        name: meRes.user.name || '',
        email: meRes.user.email || '',
        college: meRes.user.college || '',
        bio: meRes.user.bio || '',
        skills: Array.isArray(meRes.user.skills) ? meRes.user.skills : [],
        role: meRes.user.role || 'student',
        reputation: meRes.user.reputation || 0,
        isLeadOrAdmin: Boolean(meRes.isLeadOrAdmin ?? meRes.user.isLeadOrAdmin),
      });
    }
  }, [meRes]);

  const addSkill = (sk) => {
    const clean = sk.trim();
    if (clean && !profile.skills.includes(clean)) {
      setProfile((p) => ({ ...p, skills: [...p.skills, clean] }));
      setSkillInput('');
    }
  };

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    try {
      setSaving(true);
      const res = await authApi.updateProfile({
        name: profile.name.trim(),
        college: profile.college.trim(),
        bio: profile.bio.trim(),
        skills: profile.skills,
      });
      if (res.success && res.user) {
        localStorage.setItem('forgeUser', JSON.stringify(res.user));
        setUser(res.user);
        window.dispatchEvent(new Event('forge-auth-changed'));
        pushToast('Profile saved.', 'success');
      }
    } catch (err) {
      pushToast(err.message || 'Failed to update profile.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handlePasswordSubmit = async (e) => {
    e.preventDefault();
    setPasswordError('');
    const { currentPassword, newPassword, confirmNewPassword } = passwordForm;
    if (!currentPassword) return setPasswordError('Enter your current password.');
    if (newPassword.length < 8 || newPassword.length > 72 || /\s/.test(newPassword)) {
      return setPasswordError('New password must be 8–72 characters with no spaces.');
    }
    if (!/[a-z]/.test(newPassword) || !/[A-Z]/.test(newPassword) || !/[0-9]/.test(newPassword)) {
      return setPasswordError('Include uppercase, lowercase, and a number.');
    }
    if (newPassword !== confirmNewPassword) {
      return setPasswordError('New passwords do not match.');
    }

    try {
      setSavingPassword(true);
      const res = await authApi.changePassword({ currentPassword, newPassword });
      if (res.success) {
        if (res.token) {
          localStorage.setItem('forgeToken', res.token);
          ensureRealtimeSocket(true);
        }
        setPasswordForm({ currentPassword: '', newPassword: '', confirmNewPassword: '' });
        pushToast('Password updated across active sessions.', 'success');
      }
    } catch (err) {
      setPasswordError(err.message || 'Could not update password.');
    } finally {
      setSavingPassword(false);
    }
  };

  if (isLoading) {
    return (
      <div className={styles.pageWrap}>
        <Skeleton height={280} />
      </div>
    );
  }

  return (
    <div className={styles.pageWrap}>
      <header className={styles.intro}>
        <span className="eyebrow">
          <i className="eyebrow-dot" /> IDENTITY &amp; TECHNICAL STACK
        </span>
        <h1>My Profile</h1>
        <p>Your skills and background help project leads evaluate fit when you apply to teams.</p>
      </header>

      <section className={styles.card}>
        <form onSubmit={handleSaveProfile} className={styles.formStack}>
          <div className={styles.row2}>
            <FormInput
              label="Full Name"
              id="profile-name"
              value={profile.name}
              onChange={(e) => setProfile((p) => ({ ...p, name: e.target.value }))}
              required
            />
            <FormInput
              label="Email"
              id="profile-email"
              value={profile.email}
              disabled
              hint="Account identifier"
            />
          </div>

          <FormInput
            label="College / University"
            id="profile-college"
            placeholder="e.g. Georgia Tech"
            value={profile.college}
            onChange={(e) => setProfile((p) => ({ ...p, college: e.target.value }))}
          />

          <div className="field-group">
            <label htmlFor="profile-bio" className="field-label">
              Bio
            </label>
            <textarea
              id="profile-bio"
              rows={3}
              className="field-textarea"
              placeholder="What do you love building?"
              value={profile.bio}
              onChange={(e) => setProfile((p) => ({ ...p, bio: e.target.value }))}
            />
          </div>

          <div className="field-group">
            <label htmlFor="profile-skill-input" className="field-label">
              Technical Skills
            </label>
            <div className={styles.tagInputRow}>
              <input
                id="profile-skill-input"
                className="field-input"
                placeholder="Add skill and press Enter..."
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
            <div className={styles.pillRow} style={{ marginTop: '0.5rem' }}>
              {profile.skills.map((s) => (
                <Badge key={s} variant="skill">
                  {s}{' '}
                  <button
                    type="button"
                    aria-label={`Remove ${s}`}
                    onClick={() =>
                      setProfile((p) => ({ ...p, skills: p.skills.filter((x) => x !== s) }))
                    }
                  >
                    <X size={11} />
                  </button>
                </Badge>
              ))}
              {COMMON_SKILLS.filter((s) => !profile.skills.includes(s))
                .slice(0, 7)
                .map((s) => (
                  <button
                    key={s}
                    type="button"
                    className={styles.suggestionBtn}
                    onClick={() => addSkill(s)}
                  >
                    + {s}
                  </button>
                ))}
            </div>
          </div>

          <div>
            <Button type="submit" loading={saving}>
              <Save size={15} /> Save Changes
            </Button>
          </div>
        </form>
      </section>

      <section className={styles.card}>
        <h2 className={styles.cardTitle}>
          <KeyRound size={18} /> Change Password
        </h2>
        {passwordError && <div className="banner-notice is-error">{passwordError}</div>}

        <form onSubmit={handlePasswordSubmit} className={styles.formStack} noValidate>
          <FormInput
            label="Current Password"
            id="current-password"
            type="password"
            value={passwordForm.currentPassword}
            onChange={(e) => setPasswordForm((p) => ({ ...p, currentPassword: e.target.value }))}
            required
          />
          <div className={styles.row2}>
            <FormInput
              label="New Password"
              id="new-password"
              type="password"
              value={passwordForm.newPassword}
              onChange={(e) => setPasswordForm((p) => ({ ...p, newPassword: e.target.value }))}
              required
            />
            <FormInput
              label="Confirm New Password"
              id="confirm-new-password"
              type="password"
              value={passwordForm.confirmNewPassword}
              onChange={(e) =>
                setPasswordForm((p) => ({ ...p, confirmNewPassword: e.target.value }))
              }
              required
            />
          </div>
          <PasswordStrengthLive
            password={passwordForm.newPassword}
            confirmPassword={passwordForm.confirmNewPassword}
            currentPassword={passwordForm.currentPassword}
            email={profile.email}
            showDifferentCheck
          />
          <div>
            <Button type="submit" variant="secondary" loading={savingPassword}>
              <KeyRound size={14} /> Update Password
            </Button>
          </div>
        </form>
      </section>

      <section className={styles.card}>
        <h2 className={styles.cardTitle}>
          <Trophy size={18} /> Account &amp; Reputation
        </h2>
        <div className={styles.pillRow}>
          <Badge variant={profile.role === 'admin' ? 'danger' : 'default'}>
            {profile.role === 'admin'
              ? 'PLATFORM ADMIN'
              : profile.isLeadOrAdmin
              ? 'PROJECT LEAD & MEMBER'
              : 'FORGE MEMBER'}
          </Badge>
          <Badge variant="accent">
            <Trophy size={12} /> Reputation: {profile.reputation} pts
          </Badge>
        </div>

        {profile.role === 'admin' && (
          <div>
            <Button as={Link} to="/app/admin" size="sm">
              Open Admin Console
            </Button>
          </div>
        )}
      </section>
    </div>
  );
}
