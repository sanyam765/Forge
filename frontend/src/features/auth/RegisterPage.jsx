import { useState } from 'react';
import { motion } from 'motion/react';
import { ArrowRight, CheckCircle2, MailCheck } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../app/providers/AuthProvider';
import { authApi } from '../../shared/api/client';
import { Button, FormInput } from '../../shared/ui';
import PasswordStrengthLive from './PasswordStrengthLive';
import styles from './auth.module.css';

function validate(values) {
  const errors = {};
  const name = values.name.trim();
  const email = values.email.trim();
  const college = values.college.trim();
  if (!name) errors.name = 'Enter your name.';
  else if (name.length < 2 || name.length > 80) errors.name = 'Use between 2 and 80 characters.';
  if (!email) errors.email = 'Enter your email address.';
  else if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    errors.email = 'Enter a valid email address.';
  }
  if (!college) errors.college = 'Enter your college, team, or company.';
  else if (college.length < 2 || college.length > 120) {
    errors.college = 'Use between 2 and 120 characters.';
  }
  const localPart = email.split('@')[0]?.toLowerCase() || '';
  if (!values.password) errors.password = 'Create a password.';
  else if (values.password.length < 8 || values.password.length > 72) {
    errors.password = 'Use between 8 and 72 characters.';
  } else if (/\s/.test(values.password)) errors.password = 'Do not use spaces.';
  else if (!/[a-z]/.test(values.password)) errors.password = 'Add a lowercase letter.';
  else if (!/[A-Z]/.test(values.password)) errors.password = 'Add an uppercase letter.';
  else if (!/[0-9]/.test(values.password)) errors.password = 'Add a number.';
  else if (localPart.length >= 4 && values.password.toLowerCase().includes(localPart)) {
    errors.password = 'Must not contain your email username.';
  }
  if (!values.confirmPassword) errors.confirmPassword = 'Confirm your password.';
  else if (values.password !== values.confirmPassword) errors.confirmPassword = 'Passwords do not match.';
  return errors;
}

