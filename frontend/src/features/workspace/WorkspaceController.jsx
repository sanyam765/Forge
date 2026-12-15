import { useCallback, useEffect, useRef, useState } from 'react';
import { Check, CheckCircle2, Lock, RotateCcw } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { workspaceApi } from '../../shared/api/client';
import { queryKeys } from '../../shared/api/queryKeys';
import { Badge, Button, EmptyState, Skeleton, useToast } from '../../shared/ui';
import { useRealtimeSync } from '../../utils/realtime';
import { useProjectIdeSession } from '../editor/useProjectIdeSession';
import VsCodeWorkbench from '../editor/VsCodeWorkbench';
import editorStyles from '../editor/editor.module.css';
import AssignTaskDialog from './AssignTaskDialog';
import KanbanBoardView from './KanbanBoardView';
import MissionControlView from './MissionControlView';
import styles from './workspace.module.css';

const DIFFICULTY_PTS = { easy: 5, medium: 10, hard: 20 };

export default function WorkspaceController({ viewMode = 'auto' }) {
  const { id: projectId } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { pushToast } = useToast();

  const initialFilePath = searchParams.get('file') || '';
  const queryTaskId = searchParams.get('task') || '';

  const [analyzer, setAnalyzer] = useState(null);
  const [assignOpen, setAssignOpen] = useState(false);
  const [assignDefaultUser, setAssignDefaultUser] = useState('');
  const [reviewFeedbackText, setReviewFeedbackText] = useState('');
  const [reviewDecisionBusy, setReviewDecisionBusy] = useState(false);
  const [awardPtsByTask, setAwardPtsByTask] = useState({});
  const analyticsTimerRef = useRef(null);
  const isAdminRef = useRef(false);

  useEffect(() => () => clearTimeout(analyticsTimerRef.current), []);

  const loadAnalytics = useCallback(async () => {
    try {
      const res = await workspaceApi.getAnalytics(projectId);
      if (res.success) setAnalyzer(res.analyzer);
    } catch {
      // non-blocking
    }
  }, [projectId]);

  const scheduleAnalyticsRefresh = useCallback(() => {
    clearTimeout(analyticsTimerRef.current);
    analyticsTimerRef.current = setTimeout(() => {
      loadAnalytics();
    }, 400);
  }, [loadAnalytics]);

  const ide = useProjectIdeSession(projectId, {
    initialFilePath,
    onProjectAdminLoaded: (adminFlag) => {
      isAdminRef.current = adminFlag;
      if (adminFlag) loadAnalytics();
    },
    onTaskEvent: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.projectTasks(projectId) });
      if (isAdminRef.current) scheduleAnalyticsRefresh();
    },
  });

  useRealtimeSync(['teams', 'projects'], (payload) => {
    if (!payload.projectId || String(payload.projectId) === String(projectId)) {
      if (ide.isWorkspaceAdmin) scheduleAnalyticsRefresh();
    }
  });

  if (ide.loading) {
    return (
      <div className={styles.scrollPane}>
        <Skeleton height={280} />
      </div>
    );
  }

  // Legacy /projects/:id/workspace auto-redirects cleanly to Lead Mission Control or Candidate Board
  if (viewMode === 'auto') {
    return (
      <Navigate
        to={ide.isWorkspaceAdmin ? `/projects/${projectId}/control` : `/projects/${projectId}/board`}
        replace
      />
    );
  }

  // Strictly block Candidates from Lead-only Control / In-App Read-Only Code Viewer
  if (!ide.isWorkspaceAdmin && (viewMode === 'control' || viewMode === 'code')) {
    return (
      <div className={styles.scrollPane}>
        <EmptyState
          icon={Lock}
          title="Project Lead View Only"
          description="Contributors work in My Tasks and the dedicated Full-Screen Code Editor tab."
          actions={
            <Button as={Link} to={`/projects/${projectId}/board`}>
              Go to My Tasks
            </Button>
          }
        />
      </div>
    );
  }

  const teamMembers = ide.project?.team?.members || [];
  const pendingReviewTasks = ide.tasks.filter((t) => t.column === 'REVIEW');
  const focusedReviewTask =
    (queryTaskId && ide.tasks.find((t) => t._id === queryTaskId)) ||
    pendingReviewTasks.find((t) => t.linkedFile && t.linkedFile === ide.activeFile?.path) ||
    pendingReviewTasks[0] ||
    null;
  const focusedReviewPts = focusedReviewTask
    ? DIFFICULTY_PTS[focusedReviewTask.difficulty] || 10
    : 10;
  const awardPointsOnApprove = focusedReviewTask
    ? awardPtsByTask[focusedReviewTask._id] ?? focusedReviewTask.awardPoints !== false
    : true;

  const handleCreateTask = async (payload) => {
    try {
      const res = await workspaceApi.createTask(projectId, payload);
      if (res.success && res.task) {
        ide.setTasks((prev) =>
          prev.some((t) => t._id === res.task._id) ? prev : [...prev, res.task]
        );
        queryClient.invalidateQueries({ queryKey: queryKeys.projectTasks(projectId) });
      }
      pushToast('Task assigned to teammate.', 'success');
      return true;
    } catch (err) {
      pushToast(err.message || 'Could not assign task.', 'error');
      return false;
    }
  };

  const handleTaskUpdate = async (task, updates) => {
    try {
      const res = await workspaceApi.updateTask(projectId, task._id, {
        ...updates,
        version: task.version,
      });
      if (res.success && res.task) {
        ide.setTasks((prev) => prev.map((t) => (t._id === res.task._id ? res.task : t)));
        queryClient.invalidateQueries({ queryKey: queryKeys.projectTasks(projectId) });
      }
    } catch (err) {
      pushToast(err.message || 'Could not update task.', 'error');
      const refresh = await workspaceApi.getTasks(projectId).catch(() => null);
      if (refresh?.success) ide.setTasks(refresh.tasks || []);
    }
  };

  const handleDeleteTask = async (taskId) => {
    try {
      await workspaceApi.deleteTask(projectId, taskId);
      ide.setTasks((prev) => prev.filter((t) => t._id !== taskId));
      queryClient.invalidateQueries({ queryKey: queryKeys.projectTasks(projectId) });
      pushToast('Task deleted.', 'info');
    } catch (err) {
      pushToast(err.message || 'Could not delete task.', 'error');
    }
  };

  const handleWatchWriter = async (writer) => {
    const targetFile = ide.files.find((f) => f._id === writer.fileId);
    if (targetFile) await ide.selectFile(targetFile);
    ide.setFollowingUserId(writer.userId);
    navigate(`/projects/${projectId}/code`);
  };

  const handleOpenFileInCodeViewer = async (file, taskId = '') => {
    if (file) await ide.selectFile(file);
    const params = new URLSearchParams();
    if (taskId) params.set('task', taskId);
    if (file?.path) params.set('file', file.path);
    const qs = params.toString();
    navigate(`/projects/${projectId}/code${qs ? `?${qs}` : ''}`);
  };

  const handleReviewBarDecision = async (nextColumn) => {
    if (!focusedReviewTask || reviewDecisionBusy) return;
    setReviewDecisionBusy(true);
    try {
      await handleTaskUpdate(focusedReviewTask, {
        column: nextColumn,
        ...(nextColumn === 'DONE' ? { awardPoints: awardPointsOnApprove } : {}),
        reviewFeedback:
          reviewFeedbackText.trim() ||
          (nextColumn === 'DONE'
            ? 'Verified & approved in Code Viewer'
            : 'Requested revisions — check inline review comments.'),
      });
      setReviewFeedbackText('');
      if (nextColumn === 'DONE') {
        pushToast(
          awardPointsOnApprove
            ? `Approved "${focusedReviewTask.title}" and awarded points!`
            : `Approved "${focusedReviewTask.title}" (0 pts awarded).`,
          'success'
        );
      } else {
        pushToast(`Sent "${focusedReviewTask.title}" back for revisions.`, 'info');
      }
    } finally {
      setReviewDecisionBusy(false);
    }
  };

  return (
    <>
      {viewMode === 'control' && ide.isWorkspaceAdmin && (
        <MissionControlView
          projectId={projectId}
          project={ide.project}
          analyzer={analyzer}
          tasks={ide.tasks}
          files={ide.files}
          teamMembers={teamMembers}
          liveWriters={ide.liveWriters}
          onOpenAssignModal={(uid = '') => {
            setAssignDefaultUser(uid);
            setAssignOpen(true);
          }}
          onWatchWriter={handleWatchWriter}
          onOpenFileInCodeViewer={handleOpenFileInCodeViewer}
          onTaskUpdate={handleTaskUpdate}
          onRefreshAnalytics={scheduleAnalyticsRefresh}
        />
      )}

      {viewMode === 'board' && (
        <KanbanBoardView
          projectId={projectId}
          currentUser={ide.currentUser}
          isWorkspaceAdmin={ide.isWorkspaceAdmin}
          tasks={ide.tasks}
          teamMembers={teamMembers}
          files={ide.files}
          onOpenAssignModal={(uid = '') => {
            setAssignDefaultUser(uid);
            setAssignOpen(true);
          }}
          onTaskUpdate={handleTaskUpdate}
          onDeleteTask={handleDeleteTask}
          onOpenFileInCodeViewer={handleOpenFileInCodeViewer}
        />
      )}

      {viewMode === 'code' && ide.isWorkspaceAdmin && (
        <>
          {focusedReviewTask && (
            <div className={editorStyles.reviewTaskBar}>
              <div className={editorStyles.reviewTaskInfo}>
                <div className={editorStyles.reviewTaskTitleRow}>
                  <Badge variant={focusedReviewTask.column === 'REVIEW' ? 'warning' : 'success'}>
                    {focusedReviewTask.column === 'REVIEW'
                      ? 'REVIEWING SUBMISSION'
                      : focusedReviewTask.column}
                  </Badge>
                  <strong>{focusedReviewTask.title}</strong>
                  <span className="field-hint">
                    by @{focusedReviewTask.assignee?.name || 'Member'} ·{' '}
                    {awardPointsOnApprove ? `+${focusedReviewPts} pts` : '0 pts (no points)'}
                  </span>
                  {pendingReviewTasks.length > 1 && (
                    <select
                      className={editorStyles.miniInput}
                      style={{ width: 'auto' }}
                      aria-label="Switch task in review"
                      value={focusedReviewTask._id}
                      onChange={async (e) => {
                        const nextTask = ide.tasks.find((t) => t._id === e.target.value);
                        if (!nextTask) return;
                        setSearchParams({
                          task: nextTask._id,
                          ...(nextTask.linkedFile ? { file: nextTask.linkedFile } : {}),
                        });
                        if (nextTask.linkedFile) {
                          const f = ide.files.find((x) => x.path === nextTask.linkedFile);
                          if (f) await ide.selectFile(f);
                        }
                      }}
                    >
                      {pendingReviewTasks.map((rt) => (
                        <option key={rt._id} value={rt._id}>
                          Switch: {rt.title} (@{rt.assignee?.name || 'Member'})
                        </option>
                      ))}
                    </select>
                  )}
                </div>

                {(focusedReviewTask.description || focusedReviewTask.submissionNote) && (
                  <div className={editorStyles.reviewTaskMeta}>
                    {focusedReviewTask.description && (
                      <span>Spec: {focusedReviewTask.description}</span>
                    )}
                    {focusedReviewTask.submissionNote && (
                      <div className={editorStyles.reviewTaskProof}>
                        <strong>Candidate submission note:</strong>{' '}
                        {focusedReviewTask.submissionNote}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {focusedReviewTask.column === 'REVIEW' ? (
                <div className={editorStyles.reviewTaskControls}>
                  <input
                    className={editorStyles.reviewFeedbackInput}
                    placeholder="Optional approval / revision note..."
                    value={reviewFeedbackText}
                    onChange={(e) => setReviewFeedbackText(e.target.value)}
                  />
                  <label className={styles.pointToggleLabel}>
                    <input
                      type="checkbox"
                      checked={awardPointsOnApprove}
                      onChange={(e) =>
                        setAwardPtsByTask((prev) => ({
                          ...prev,
                          [focusedReviewTask._id]: e.target.checked,
                        }))
                      }
                    />
                    <span>Award +{focusedReviewPts} pts</span>
                  </label>
                  <Button
                    size="sm"
                    loading={reviewDecisionBusy}
                    onClick={() => handleReviewBarDecision('DONE')}
                  >
                    <Check size={14} /> Approve (
                    {awardPointsOnApprove ? `+${focusedReviewPts} pts` : '0 pts'})
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    loading={reviewDecisionBusy}
                    onClick={() => handleReviewBarDecision('IN_PROGRESS')}
                  >
                    <RotateCcw size={14} /> Request Changes
                  </Button>
                </div>
              ) : (
                <Badge variant="success">
                  <CheckCircle2 size={12} /> Status: {focusedReviewTask.column}
                </Badge>
              )}
            </div>
          )}

          <VsCodeWorkbench
            projectTitle={ide.project?.title}
            files={ide.files}
            activeFile={ide.activeFile}
            activeSnapshots={ide.activeSnapshots}
            onSelectFile={ide.selectFile}
            onCreateFile={ide.handleCreateFile}
            onRenameFile={ide.handleRenameFile}
            onDeleteFile={ide.handleDeleteFile}
            onSaveFile={ide.handleSaveFile}
            onRestoreSnapshot={ide.handleRestoreSnapshot}
            onAddComment={ide.handleAddComment}
            onResolveComment={ide.handleResolveComment}
            draftContent={ide.draftContent}
            onApplyLocalEdit={ide.applyLocalEditorDiff}
            onRequestFileSync={ide.requestFileSync}
            onCursorLineChange={ide.handleCursorLineChange}
            remoteTextListenerRef={ide.remoteTextListenerRef}
            liveWriters={ide.liveWriters}
            followingUserId={ide.followingUserId}
            onToggleFollowUser={(w) =>
              ide.setFollowingUserId((prev) => (prev === w.userId ? null : w.userId))
            }
            liveReviewBanner={ide.liveReviewBanner}
            onDismissBanner={() => ide.setLiveReviewBanner(null)}
            isWorkspaceAdmin={true}
            readOnlyCode={true}
            canPostReview={true}
            socketConnected={ide.socketConnected}
          />
        </>
      )}

      <AssignTaskDialog
        open={assignOpen}
        onOpenChange={setAssignOpen}
        teamMembers={teamMembers}
        files={ide.files}
        defaultAssignee={assignDefaultUser}
        defaultFile={ide.activeFile?.path || ''}
        onCreateTask={handleCreateTask}
      />
    </>
  );
}
