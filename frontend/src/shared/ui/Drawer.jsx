import { useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import styles from './ui.module.css';

export function Drawer({
  open,
  onOpenChange,
  title,
  description,
  kicker,
  footer,
  size = 'md',
  children,
}) {
  const titleId = useId();
  const panelRef = useRef(null);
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
      if (panelRef.current && !panelRef.current.contains(document.activeElement)) {
        panelRef.current.focus();
      }
    }, 0);

    const handleKey = (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onOpenChangeRef.current?.(false);
      }
    };
    window.addEventListener('keydown', handleKey);

    return () => {
      clearTimeout(timer);
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKey);
      if (prevFocus && typeof prevFocus.focus === 'function') {
        prevFocus.focus();
      }
    };
  }, [open]);

  if (!open || typeof document === 'undefined') return null;

  const sizeClass =
    size === 'sm' ? styles.drawerSm : size === 'lg' ? styles.drawerLg : '';

  return createPortal(
    <div
      className={styles.drawerBackdrop}
      onClick={() => onOpenChange?.(false)}
      role="presentation"
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={title ? titleId : undefined}
        tabIndex={-1}
        className={[styles.drawerPanel, sizeClass].filter(Boolean).join(' ')}
        onClick={(e) => e.stopPropagation()}
      >
        <div className={styles.drawerHeader}>
          <div>
            {kicker && <span className="eyebrow">{kicker}</span>}
            {title && (
              <h2 id={titleId} className={styles.drawerTitle}>
                {title}
              </h2>
            )}
            {description && <p className={styles.drawerDesc}>{description}</p>}
          </div>
          <button
            type="button"
            className={styles.dialogClose}
            aria-label="Close drawer"
            onClick={() => onOpenChange?.(false)}
          >
            <X size={16} />
          </button>
        </div>

        <div className={styles.drawerBody}>{children}</div>

        {footer && <div className={styles.drawerFooter}>{footer}</div>}
      </div>
    </div>,
    document.body
  );
}

export default Drawer;