export default function RegisterPage() {
  const [values, setValues] = useState({
    name: '',
    email: '',
    college: '',
    password: '',
    confirmPassword: '',
  });
  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [registeredUser, setRegisteredUser] = useState(null);
  const [verifyToken, setVerifyToken] = useState('');
  const [verifyBusy, setVerifyBusy] = useState(false);
  const [verifyMessage, setVerifyMessage] = useState('');
  const { signInSession } = useAuth();
  const navigate = useNavigate();

  const update = (e) => {
    const { name, value } = e.target;
    setValues((prev) => ({ ...prev, [name]: value }));
    setErrors((prev) => ({ ...prev, [name]: '' }));
    setServerError('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const nextErrors = validate(values);
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length) return;

    setSubmitting(true);
    setServerError('');
    try {
      const result = await authApi.register({
        name: values.name.trim(),
        email: values.email.trim(),
        college: values.college.trim(),
        password: values.password,
      });
      if (result?.success !== true || !result.user?._id) {
        throw new Error('Unexpected response from server.');
      }
      if (result.token) signInSession(result.token, result.user);
      setRegisteredUser(result.user);
      setValues((prev) => ({ ...prev, password: '', confirmPassword: '' }));
    } catch (err) {
      setServerError(err.message || 'Could not create your account.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className={styles.authSection}>
      <div className={styles.authSplit}>
        <motion.div
          className={styles.storyCard}
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4 }}
        >
          <span className="eyebrow">
            <i className="eyebrow-dot" /> ONE FORGE IDENTITY
          </span>
          <h1 className={styles.storyHeading}>
            One account for every <em>team &amp; proof record.</em>
          </h1>
          <div className={styles.storySteps}>
            <div className={styles.storyStep}>
              <i>01</i>
              <span>Contribute to teams &amp; earn evidence-backed Proof History</span>
            </div>
            <div className={styles.storyStep}>
              <i>02</i>
              <span>Create projects anytime &amp; review submissions with Monaco + Kanban</span>
            </div>
            <div className={styles.storyStep}>
              <i>03</i>
              <span>Launch an Organization workspace when hiring with proof gates</span>
            </div>
          </div>
        </motion.div>

        <motion.div
          className={styles.formCard}
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.42, delay: 0.05 }}
        >
          {registeredUser ? (
            <div className={styles.formStack}>
              <MailCheck size={36} style={{ color: 'var(--accent-primary)' }} />
              <span className="eyebrow">VERIFY YOUR EMAIL</span>
              <h2>Check your email, {registeredUser.name.split(' ')[0]}.</h2>
              <p className="field-hint">
                We sent a verification link &amp; token to <strong>{registeredUser.email}</strong>.
                Click the link in your inbox or paste the token below to activate your account.
              </p>
              {serverError && (
                <div className="banner-notice is-error" role="alert">
                  {serverError}
                </div>
              )}
              {verifyMessage && (
                <div className="banner-notice is-success" role="status">
                  {verifyMessage}
                </div>
              )}
              <FormInput
                label="Verification token"
                id="verify-token"
                name="verifyToken"
                placeholder="Paste verification token"
                value={verifyToken}
                onChange={(e) => {
                  setVerifyToken(e.target.value);
                  setServerError('');
                }}
                required
              />
              <div className={styles.actionRow}>
                <Button
                  size="lg"
                  loading={verifyBusy}
                  onClick={async () => {
                    if (!verifyToken.trim()) {
                      setServerError('Paste your verification token first.');
                      return;
                    }
                    setVerifyBusy(true);
                    setServerError('');
                    try {
                      const verified = await authApi.verifyEmail(verifyToken.trim());
                      if (verified?.token && verified?.user) {
                        signInSession(verified.token, verified.user);
                        navigate('/app/today', { replace: true });
                      } else {
                        setVerifyMessage('Email verified. Sign in from the Login page.');
                      }
                    } catch (err) {
                      setServerError(err.message || 'Verification failed.');
                    } finally {
                      setVerifyBusy(false);
                    }
                  }}
                >
                  <CheckCircle2 size={16} /> Verify &amp; Enter Workspace
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  onClick={async () => {
                    setServerError('');
                    try {
                      await authApi.resendVerification(registeredUser.email);
                      setVerifyMessage('Verification email re-dispatched.');
                    } catch (err) {
                      setServerError(err.message || 'Could not resend verification email.');
                    }
                  }}
                >
                  Resend email
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  onClick={async () => {
                    setServerError('');
                    try {
                      const box = await authApi.getDevOutbox(registeredUser.email);
                      const latest = (box?.messages || []).find((m) => m.kind === 'verify-email');
                      if (latest?.token) {
                        setVerifyToken(latest.token);
                        setVerifyMessage(
                          latest.previewUrl
                            ? `Loaded dev token (${latest.transportMode}).`
                            : 'Loaded token from local dev outbox.'
                        );
                      } else {
                        setServerError('No local outbox message found for this email yet.');
                      }
                    } catch (err) {
                      setServerError(err.message || 'Dev outbox is disabled in this environment.');
                    }
                  }}
                >
                  Open Dev Mailbox
                </Button>
              </div>
              <p className={styles.authFoot}>
                Already verified? <Link to="/login">Go to Sign in</Link>
              </p>
            </div>
          ) : (
            <>
              <div>
                <span className="eyebrow">CREATE ACCOUNT</span>
                <h2 style={{ marginTop: '0.45rem', fontSize: '1.65rem' }}>Join Forge</h2>
              </div>

              {serverError && (
                <div className="banner-notice is-error" role="alert">
                  {serverError}
                </div>
              )}

              <form onSubmit={handleSubmit} className={styles.formStack} noValidate>
                <FormInput
                  label="Full name"
                  id="reg-name"
                  name="name"
                  autoComplete="name"
                  placeholder="Alex Morgan"
                  value={values.name}
                  onChange={update}
                  error={errors.name}
                  required
                />
                <FormInput
                  label="Email address"
                  id="reg-email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  placeholder="you@example.com"
                  value={values.email}
                  onChange={update}
                  error={errors.email}
                  required
                />
                <FormInput
                  label="College / Organization"
                  id="reg-college"
                  name="college"
                  placeholder="Your school, lab, or company"
                  value={values.college}
                  onChange={update}
                  error={errors.college}
                  required
                />
                <FormInput
                  label="Password"
                  id="reg-password"
                  name="password"
                  type="password"
                  autoComplete="new-password"
                  placeholder="Create a strong password"
                  value={values.password}
                  onChange={update}
                  error={errors.password}
                  required
                />
                <PasswordStrengthLive
                  password={values.password}
                  confirmPassword={values.confirmPassword}
                  email={values.email.trim()}
                />
                <FormInput
                  label="Confirm password"
                  id="reg-confirm"
                  name="confirmPassword"
                  type="password"
                  autoComplete="new-password"
                  placeholder="Enter password again"
                  value={values.confirmPassword}
                  onChange={update}
                  error={errors.confirmPassword}
                  required
                />

                <Button type="submit" size="lg" block loading={submitting}>
                  {submitting ? 'Creating account...' : 'Create account'} <ArrowRight size={16} />
                </Button>
              </form>

              <p className={styles.authFoot}>
                Already on Forge? <Link to="/login">Sign in</Link>
              </p>
            </>
          )}
        </motion.div>
      </div>
    </section>
  );
}
