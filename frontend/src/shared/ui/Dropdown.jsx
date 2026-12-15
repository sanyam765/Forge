import { createContext, useContext, useEffect, useRef, useState } from 'react';
import styles from './ui.module.css';

const MenuCtx = createContext({ open: false, setOpen: () => {} });

export function DropdownMenu({ children }) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const onOutside = (e) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) setOpen(false);
    };
    const onEsc = (e) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onOutside);
    window.addEventListener('keydown', onEsc);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      window.removeEventListener('keydown', onEsc);
    };
  }, [open]);

  return (
    <MenuCtx.Provider value={{ open, setOpen }}>
      <div ref={wrapRef} className={styles.menuWrap}>
        {children}
      </div>
    </MenuCtx.Provider>
  );
}

export function DropdownMenuTrigger({ children }) {
  const { open, setOpen } = useContext(MenuCtx);
  return (
    <span onClick={() => setOpen(!open)} aria-expanded={open} role="presentation">
      {children}
    </span>
  );
}

export function DropdownMenuContent({ className = '', children }) {
  const { open } = useContext(MenuCtx);
  if (!open) return null;
  return (
    <div role="menu" className={[styles.menuContent, className].filter(Boolean).join(' ')}>
      {children}
    </div>
  );
}

export function DropdownMenuItem({ className = '', onSelect, onClick, children, ...props }) {
  const { setOpen } = useContext(MenuCtx);
  return (
    <button
      type="button"
      role="menuitem"
      className={[styles.menuItem, className].filter(Boolean).join(' ')}
      onClick={(e) => {
        onClick?.(e);
        onSelect?.(e);
        setOpen(false);
      }}
      {...props}
    >
      {children}
    </button>
  );
}

export function DropdownMenuSeparator() {
  return <div role="separator" className={styles.menuSeparator} />;
}
