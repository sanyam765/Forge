/* eslint-disable react-refresh/only-export-components */
import { createContext, useContext, useId, useRef, useState } from 'react';
import styles from './ui.module.css';

const TabsContext = createContext(null);

export function Tabs({
  value: controlledValue,
  defaultValue = '',
  onValueChange,
  items,
  children,
  className = '',
  ariaLabel = 'Tabs',
}) {
  const baseId = useId();
  const [internalValue, setInternalValue] = useState(
    () => defaultValue || (Array.isArray(items) && items[0]?.value) || ''
  );
  const currentValue = controlledValue !== undefined ? controlledValue : internalValue;

  const setValue = (next) => {
    if (controlledValue === undefined) setInternalValue(next);
    onValueChange?.(next);
  };

  if (Array.isArray(items) && items.length > 0) {
    return (
      <TabsContext.Provider value={{ value: currentValue, setValue, baseId }}>
        <div className={[styles.tabsRoot, className].filter(Boolean).join(' ')}>
          <TabsList aria-label={ariaLabel}>
            {items.map((item) => (
              <TabsTrigger key={item.value} value={item.value} disabled={item.disabled}>
                {item.label}
              </TabsTrigger>
            ))}
          </TabsList>
          {items.map((item) => (
            <TabsContent key={item.value} value={item.value}>
              {item.content}
            </TabsContent>
          ))}
        </div>
      </TabsContext.Provider>
    );
  }

  return (
    <TabsContext.Provider value={{ value: currentValue, setValue, baseId }}>
      <div className={[styles.tabsRoot, className].filter(Boolean).join(' ')}>{children}</div>
    </TabsContext.Provider>
  );
}

export function TabsList({ className = '', children, ...props }) {
  const listRef = useRef(null);

  const handleKeyDown = (e) => {
    const buttons = Array.from(
      listRef.current?.querySelectorAll('[role="tab"]:not(:disabled)') || []
    );
    if (!buttons.length) return;
    const idx = buttons.indexOf(document.activeElement);
    if (idx === -1) return;

    let nextIdx = -1;
    if (e.key === 'ArrowRight') nextIdx = (idx + 1) % buttons.length;
    else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + buttons.length) % buttons.length;
    else if (e.key === 'Home') nextIdx = 0;
    else if (e.key === 'End') nextIdx = buttons.length - 1;

    if (nextIdx !== -1) {
      e.preventDefault();
      buttons[nextIdx].focus();
      buttons[nextIdx].click();
    }
  };

  return (
    <div
      ref={listRef}
      role="tablist"
      className={[styles.tabsList, className].filter(Boolean).join(' ')}
      onKeyDown={handleKeyDown}
      {...props}
    >
      {children}
    </div>
  );
}

export function TabsTrigger({ value, className = '', children, disabled = false, ...props }) {
  const ctx = useContext(TabsContext);
  const active = ctx?.value === value;
  const tabId = `${ctx?.baseId || 'tabs'}-tab-${value}`;
  const panelId = `${ctx?.baseId || 'tabs'}-panel-${value}`;

  return (
    <button
      id={tabId}
      type="button"
      role="tab"
      disabled={disabled}
      aria-selected={active}
      aria-controls={panelId}
      tabIndex={active ? 0 : -1}
      data-state={active ? 'active' : 'inactive'}
      onClick={() => ctx?.setValue(value)}
      className={[styles.tabsTrigger, active ? styles.tabsTriggerActive : '', className]
        .filter(Boolean)
        .join(' ')}
      {...props}
    >
      {children}
    </button>
  );
}

export function TabsContent({ value, className = '', children, ...props }) {
  const ctx = useContext(TabsContext);
  const active = ctx?.value === value;
  const tabId = `${ctx?.baseId || 'tabs'}-tab-${value}`;
  const panelId = `${ctx?.baseId || 'tabs'}-panel-${value}`;

  if (!active) return null;

  return (
    <div
      id={panelId}
      role="tabpanel"
      aria-labelledby={tabId}
      tabIndex={0}
      className={[styles.tabsPanel, className].filter(Boolean).join(' ')}
      {...props}
    >
      {children}
    </div>
  );
}
