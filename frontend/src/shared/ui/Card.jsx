import styles from './ui.module.css';

export function Card({ children, interactive = false, className = '', ...props }) {
  return (
    <div
      className={[styles.card, interactive ? styles.cardInteractive : '', className]
        .filter(Boolean)
        .join(' ')}
      {...props}
    >
      {children}
    </div>
  );
}

export default Card;
