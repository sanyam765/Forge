import { Navigate, useLocation } from 'react-router-dom';
import { isTokenValid, readAuthUser } from '../utils/auth';

export function ProtectedRoute({ children }) {
  const location = useLocation();
  if (!isTokenValid() || !readAuthUser()) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }
  return children;
}

export function AdminRoute({ children }) {
  const location = useLocation();
  const user = readAuthUser();
  if (!isTokenValid() || !user) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }
  if (user.role !== 'admin') {
    return <Navigate to="/app/today" replace />;
  }
  return children;
}

export function GuestRoute({ children, allowAuthQueryModes = false }) {
  const location = useLocation();
  const user = readAuthUser();
  if (isTokenValid() && user) {
    if (allowAuthQueryModes) {
      const mode = new URLSearchParams(location.search).get('mode');
      if (mode === 'verify' || mode === 'reset') {
        return children;
      }
    }
    return <Navigate to={user.role === 'admin' ? '/app/admin' : '/app/today'} replace />;
  }
  return children;
}
