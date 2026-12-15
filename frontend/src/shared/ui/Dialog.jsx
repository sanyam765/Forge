/* eslint-disable react-refresh/only-export-components */
import { createContext, useContext, useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import styles from './ui.module.css';

const DialogContext = createContext({ open: false, onOpenChange: () => {} });

export function Dialog({ open, onOpenChange, children }) {
  return (
    <DialogContext.Provider value={{ open: Boolean(open), onOpenChange }}>
      {children}
    </DialogContext.Provider>
  );
}

export function DialogContent({
  title,
  description,
  kicker,
  wide = false,
  children,
  className = '',
}) {
  const { open, onOpenChange } = useContext(DialogContext);
  const titleId = useId();
  const contentRef = useRef(null);
  const onOpenChangeRef = useRef(onOpenChange);
  useEffect(() => {
    onOpenChangeRef.current = onOpenChange;
  }, [onOpenChange]);

  useEffect(() => {
    if (!open) return undefined;
    const prevFocus = document.activeElement;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const timer = setTimeout(() => {
      if (contentRef.current && !contentRef.current.contains(document.activeElement)) {
        contentRef.current.focus();
      }
    }, 0);

    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onOpenChangeRef.current?.(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      clearTimeout(timer);
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
      if (prevFocus && typeof prevFocus.focus === 'function') {
        prevFocus.focus();
      }
    };
  }, [open]);

  if (!open || typeof document === 'undefined') return null;

  return createPortal(
    <div
      className={styles.dialogOverlay}
      onClick={() => onOpenChange?.(false)}
      role="presentation"
    >
      <div
        ref={contentRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={title ? titleId : undefined}
        tabIndex={-1}
        className={[styles.dialogContent, wide ? styles.dialogWide : '', className]
          .filter(Boolean)
          .join(' ')}
        onClick={(e) => e.stopPropagation()}
      >
        <div className={styles.dialogHeader}>
          <div>
            {kicker && <span className="eyebrow">{kicker}</span>}
            {title && (
              <h2 id={titleId} className={styles.dialogTitle}>
                {title}
              </h2>
            )}
            {description && <p className={styles.dialogDesc}>{description}</p>}
          </div>
          <button
            type="button"
            className={styles.dialogClose}
            aria-label="Close dialog"
            onClick={() => onOpenChange?.(false)}
          >
            <X size={16} />
          </button>
        </div>
        {children}
      </div>
    </div>,
    document.body
  );
}
