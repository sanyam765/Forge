import styles from './ui.module.css';

export function TooltipProvider({ children }) {
  return children;
}

export function Tooltip({ content, children }) {
  if (!content) return children;
  return (
    <span className={styles.tooltipWrap}>
      {children}
      <span role="tooltip" className={styles.tooltipContent}>
        {content}
      </span>
    </span>
  );
}
