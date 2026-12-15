import { Outlet } from 'react-router-dom';
import styles from './layouts.module.css';

export function FullscreenIdeLayout() {
  return (
    <div className={styles.fullscreenIdeShell}>
      <main className={styles.fullscreenIdeMain}>
        <Outlet />
      </main>
    </div>
  );
}

export default FullscreenIdeLayout;
