import { useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '../../shared/api/queryKeys';
import { useRealtimeSync } from '../../utils/realtime';

/**
 * Bridges Socket.IO `forge:update` events into TanStack Query cache invalidation
 * without requiring every page to hand-roll silent refetch logic.
 */
export function RealtimeProvider({ children }) {
  const queryClient = useQueryClient();

  useRealtimeSync(
    ['projects', 'teams', 'applications', 'notifications', 'tasks', 'files', 'profile', 'users'],
    (payload) => {
      if (!payload?.scope) return;
      const pid = payload.projectId ? String(payload.projectId) : null;

      switch (payload.scope) {
        case 'projects':
          queryClient.invalidateQueries({ queryKey: ['projects'] });
          queryClient.invalidateQueries({ queryKey: queryKeys.myProjects });
          queryClient.invalidateQueries({ queryKey: queryKeys.citizenOverview });
          queryClient.invalidateQueries({ queryKey: queryKeys.leaderOverview });
          if (pid) queryClient.invalidateQueries({ queryKey: queryKeys.project(pid) });
          break;
        case 'teams':
          queryClient.invalidateQueries({ queryKey: queryKeys.myTeams });
          queryClient.invalidateQueries({ queryKey: queryKeys.citizenOverview });
          queryClient.invalidateQueries({ queryKey: queryKeys.leaderOverview });
          if (pid) {
            queryClient.invalidateQueries({ queryKey: queryKeys.project(pid) });
            queryClient.invalidateQueries({ queryKey: queryKeys.projectAnalytics(pid) });
          }
          break;
        case 'applications':
          queryClient.invalidateQueries({ queryKey: queryKeys.myApplications });
          queryClient.invalidateQueries({ queryKey: queryKeys.myProjects });
          queryClient.invalidateQueries({ queryKey: queryKeys.citizenOverview });
          queryClient.invalidateQueries({ queryKey: queryKeys.leaderOverview });
          if (pid) {
            queryClient.invalidateQueries({ queryKey: queryKeys.projectApplications(pid) });
            queryClient.invalidateQueries({ queryKey: queryKeys.project(pid) });
          }
          break;
        case 'notifications':
          queryClient.invalidateQueries({ queryKey: queryKeys.notifications });
          break;
        case 'tasks':
          queryClient.invalidateQueries({ queryKey: queryKeys.notifications });
          queryClient.invalidateQueries({ queryKey: queryKeys.citizenOverview });
          queryClient.invalidateQueries({ queryKey: queryKeys.leaderOverview });
          if (pid) {
            queryClient.invalidateQueries({ queryKey: queryKeys.projectTasks(pid) });
            queryClient.invalidateQueries({ queryKey: queryKeys.projectAnalytics(pid) });
          }
          break;
        case 'files':
          break;
        case 'profile':
          queryClient.invalidateQueries({ queryKey: queryKeys.me });
          break;
        default:
          break;
      }
    }
  );

  return children;
}
