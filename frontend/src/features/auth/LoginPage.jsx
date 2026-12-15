import { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import {
  ArrowRight,
  KeyRound,
  MailCheck,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../app/providers/AuthProvider';
import { authApi } from '../../shared/api/client';
import { Button, FormInput } from '../../shared/ui';
import styles from './auth.module.css';

export default function LoginPage() {
  const [searchParams] = useSearchParams();
  const initialMode = searchParams.get('mode');
  const initialToken = searchParams.get('token') || '';

  const [mode, setMode] = useState(
    initialMode === 'verify' || initialMode === 'reset' ? initialMode : 'login'
  );
  const [values, setValues] = useState({ email: '', password: '' });
  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState('');
  const [statusMessage, setStatusMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [verifyToken, setVerifyToken] = useState(initialMode === 'verify' ? initialToken : '');
  const [resetEmail, setResetEmail] = useState('');
  const [resetToken, setResetToken] = useState(initialMode === 'reset' ? initialToken : '');
  const [resetPassword, setResetPassword] = useState('');
  const [mfaState, setMfaState] = useState(null);
  const [mfaSecretInfo, setMfaSecretInfo] = useState(null);
  const [mfaCode, setMfaCode] = useState('');

  const { signInSession } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const redirectTarget = location.state?.from?.pathname
    ? `${location.state.from.pathname}${location.state.from.search || ''}`
    : null;

  // Support direct verification link clicks from email clients
  useEffect(() => {
    if (initialMode === 'verify' && initialToken) {
      authApi
        .verifyEmail(initialToken)
        .then((res) => {
          if (res?.mfaRequired && res?.mfaChallengeToken) {
            setMfaState({
              challengeToken: res.mfaChallengeToken,
              setupRequired: Boolean(res.mfaSetupRequired),
            });
            setMode('mfa');
            return;
          }
          if (res?.token && res?.user?._id) {
            signInSession(res.token, res.user);
            navigate(redirectTarget || '/app/today', { replace: true });
          }
        })
        .catch((err) => {
          setServerError(err.message || 'Verification link is invalid or expired.');
        });
    }
  }, [initialMode, initialToken, navigate, redirectTarget, signInSession]);

  const update = (e) => {
    const { name, value } = e.target;
    setValues((prev) => ({ ...prev, [name]: value }));
    setErrors((prev) => ({ ...prev, [name]: '' }));
    setServerError('');
    setStatusMessage('');
  };

  const handleLoginSubmit = async (e) => {
    e.preventDefault();
    const nextErrors = {};
    const email = values.email.trim();
    if (!email) nextErrors.email = 'Enter your email address.';
    else if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      nextErrors.email = 'Enter a valid email address.';
    }
    if (!values.password) nextErrors.password = 'Enter your password.';
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length) return;

    setSubmitting(true);
    setServerError('');
    setStatusMessage('');
    try {
      const result = await authApi.login({ email, password: values.password });
      if (result?.mfaRequired && result?.mfaChallengeToken) {
        setMfaState({
          challengeToken: result.mfaChallengeToken,
          setupRequired: Boolean(result.mfaSetupRequired),
        });
        setMfaSecretInfo(null);
        setMfaCode('');
        setMode('mfa');
        return;
      }
      if (result?.success !== true || !result.token || !result.user?._id) {
        throw new Error('Unexpected response from server.');
      }
      signInSession(result.token, result.user);
      navigate(
        redirectTarget || (result.user.role === 'admin' ? '/app/admin' : '/app/today'),
        { replace: true }
      );
    } catch (err) {
      if (err?.data?.code === 'EMAIL_NOT_VERIFIED') {
        setStatusMessage('Email verification is required before signing in.');
        setMode('verify');
      } else {
        setServerError(err.message || 'Could not sign in.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyEmail = async (e) => {
    e.preventDefault();
    if (!verifyToken.trim()) {
      setServerError('Enter the verification token sent to your email.');
      return;
    }
    setSubmitting(true);
    setServerError('');
    try {
      const res = await authApi.verifyEmail(verifyToken.trim());
      if (res?.mfaRequired && res?.mfaChallengeToken) {
        setMfaState({
          challengeToken: res.mfaChallengeToken,
          setupRequired: Boolean(res.mfaSetupRequired),
        });
        setMode('mfa');
        return;
      }
      if (res?.token && res?.user?._id) {
        signInSession(res.token, res.user);
        navigate(redirectTarget || '/app/today', { replace: true });
      } else {
        setMode('login');
        setStatusMessage('Email verified. Sign in now.');
      }
    } catch (err) {
      setServerError(err.message || 'Verification failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleForgotSubmit = async (e) => {
    e.preventDefault();
    const targetEmail = (resetEmail || values.email).trim();
    if (!targetEmail) {
      setServerError('Enter your email address.');
      return;
    }
    setSubmitting(true);
    setServerError('');
    try {
      await authApi.forgotPassword(targetEmail);
      setResetEmail(targetEmail);
      setStatusMessage('If that account exists, a reset email has been dispatched.');
      setMode('reset');
    } catch (err) {
      setServerError(err.message || 'Could not send reset email.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetSubmit = async (e) => {
    e.preventDefault();
    if (!resetToken.trim() || !resetPassword) {
      setServerError('Enter both the reset token and a new password.');
      return;
    }
    setSubmitting(true);
    setServerError('');
    try {
      await authApi.resetPassword(resetToken.trim(), resetPassword);
      setResetToken('');
      setResetPassword('');
      setMode('login');
      setStatusMessage('Password updated. Sign in with your new password.');
    } catch (err) {
      setServerError(err.message || 'Could not reset password.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleGenerateMfa = async () => {
    if (!mfaState?.challengeToken) return;
    setSubmitting(true);
    setServerError('');
    try {
      const setup = await authApi.adminMfaSetup(mfaState.challengeToken);
      setMfaSecretInfo(setup);
    } catch (err) {
      setServerError(err.message || 'Could not generate MFA secret.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyMfa = async (e) => {
    e.preventDefault();
    if (!mfaState?.challengeToken || !/^\d{6}$/.test(mfaCode.trim())) {
      setServerError('Enter the 6-digit authenticator code.');
      return;
    }
    setSubmitting(true);
    setServerError('');
    try {
      const res = await authApi.adminMfaVerify(mfaState.challengeToken, mfaCode.trim());
      if (res?.token && res?.user?._id) {
        signInSession(res.token, res.user);
        navigate(redirectTarget || '/app/admin', { replace: true });
      }
    } catch (err) {
      setServerError(err.message || 'Invalid MFA code.');
    } finally {
      setSubmitting(false);
    }
  };

  const loadDevToken = async (kind, emailHint, setter) => {
    setServerError('');
    try {
      const box = await authApi.getDevOutbox((emailHint || '').trim());
      const latest = (box?.messages || []).find((m) => m.kind === kind);
      if (latest?.token) {
        setter(latest.token);
        setStatusMessage(`Loaded ${kind} token from local dev outbox.`);
      } else {
        setServerError('No matching local dev email found yet.');
      }
    } catch (err) {
      setServerError(err.message || 'Dev outbox is disabled in this environment.');
    }
  };

  return (
    <section className={styles.authSection}>
      <div className={styles.authSplit}>
        <motion.div
          className={styles.storyCard}
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35 }}
        >
          <span className="eyebrow">
            <i className="eyebrow-dot" /> UNIFIED WORKSPACE ACCESS
          </span>
          <h1 className={styles.storyHeading}>
            Sign in once. <em>Contribute, lead, or hire.</em>
          </h1>
          <div className={styles.storySteps}>
            <div className={styles.storyStep}>
              <i>01</i>
              <span>Permissions come directly from your Project &amp; Organization memberships</span>
            </div>
            <div className={styles.storyStep}>
              <i>02</i>
              <span>Contribute to one team while leading another from the same identity</span>
            </div>
            <div className={styles.storyStep}>
              <i>03</i>
              <span>Verified Proof Receipts &amp; Kanban/Monaco collaboration in one workspace</span>
            </div>
          </div>
        </motion.div>

        <motion.div
          className={styles.formCard}
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, delay: 0.05 }}
        >
          {mode === 'mfa' ? (
            <div className={styles.formStack}>
              <span className="eyebrow">
                <ShieldCheck size={13} /> ADMIN MFA VERIFICATION
              </span>
              <h2>Two-factor authentication required</h2>
              {serverError && (
                <div className="banner-notice is-error" role="alert">
                  {serverError}
                </div>
              )}
              {mfaState?.setupRequired && !mfaSecretInfo && (
                <div className={styles.formStack}>
                  <p className="field-hint">
                    This admin account does not have TOTP MFA configured yet. Generate your secret
                    key and add it to any authenticator app.
                  </p>
                  <Button type="button" onClick={handleGenerateMfa} loading={submitting}>
                    Generate Authenticator Key
                  </Button>
                </div>
              )}
              {mfaSecretInfo && (
                <div className={styles.secretBox}>
                  <strong>Secret Key: {mfaSecretInfo.secret}</strong>
                  <span>{mfaSecretInfo.otpauthUrl}</span>
                </div>
              )}
              <form onSubmit={handleVerifyMfa} className={styles.formStack}>
                <FormInput
                  label="6-digit authenticator code"
                  id="mfa-code"
                  name="mfaCode"
                  inputMode="numeric"
                  maxLength={6}
                  placeholder="000000"
                  value={mfaCode}
                  onChange={(e) => {
                    setMfaCode(e.target.value);
                    setServerError('');
                  }}
                  required
                />
                <div className={styles.actionRow}>
                  <Button type="submit" loading={submitting}>
                    Verify &amp; Enter Admin Console
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => {
                      setMode('login');
                      setMfaState(null);
                      setServerError('');
                    }}
                  >
                    Back
                  </Button>
                </div>
              </form>
            </div>
          ) : mode === 'verify' ? (
            <form onSubmit={handleVerifyEmail} className={styles.formStack}>
              <span className="eyebrow">
                <MailCheck size={13} /> EMAIL VERIFICATION
              </span>
              <h2>Verify your email address</h2>
              {statusMessage && <div className="banner-notice is-success">{statusMessage}</div>}
              {serverError && <div className="banner-notice is-error">{serverError}</div>}
              <FormInput
                label="Verification token"
                id="login-verify-token"
                value={verifyToken}
                onChange={(e) => setVerifyToken(e.target.value)}
                placeholder="Paste email verification token"
                required
              />
              <div className={styles.actionRow}>
                <Button type="submit" loading={submitting}>
                  Verify Email
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  onClick={async () => {
                    try {
                      await authApi.resendVerification(values.email.trim());
                      setStatusMessage('Verification email sent.');
                    } catch (err) {
                      setServerError(err.message || 'Could not resend.');
                    }
                  }}
                >
                  Resend email
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => loadDevToken('verify-email', values.email, setVerifyToken)}
                >
                  Open Dev Mailbox
                </Button>
                <Button type="button" variant="ghost" onClick={() => setMode('login')}>
                  Back to Login
                </Button>
              </div>
            </form>
          ) : mode === 'forgot' ? (
            <form onSubmit={handleForgotSubmit} className={styles.formStack}>
              <span className="eyebrow">
                <KeyRound size={13} /> PASSWORD RECOVERY
              </span>
              <h2>Reset your password</h2>
              {serverError && <div className="banner-notice is-error">{serverError}</div>}
              <FormInput
                label="Account email"
                id="forgot-email"
                type="email"
                value={resetEmail || values.email}
                onChange={(e) => setResetEmail(e.target.value)}
                placeholder="you@example.com"
                required
              />
              <div className={styles.actionRow}>
                <Button type="submit" loading={submitting}>
                  Send reset link
                </Button>
                <Button type="button" variant="ghost" onClick={() => setMode('login')}>
                  Cancel
                </Button>
              </div>
            </form>
          ) : mode === 'reset' ? (
            <form onSubmit={handleResetSubmit} className={styles.formStack}>
              <span className="eyebrow">
                <KeyRound size={13} /> SET NEW PASSWORD
              </span>
              <h2>Confirm password reset</h2>
              {statusMessage && <div className="banner-notice is-success">{statusMessage}</div>}
              {serverError && <div className="banner-notice is-error">{serverError}</div>}
              <FormInput
                label="Reset token"
                id="reset-token"
                value={resetToken}
                onChange={(e) => setResetToken(e.target.value)}
                placeholder="Paste reset token"
                required
              />
              <FormInput
                label="New password"
                id="reset-new-password"
                type="password"
                value={resetPassword}
                onChange={(e) => setResetPassword(e.target.value)}
                placeholder="Create a strong password"
                required
              />
              <div className={styles.actionRow}>
                <Button type="submit" loading={submitting}>
                  Reset password
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => loadDevToken('password-reset', resetEmail || values.email, setResetToken)}
                >
                  Open Dev Mailbox
                </Button>
                <Button type="button" variant="ghost" onClick={() => setMode('login')}>
                  Back
                </Button>
              </div>
            </form>
          ) : (
            <>
              <div>
                <span className="eyebrow">
                  <UserCheck size={13} /> SIGN IN TO FORGE
                </span>
                <h2 style={{ marginTop: '0.45rem', fontSize: '1.55rem' }}>
                  Sign in with your Forge account
                </h2>
              </div>

              {statusMessage && (
                <div className="banner-notice is-success" role="status">
                  {statusMessage}
                </div>
              )}

              {serverError && (
                <div className="banner-notice is-error" role="alert">
                  {serverError}
                </div>
              )}

              <form onSubmit={handleLoginSubmit} className={styles.formStack} noValidate>
                <FormInput
                  label="Email address"
                  id="login-email"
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
                  label="Password"
                  id="login-password"
                  name="password"
                  type="password"
                  autoComplete="current-password"
                  placeholder="Your password"
                  maxLength={72}
                  value={values.password}
                  onChange={update}
                  error={errors.password}
                  required
                />
                <div className={styles.authMetaRow}>
                  <button
                    type="button"
                    className={styles.authTextBtn}
                    onClick={() => {
                      setResetEmail(values.email);
                      setServerError('');
                      setMode('forgot');
                    }}
                  >
                    Forgot password?
                  </button>
                </div>
                <Button type="submit" size="lg" block loading={submitting}>
                  {submitting ? 'Signing in...' : 'Sign in'} <ArrowRight size={16} />
                </Button>
              </form>

              <p className={styles.authFoot}>
                New to Forge? <Link to="/register">Create a Forge account</Link>
              </p>
            </>
          )}
        </motion.div>
      </div>
    </section>
  );
}
