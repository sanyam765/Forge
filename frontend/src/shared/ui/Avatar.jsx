import { useState } from 'react';
import styles from './ui.module.css';

function getInitials(name = '') {
  const parts = String(name).trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'F';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function Avatar({
  name = '',
  src = '',
  size = 'md',
  status,
  className = '',
}) {
  const [imgFailed, setImgFailed] = useState(false);

  const sizeClass =
    {
      xs: styles.avatarXs,
      sm: styles.avatarSm,
      md: styles.avatarMd,
      lg: styles.avatarLg,
    }[size] || styles.avatarMd;

  const statusClass =
    status === 'online'
      ? styles.avatarDotOnline
      : status === 'busy'
      ? styles.avatarDotBusy
      : status === 'offline'
      ? styles.avatarDotOffline
      : '';

  return (
    <span
      className={[styles.avatar, sizeClass, className].filter(Boolean).join(' ')}
      role="img"
      aria-label={name ? `${name}${status ? ` (${status})` : ''}` : 'User avatar'}
    >
      {src && !imgFailed ? (
        <img
          src={src}
          alt={name || 'Avatar'}
          className={styles.avatarImg}
          onError={() => setImgFailed(true)}
        />
      ) : (
        getInitials(name)
      )}
      {statusClass && (
        <span className={[styles.avatarDot, statusClass].filter(Boolean).join(' ')} aria-hidden="true" />
      )}
    </span>
  );
}

export function AvatarGroup({ children, className = '' }) {
  return (
    <div className={[styles.avatarGroup, className].filter(Boolean).join(' ')}>{children}</div>
  );
}

export default Avatar;
