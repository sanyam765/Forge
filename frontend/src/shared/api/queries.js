import { useQuery } from '@tanstack/react-query';
import {
  adminApi,
  applicationsApi,
  authApi,
  challengesApi,
  citizenApi,
  leaderApi,
  projectsApi,
  proofApi,
  startupApi,
  teamsApi,
  workspaceApi,
} from './client';
import { queryKeys } from './queryKeys';

export function useMeQuery(enabled = true) {
  return useQuery({
    queryKey: queryKeys.me,
    queryFn: () => authApi.me(),
    enabled,
    staleTime: 60_000,
  });
}

export function useProjectsQuery(filters = {}) {
  return useQuery({
    queryKey: queryKeys.projects(filters),
    queryFn: () => projectsApi.getAll(filters),
    staleTime: 25_000,
  });
}

export function useProjectQuery(projectId, enabled = true) {
  return useQuery({
    queryKey: queryKeys.project(projectId),
    queryFn: () => projectsApi.getById(projectId),
    enabled: Boolean(projectId) && enabled,
    staleTime: 20_000,
  });
}

export function useMyProjectsQuery(enabled = true) {
  return useQuery({
    queryKey: queryKeys.myProjects,
    queryFn: () => projectsApi.getMyProjects(),
    enabled,
    staleTime: 20_000,
  });
}

export function useMyTeamsQuery(enabled = true) {
  return useQuery({
    queryKey: queryKeys.myTeams,
    queryFn: () => teamsApi.getMyTeams(),
    enabled,
    staleTime: 20_000,
  });
}

export function useMyApplicationsQuery(enabled = true) {
  return useQuery({
    queryKey: queryKeys.myApplications,
    queryFn: () => applicationsApi.getMyApplications(),
    enabled,
    staleTime: 20_000,
  });
}

export function useNotificationsQuery(enabled = true) {
  return useQuery({
    queryKey: queryKeys.notifications,
    queryFn: () => authApi.getNotifications(),
    enabled,
    staleTime: 15_000,
  });
}

export function useProjectTasksQuery(projectId, enabled = true) {
  return useQuery({
    queryKey: queryKeys.projectTasks(projectId),
    queryFn: () => workspaceApi.getTasks(projectId),
    enabled: Boolean(projectId) && enabled,
    staleTime: 10_000,
  });
}

export function useProjectApplicationsQuery(projectId, enabled = true) {
  return useQuery({
    queryKey: queryKeys.projectApplications(projectId),
    queryFn: () => applicationsApi.getProjectApplications(projectId),
    enabled: Boolean(projectId) && enabled,
    staleTime: 10_000,
  });
}

export function useStartupDashboardQuery(enabled = true) {
  return useQuery({
    queryKey: queryKeys.startupDashboard,
    queryFn: () => startupApi.getDashboard(),
    enabled,
    staleTime: 20_000,
  });
}

export function useAdminStatsQuery(enabled = true) {
  return useQuery({
    queryKey: queryKeys.adminStats,
    queryFn: () => adminApi.getStats(),
    enabled,
    staleTime: 15_000,
  });
}

export function useAdminReportsQuery(enabled = true) {
  return useQuery({
    queryKey: queryKeys.adminReports,
    queryFn: () => adminApi.getReports(),
    enabled,
    staleTime: 15_000,
  });
}

export function useCitizenOverviewQuery(enabled = true) {
  return useQuery({
    queryKey: queryKeys.citizenOverview,
    queryFn: () => citizenApi.getOverview(),
    enabled,
    staleTime: 15_000,
  });
}

export function useLeaderOverviewQuery(enabled = true) {
  return useQuery({
    queryKey: queryKeys.leaderOverview,
    queryFn: () => leaderApi.getOverview(),
    enabled,
    staleTime: 15_000,
  });
}

export function useHiringTemplatesQuery(enabled = true) {
  return useQuery({
    queryKey: queryKeys.hiringTemplates,
    queryFn: () => startupApi.getHiringTemplates(),
    enabled,
    staleTime: 120_000,
  });
}

export function useTalentPoolQuery(filters = {}, enabled = true) {
  return useQuery({
    queryKey: queryKeys.talentPool(filters),
    queryFn: () => startupApi.getTalentPool(filters),
    enabled,
    staleTime: 20_000,
  });
}

export function useUserProofQuery(userId, enabled = true) {
  return useQuery({
    queryKey: queryKeys.userProof(userId),
    queryFn: () => proofApi.getUserHistory(userId),
    enabled: Boolean(userId) && enabled,
    staleTime: 15_000,
  });
}

export function useProofReceiptQuery(idOrCode, enabled = true) {
  return useQuery({
    queryKey: queryKeys.proofReceipt(idOrCode),
    queryFn: () => proofApi.getReceipt(idOrCode),
    enabled: Boolean(idOrCode) && enabled,
    staleTime: 15_000,
  });
}

export function useStarterChallengesQuery(enabled = true) {
  return useQuery({
    queryKey: queryKeys.challenges,
    queryFn: () => challengesApi.list(),
    enabled,
    staleTime: 60_000,
  });
}
