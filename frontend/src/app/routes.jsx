import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes, Link } from 'react-router-dom';
import { Button, Skeleton } from '../shared/ui';
import { AdminRoute, GuestRoute, ProtectedRoute } from './guards';
import { AppShellLayout } from './layouts/AppShellLayout';
import { FullscreenIdeLayout } from './layouts/FullscreenIdeLayout';
import { ProjectShellLayout } from './layouts/ProjectShellLayout';
import { PublicLayout } from './layouts/PublicLayout';
import { useAuth } from './providers/AuthProvider';

import HomePage from '../features/landing/HomePage';
import ExplorePage from '../features/explore/ExplorePage';
import LoginPage from '../features/auth/LoginPage';
import RegisterPage from '../features/auth/RegisterPage';

const DashboardPage = lazy(() => import('../features/dashboard/DashboardPage'));
const ProjectDetailPage = lazy(() => import('../features/projects/ProjectDetailPage'));
const CreateProjectPage = lazy(() => import('../features/projects/CreateProjectPage'));
const MyProjectsPage = lazy(() => import('../features/projects/MyProjectsPage'));
const MyTeamsPage = lazy(() => import('../features/projects/MyTeamsPage'));
const MyApplicationsPage = lazy(() => import('../features/projects/MyApplicationsPage'));
const ProjectApplicationsPage = lazy(() => import('../features/applications/ProjectApplicationsPage'));
const WorkspaceController = lazy(() => import('../features/workspace/WorkspaceController'));
const ProjectEditorPage = lazy(() => import('../features/editor/ProjectEditorPage'));
const TeamChatPage = lazy(() => import('../features/chat/TeamChatPage'));
const StartupPage = lazy(() => import('../features/startup/StartupPage'));
const ProfilePage = lazy(() => import('../features/profile/ProfilePage'));
const AdminPage = lazy(() => import('../features/admin/AdminPage'));
const GalleryPage = lazy(() => import('../features/design-system/GalleryPage'));
const ChallengesPage = lazy(() => import('../features/challenges/ChallengesPage'));
const ProofReceiptPage = lazy(() => import('../features/proof/ProofReceiptPage'));
const PublicProofProfilePage = lazy(() => import('../features/proof/PublicProofProfilePage'));

function RouteFallback() {
  return (
    <div className="container" style={{ padding: '2rem 1.5rem' }}>
      <Skeleton height={220} />
    </div>
  );
}

function NotFoundPage() {
  const { user } = useAuth();
  return (
    <section className="container" style={{ padding: '4rem 1.5rem', textAlign: 'center' }}>
      <h1>Page not found</h1>
      <p className="field-hint" style={{ marginTop: '0.5rem', marginBottom: '1rem' }}>
        That Forge route does not exist or has moved.
      </p>
      <Button as={Link} to={user ? '/app/today' : '/'}>
        {user ? 'Return to Workspace' : 'Return Home'}
      </Button>
    </section>
  );
}

export function AppRoutes() {
  const { user } = useAuth();
  const AuthenticatedOrPublicShell = user ? AppShellLayout : PublicLayout;

  return (
    <Suspense fallback={<RouteFallback />}>
      <Routes>
        {/* Pure public entry */}
        <Route element={<PublicLayout />}>
          <Route path="/" element={<HomePage />} />
          <Route
            path="/login"
            element={
              <GuestRoute allowAuthQueryModes>
                <LoginPage />
              </GuestRoute>
            }
          />
          <Route
            path="/register"
            element={
              <GuestRoute>
                <RegisterPage />
              </GuestRoute>
            }
          />
        </Route>

        {/* Explore works seamlessly inside AppShell when logged in, PublicLayout when guest */}
        <Route element={<AuthenticatedOrPublicShell />}>
          <Route path="/design-system" element={<GalleryPage />} />
          <Route path="/explore" element={<ExplorePage />} />
          <Route path="/verify/:receiptCode" element={<ProofReceiptPage verificationMode />} />
          <Route path="/verify/profile/:slug" element={<PublicProofProfilePage />} />
          <Route path="/proof/:id" element={<ProofReceiptPage />} />
          <Route path="/projects/:id" element={<ProjectShellLayout />}>
            <Route index element={<Navigate to="overview" replace />} />
            <Route path="overview" element={<ProjectDetailPage />} />
            <Route
              path="workspace"
              element={
                <ProtectedRoute>
                  <WorkspaceController viewMode="auto" />
                </ProtectedRoute>
              }
            />
            <Route
              path="control"
              element={
                <ProtectedRoute>
                  <WorkspaceController viewMode="control" />
                </ProtectedRoute>
              }
            />
            <Route
              path="board"
              element={
                <ProtectedRoute>
                  <WorkspaceController viewMode="board" />
                </ProtectedRoute>
              }
            />
            <Route
              path="code"
              element={
                <ProtectedRoute>
                  <WorkspaceController viewMode="code" />
                </ProtectedRoute>
              }
            />
            <Route
              path="applicants"
              element={
                <ProtectedRoute>
                  <ProjectApplicationsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="chat"
              element={
                <ProtectedRoute>
                  <TeamChatPage />
                </ProtectedRoute>
              }
            />
          </Route>
        </Route>

        {/* Authenticated Application Routes */}
        <Route element={<AppShellLayout />}>
          <Route
            path="/app/today"
            element={
              <ProtectedRoute>
                <DashboardPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/app/projects"
            element={
              <ProtectedRoute>
                <MyProjectsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/app/projects/new"
            element={
              <ProtectedRoute>
                <CreateProjectPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/app/teams"
            element={
              <ProtectedRoute>
                <MyTeamsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/app/applications"
            element={
              <ProtectedRoute>
                <MyApplicationsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/app/challenges"
            element={
              <ProtectedRoute>
                <ChallengesPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/app/startup"
            element={
              <ProtectedRoute>
                <StartupPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/app/profile"
            element={
              <ProtectedRoute>
                <ProfilePage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/app/admin"
            element={
              <AdminRoute>
                <AdminPage />
              </AdminRoute>
            }
          />
        </Route>

        {/* Full-screen dedicated code editor tab */}
        <Route element={<FullscreenIdeLayout />}>
          <Route
            path="/projects/:id/editor"
            element={
              <ProtectedRoute>
                <ProjectEditorPage />
              </ProtectedRoute>
            }
          />
        </Route>

        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </Suspense>
  );
}
