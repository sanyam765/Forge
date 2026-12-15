import { useState } from 'react';
import { motion } from 'motion/react';
import { ArrowRight, UserCheck } from 'lucide-react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../app/providers/AuthProvider';
import { authApi } from '../../shared/api/client';
import { Button, FormInput } from '../../shared/ui';
import styles from './auth.module.css';

export default function LoginPage() {
  const [values, setValues] = useState({ email: '', password: '' });
  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const { signInSession } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const redirectTarget = location.state?.from?.pathname
    ? `${location.state.from.pathname}${location.state.from.search || ''}`
    : null;

  const update = (e) => {
    const { name, value } = e.target;
    setValues((prev) => ({ ...prev, [name]: value }));
    setErrors((prev) => ({ ...prev, [name]: '' }));
    setServerError('');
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
    try {
      const result = await authApi.login({ email, password: values.password });
      if (result?.success !== true || !result.token || !result.user?._id) {
        throw new Error('Unexpected response from server.');
      }
      signInSession(result.token, result.user);
      navigate(
        redirectTarget || (result.user.role === 'admin' ? '/app/admin' : '/app/today'),
        { replace: true }
      );
    } catch (err) {
      setServerError(err.message || 'Could not sign in.');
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
          transition={{ duration: 0.35 }}
        >
          <span className="eyebrow">
            <i className="eyebrow-dot" /> UNIFIED WORKSPACE ACCESS
          </span>
          <h1 className={styles.storyHeading}>
            Sign in once. <em>Build, lead, or collaborate.</em>
          </h1>
          <div className={styles.storySteps}>
            <div className={styles.storyStep}>
              <i>01</i>
              <span>Join open project teams or launch your own repository workspace</span>
            </div>
            <div className={styles.storyStep}>
              <i>02</i>
              <span>Collaborate in real time with Kanban boards, Socket.IO chat, and Yjs + Monaco</span>
            </div>
            <div className={styles.storyStep}>
              <i>03</i>
              <span>Earn points automatically when Project Leads review and approve your work</span>
            </div>
          </div>
        </motion.div>

        <motion.div
          className={styles.formCard}
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, delay: 0.05 }}
        >
          <div>
            <span className="eyebrow">
              <UserCheck size={13} /> SIGN IN TO FORGE
            </span>
            <h2 style={{ marginTop: '0.45rem', fontSize: '1.55rem' }}>
              Sign in with your Forge account
            </h2>
          </div>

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
            <Button type="submit" size="lg" block loading={submitting}>
              {submitting ? 'Signing in...' : 'Sign in'} <ArrowRight size={16} />
            </Button>
          </form>

          <p className={styles.authFoot}>
            New to Forge? <Link to="/register">Create a Forge account</Link>
          </p>
        </motion.div>
      </div>
    </section>
  );
}
