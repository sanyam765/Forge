import styles from './ui.module.css';

export function EmptyState({ icon: Icon, title, description, actions, className = '' }) {
  return (
    <div className={[styles.emptyState, className].filter(Boolean).join(' ')}>
      {Icon && (
        <span className={styles.emptyIcon} aria-hidden="true">
          <Icon size={24} />
        </span>
      )}
      {title && <h3>{title}</h3>}
      {description && <p className={styles.emptyDesc}>{description}</p>}
      {actions}
    </div>
  );
}

export default EmptyState;
