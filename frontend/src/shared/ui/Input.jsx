import { useId } from 'react';
import styles from './ui.module.css';

export function Input({
  label,
  id,
  error,
  hint,
  icon: Icon,
  multiline = false,
  rows = 3,
  className = '',
  ...props
}) {
  const autoId = useId();
  const fieldId = id || autoId;
  const describedBy = error ? `${fieldId}-error` : hint ? `${fieldId}-hint` : undefined;

  const controlClasses = [
    multiline ? 'field-textarea' : 'field-input',
    !multiline && Icon ? styles.inputWithIcon : '',
    error ? styles.inputHasError : '',
    className,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div className={styles.inputFieldWrap}>
      {label && (
        <label htmlFor={fieldId} className="field-label">
          {label}
        </label>
      )}
      <div className={styles.inputControlWrap}>
        {!multiline && Icon && (
          <span className={styles.inputIcon} aria-hidden="true">
            <Icon size={15} />
          </span>
        )}
        {multiline ? (
          <textarea
            id={fieldId}
            rows={rows}
            className={controlClasses}
            aria-invalid={error ? 'true' : undefined}
            aria-describedby={describedBy}
            {...props}
          />
        ) : (
          <input
            id={fieldId}
            className={controlClasses}
            aria-invalid={error ? 'true' : undefined}
            aria-describedby={describedBy}
            {...props}
          />
        )}
      </div>
      {error && (
        <span id={`${fieldId}-error`} className="field-error" role="alert">
          {error}
        </span>
      )}
      {!error && hint && (
        <span id={`${fieldId}-hint`} className="field-hint">
          {hint}
        </span>
      )}
    </div>
  );
}

export default Input;
