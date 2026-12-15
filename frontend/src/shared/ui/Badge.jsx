import styles from './ui.module.css';

export function Badge({ children, variant = 'neutral', className = '', ...props }) {
  const variantClass =
    {
      neutral: '',
      default: '',
      accent: styles.badgeAccent,
      skill: styles.badgeAccent,
      brass: styles.badgeAccent,
      success: styles.badgeSuccess,
      warning: styles.badgeWarning,
      danger: styles.badgeDanger,
      error: styles.badgeDanger,
      info: styles.badgeInfo,
    }[variant] || '';

  return (
    <span className={[styles.badge, variantClass, className].filter(Boolean).join(' ')} {...props}>
      {children}
    </span>
  );
}

export default Badge;
