/* eslint-disable react-refresh/only-export-components */
import { createContext, useCallback, useContext, useState } from 'react';
import { AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';
import styles from './ui.module.css';

const ToastContext = createContext(null);

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);

  const dismiss = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const pushToast = useCallback(
    (message, variant = 'info') => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev.slice(-3), { id, message, variant }]);
      setTimeout(() => dismiss(id), 3800);
    },
    [dismiss]
  );

  return (
    <ToastContext.Provider value={{ pushToast, dismiss }}>
      {children}
      <div className={styles.toastStack} aria-live="polite" aria-atomic="false">
        {toasts.map((t) => {
          const isDanger = t.variant === 'error' || t.variant === 'danger';
          const isSuccess = t.variant === 'success';
          const isWarning = t.variant === 'warning';

          const Icon = isSuccess ? CheckCircle2 : isDanger || isWarning ? AlertTriangle : Info;
          const iconClass = isSuccess
            ? styles.toastIconSuccess
            : isWarning
            ? styles.toastIconWarning
            : isDanger
            ? styles.toastIconDanger
            : styles.toastIconInfo;
          const cardClass = isSuccess
            ? styles.toastCardSuccess
            : isWarning
            ? styles.toastCardWarning
            : isDanger
            ? styles.toastCardError
            : '';

          return (
            <div key={t.id} role="status" className={[styles.toastCard, cardClass].filter(Boolean).join(' ')}>
              <Icon size={16} className={iconClass} aria-hidden="true" />
              <span>{t.message}</span>
              <button
                type="button"
                onClick={() => dismiss(t.id)}
                className={styles.toastClose}
                aria-label="Dismiss notification"
              >
                <X size={14} />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    return { pushToast: () => {}, dismiss: () => {} };
  }
  return ctx;
}
