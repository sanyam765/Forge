import styles from './ui.module.css';

export function Button({
  children,
  as: Component = 'button',
  variant = 'primary',
  size = 'md',
  block = false,
  disabled = false,
  loading = false,
  className = '',
  type = 'button',
  ...props
}) {
  const variantClass =
    {
      primary: styles.btnPrimary,
      secondary: styles.btnSecondary,
      ghost: styles.btnGhost,
      danger: styles.btnDanger,
    }[variant] || styles.btnPrimary;

  const sizeClass =
    {
      sm: styles.btnSm,
      md: '',
      lg: styles.btnLg,
    }[size] || '';

  const classes = [
    styles.btn,
    variantClass,
    sizeClass,
    block ? styles.btnBlock : '',
    className,
  ]
    .filter(Boolean)
    .join(' ');

  const isDisabled = Boolean(disabled || loading);
  const extraProps =
    Component === 'button'
      ? { type, disabled: isDisabled, 'aria-busy': loading || undefined }
      : { 'aria-disabled': isDisabled || undefined };

  return (
    <Component className={classes} {...extraProps} {...props}>
      {loading && <span className={styles.btnSpinner} aria-hidden="true" />}
      {children}
    </Component>
  );
}

export default Button;
