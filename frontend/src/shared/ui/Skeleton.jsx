import styles from './ui.module.css';

export function Skeleton({ size, variant, height, className = '' }) {
  let preset = size;
  if (!preset) {
    if (variant === 'avatar') preset = 'avatar';
    else if (typeof height === 'string' && height.includes('vh')) preset = 'xl';
    else if (typeof height === 'number') {
      if (height <= 32) preset = 'sm';
      else if (height <= 96) preset = 'md';
      else if (height <= 280) preset = 'lg';
      else preset = 'xl';
    } else {
      preset = 'md';
    }
  }

  const sizeClass =
    {
      sm: styles.skeletonSm,
      md: styles.skeletonMd,
      lg: styles.skeletonLg,
      xl: styles.skeletonXl,
      avatar: styles.skeletonAvatar,
    }[preset] || styles.skeletonMd;

  return (
    <div
      className={[styles.skeleton, sizeClass, className].filter(Boolean).join(' ')}
      aria-busy="true"
      aria-hidden="true"
    />
  );
}

export default Skeleton;
