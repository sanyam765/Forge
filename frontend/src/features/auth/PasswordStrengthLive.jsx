import { Check, Circle } from 'lucide-react';
import { Badge } from '../../shared/ui';
import styles from './auth.module.css';

export function PasswordStrengthLive({
  password = '',
  confirmPassword = '',
  currentPassword = '',
  email = '',
  showDifferentCheck = false,
}) {
  if (!password && !confirmPassword) return null;

  const localPart = (email || '').split('@')[0]?.toLowerCase() || '';
  const checks = [
    { label: '8–72 chars', ok: password.length >= 8 && password.length <= 72 },
    { label: 'Lowercase', ok: /[a-z]/.test(password) },
    { label: 'Uppercase', ok: /[A-Z]/.test(password) },
    { label: 'Number', ok: /[0-9]/.test(password) },
    { label: 'No spaces', ok: password.length > 0 && !/\s/.test(password) },
    ...(localPart.length >= 4
      ? [{ label: 'Not email name', ok: !password.toLowerCase().includes(localPart) }]
      : []),
    ...(showDifferentCheck
      ? [{ label: 'New != current', ok: Boolean(password) && password !== currentPassword }]
      : []),
    ...(confirmPassword ? [{ label: 'Matches confirm', ok: password === confirmPassword }] : []),
  ];

  const passed = checks.filter((c) => c.ok).length;
  const pct = Math.round((passed / checks.length) * 100);
  const label = pct === 100 ? 'Strong' : pct >= 60 ? 'Getting there' : 'Needs work';

  return (
    <div className={styles.strengthBox} aria-live="polite">
      <div className={styles.strengthRow}>
        <span>Password strength</span>
        <strong>{label}</strong>
      </div>
      <div className={styles.strengthTrack}>
        <div
          className={styles.strengthFill}
          style={{
            width: `${pct}%`,
            backgroundColor:
              pct === 100
                ? 'var(--status-success)'
                : pct >= 60
                ? 'var(--status-warning)'
                : 'var(--status-danger)',
          }}
        />
      </div>
      <div className={styles.strengthChecks}>
        {checks.map((c) => (
          <Badge key={c.label} variant={c.ok ? 'success' : 'default'}>
            {c.ok ? <Check size={10} /> : <Circle size={9} />}
            {c.label}
          </Badge>
        ))}
      </div>
    </div>
  );
}

export default PasswordStrengthLive;
