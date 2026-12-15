import { useState } from 'react';
import { ArrowRight, Hammer, LogOut, Menu, Shield, X } from 'lucide-react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '../providers/AuthProvider';
import { Button } from '../../shared/ui';
import styles from './layouts.module.css';

const currentYear = new Date().getFullYear();

export function PublicLayout() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const { user, signOutSession } = useAuth();
  const navigate = useNavigate();

  const close = () => setMobileOpen(false);

  const handleSignOut = () => {
    signOutSession();
    close();
    navigate('/login');
  };

  return (
    <div className={styles.publicShell}>
      <nav className={styles.navbar} aria-label="Main navigation">
        <div className={`container ${styles.navbarInner}`}>
          <Link to="/" className={styles.brandLink} onClick={close}>
            <span className={styles.brandMark}>
              <Hammer size={17} />
            </span>
            <span>Forge</span>
          </Link>

          <div className={[styles.navLinks, mobileOpen ? styles.navLinksOpen : ''].filter(Boolean).join(' ')}>
            <NavLink
              to="/explore"
              onClick={close}
              className={({ isActive }) =>
                [styles.navLink, isActive ? styles.navLinkActive : ''].filter(Boolean).join(' ')
              }
            >
              Explore Projects
            </NavLink>
            <NavLink
              to="/app/today"
              onClick={close}
              className={({ isActive }) =>
                [styles.navLink, isActive ? styles.navLinkActive : ''].filter(Boolean).join(' ')
              }
            >
              Workspace
            </NavLink>
            {user?.role === 'admin' && (
              <NavLink
                to="/app/admin"
                onClick={close}
                className={({ isActive }) =>
                  [styles.navLink, isActive ? styles.navLinkActive : ''].filter(Boolean).join(' ')
                }
              >
                <Shield size={13} style={{ display: 'inline', marginRight: 4 }} /> Admin
              </NavLink>
            )}

            <div className={styles.navActions}>
              {user ? (
                <>
                  <Button as={Link} to="/app/today" size="sm" onClick={close}>
                    Open Workspace <ArrowRight size={14} />
                  </Button>
                  <Button variant="ghost" size="sm" onClick={handleSignOut}>
                    <LogOut size={14} /> Sign out
                  </Button>
                </>
              ) : (
                <>
                  <Button as={Link} to="/login" variant="ghost" size="sm" onClick={close}>
                    Log In
                  </Button>
                  <Button as={Link} to="/register" size="sm" onClick={close}>
                    Get Started
                  </Button>
                </>
              )}
            </div>
          </div>

          <button
            type="button"
            className={styles.mobileToggle}
            onClick={() => setMobileOpen((v) => !v)}
            aria-label="Toggle navigation menu"
            aria-expanded={mobileOpen}
          >
            {mobileOpen ? <X size={18} /> : <Menu size={18} />}
          </button>
        </div>
      </nav>

      <main className={styles.publicMain}>
        <Outlet />
      </main>

      <footer className={styles.footer}>
        <div className={`container ${styles.footerInner}`}>
          <div>
            <Link to="/" className={styles.brandLink}>
              <span className={styles.brandMark}>
                <Hammer size={16} />
              </span>
              <span>Forge</span>
            </Link>
            <p className={styles.footerTagline}>
              Warm collaborative engineering studio — teams, boards, live code, verified proof.
            </p>
          </div>
          <div className={styles.footerCols}>
            <div className={styles.footerCol}>
              <h4>Workshop</h4>
              <Link to="/explore">Explore Projects</Link>
              <Link to="/app/today">Today Workspace</Link>
            </div>
            <div className={styles.footerCol}>
              <h4>Account</h4>
              {user ? (
                <>
                  <Link to={user.role === 'admin' ? '/app/admin' : '/app/today'}>
                    Open Workspace
                  </Link>
                  <Link to="/app/profile">Profile &amp; Proof</Link>
                </>
              ) : (
                <>
                  <Link to="/register">Create Account</Link>
                  <Link to="/login">Sign In</Link>
                </>
              )}
            </div>
          </div>
        </div>
        <div className={`container ${styles.footerBottom}`}>
          <span>&copy; {currentYear} Forge. Crafted for collaborative builders.</span>
          <span className="mono">REAL-TIME YJS + SOCKET ENGINE</span>
        </div>
      </footer>
    </div>
  );
}

export default PublicLayout;
