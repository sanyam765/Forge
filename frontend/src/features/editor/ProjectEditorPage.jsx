import { useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Code2,
  Crown,
  Play,
  Radio,
  Send,
  X,
} from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { workspaceApi } from '../../shared/api/client';
import { queryKeys } from '../../shared/api/queryKeys';
import { Badge, Button, Dialog, DialogContent, Skeleton, useToast } from '../../shared/ui';
import { useProjectIdeSession } from './useProjectIdeSession';
import VsCodeWorkbench from './VsCodeWorkbench';
import styles from './editor.module.css';

export default function ProjectEditorPage() {
  const { id: projectId } = useParams();
  const [searchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const { pushToast } = useToast();
  const initialFilePath = searchParams.get('file') || '';

  const ide = useProjectIdeSession(projectId, { initialFilePath });

  const [submitTask, setSubmitTask] = useState(null);
  const [submitNote, setSubmitNote] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (ide.loading) {
    return (
      <div style={{ padding: '1.5rem' }}>
        <Skeleton height="80vh" />
      </div>
    );
  }

  const myOpenTasks = ide.tasks.filter(
    (t) =>
      !ide.isWorkspaceAdmin &&
      String(t.assignee?._id || t.assignee) === String(ide.currentUser?._id) &&
      t.column !== 'DONE'
  );

  const handleQuickTaskStatus = async (task, updates) => {
    try {
      const res = await workspaceApi.updateTask(projectId, task._id, {
        ...updates,
        version: task.version,
      });
      if (res.success && res.task) {
        ide.setTasks((prev) => prev.map((t) => (t._id === res.task._id ? res.task : t)));
        queryClient.invalidateQueries({ queryKey: queryKeys.projectTasks(projectId) });
        pushToast(
          updates.column === 'REVIEW'
            ? `Submitted "${task.title}" with snapshot for Lead review!`
            : `Updated "${task.title}".`,
          'success'
        );
      }
    } catch (err) {
      pushToast(err.message || 'Could not update task.', 'error');
    }
  };

  const handleSubmitFromEditor = async (e) => {
    e.preventDefault();
    if (!submitTask || submitting) return;
    setSubmitting(true);
    try {
      // Flush active editor code to DB before capturing backend submission snapshot
      if (ide.activeFile?._id) {
        await ide.handleSaveFile(ide.activeFile._id, ide.draftContent, false);
      }
      await handleQuickTaskStatus(submitTask, {
        column: 'REVIEW',
        submissionNote: submitNote.trim() || 'Completed implementation in editor.',
        linkedFile: submitTask.linkedFile || ide.activeFile?.path || '',
      });
      setSubmitTask(null);
      setSubmitNote('');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <header className={styles.ideTabTopbar}>
        <div className={styles.ideTabLeft}>
          <Button
            as={Link}
            to={ide.isWorkspaceAdmin ? `/projects/${projectId}/control` : `/projects/${projectId}/board`}
            size="sm"
            variant="secondary"
          >
            <ArrowLeft size={14} /> Workspace
          </Button>
          <span className={styles.ideTabTitle}>{ide.project?.title || 'Project'}</span>
          <Badge variant={ide.isWorkspaceAdmin ? 'brass' : 'accent'}>
            {ide.isWorkspaceAdmin ? (
              <>
                <Crown size={11} /> ADMIN READ-ONLY VIEW
              </>
            ) : (
              <>
                <Code2 size={11} /> FULL-SPACE CODE EDITOR
              </>
            )}
          </Badge>
        </div>

        <div className={styles.ideTabRight}>
          <Badge variant={ide.socketConnected ? 'success' : 'warning'}>
            <Radio size={11} />
            {ide.socketConnected ? 'LIVE YJS + SOCKET SYNC' : 'CONNECTING...'}
          </Badge>
          {ide.isWorkspaceAdmin && (
            <Button as={Link} to={`/projects/${projectId}/code`} size="sm" variant="secondary">
              View Inside Workspace
            </Button>
          )}
        </div>
      </header>

      {!ide.isWorkspaceAdmin && myOpenTasks.length > 0 && (
        <div className={styles.candidateTaskStrip}>
          <span className="field-hint">MY TASKS:</span>
          {myOpenTasks.map((task) => {
            const matchesCurrent = task.linkedFile && task.linkedFile === ide.activeFile?.path;
            return (
              <div
                key={task._id}
                className={[
                  styles.candidateTaskChip,
                  matchesCurrent ? styles.candidateTaskChipMatch : '',
                ]
                  .filter(Boolean)
                  .join(' ')}
              >
                <button
                  type="button"
                  className={styles.miniBtn}
                  onClick={() => {
                    if (task.linkedFile) {
                      const f = ide.files.find((x) => x.path === task.linkedFile);
                      if (f) ide.selectFile(f);
                    }
                  }}
                >
                  <strong>{task.title}</strong>
                  {task.linkedFile && <span>({task.linkedFile})</span>}
                </button>
                {task.column === 'TODO' && (
                  <button
                    type="button"
                    className={styles.miniBtn}
                    onClick={() => handleQuickTaskStatus(task, { column: 'IN_PROGRESS' })}
                  >
                    <Play size={11} /> Start
                  </button>
                )}
                {task.column === 'IN_PROGRESS' && (
                  <Button
                    size="sm"
                    onClick={() => {
                      setSubmitTask(task);
                      setSubmitNote(task.submissionNote || '');
                    }}
                  >
                    <Send size={11} /> Submit Review
                  </Button>
                )}
                {task.column === 'REVIEW' && <Badge variant="warning">IN REVIEW</Badge>}
              </div>
            );
          })}
        </div>
      )}

      {ide.notice && (
        <div className="banner-notice is-success" role="status">
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
            <CheckCircle2 size={15} /> {ide.notice}
          </span>
        </div>
      )}
      {ide.error && (
        <div className="banner-notice is-error" role="alert">
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
            <AlertTriangle size={15} /> {ide.error}
          </span>
          <button type="button" onClick={() => ide.setError('')} className={styles.iconBtn}>
            <X size={14} />
          </button>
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
        isWorkspaceAdmin={ide.isWorkspaceAdmin}
        readOnlyCode={ide.isWorkspaceAdmin}
        canPostReview={true}
        socketConnected={ide.socketConnected}
      />

      <Dialog
        open={Boolean(submitTask)}
        onOpenChange={(open) => {
          if (!open) setSubmitTask(null);
        }}
      >
        <DialogContent
          kicker="SUBMIT FROM CODE EDITOR"
          title={submitTask ? `Submit "${submitTask.title}"` : 'Submit Review'}
          description="Your active code is saved automatically and captured as a review snapshot for your Lead."
        >
          <form onSubmit={handleSubmitFromEditor} className={styles.modalStack}>
            <textarea
              rows={3}
              className="field-textarea"
              placeholder="Summarize what you finished..."
              value={submitNote}
              onChange={(e) => setSubmitNote(e.target.value)}
              required
            />
            <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.75rem' }}>
              <Button type="submit" loading={submitting}>
                <Send size={14} /> Save &amp; Submit for Review
              </Button>
              <Button type="button" variant="ghost" onClick={() => setSubmitTask(null)}>
                Cancel
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
