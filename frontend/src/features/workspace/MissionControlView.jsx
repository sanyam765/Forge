import { useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Check,
  CheckCircle2,
  Eye,
  GitBranch,
  Plus,
  RefreshCw,
  RotateCcw,
  UserCheck,
  UserMinus,
  Users,
} from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { teamsApi, workspaceApi } from '../../shared/api/client';
import { queryKeys } from '../../shared/api/queryKeys';
import { Badge, Button, useToast } from '../../shared/ui';
import styles from './workspace.module.css';

export default function MissionControlView({
  projectId,
  project,
  analyzer,
  tasks = [],
  files = [],
  teamMembers = [],
  liveWriters = {},
  onOpenAssignModal,
  onWatchWriter,
  onOpenFileInCodeViewer,
  onTaskUpdate,
  onRefreshAnalytics,
}) {
  const { pushToast } = useToast();
  const queryClient = useQueryClient();
  const [githubUrl, setGithubUrl] = useState(
    () => project?.githubRepoUrl || analyzer?.githubRepoUrl || ''
  );
  const [githubCommits, setGithubCommits] = useState([]);
  const [syncingGithub, setSyncingGithub] = useState(false);
  const [feedbackByTask, setFeedbackByTask] = useState({});
  const [awardPtsByTask, setAwardPtsByTask] = useState({});

  const pendingReviews = tasks.filter((t) => t.column === 'REVIEW');
  const liveWriterCount = Object.keys(liveWriters).length;

  const handleGithubSync = async (e) => {
    e.preventDefault();
    if (!githubUrl.trim()) return;
    try {
      setSyncingGithub(true);
      const res = await workspaceApi.syncGithub(projectId, githubUrl.trim());
      if (res.success) {
        setGithubCommits(res.commits || []);
        pushToast(`Synced ${res.commits?.length || 0} commits from GitHub.`, 'success');
        onRefreshAnalytics?.();
      }
    } catch (err) {
      pushToast(err.message || 'Could not sync GitHub commits.', 'error');
    } finally {
      setSyncingGithub(false);
    }
  };

  return (
    <div className={styles.scrollPane}>
      <div className={styles.kpiGrid}>
        <div className={styles.kpiCard}>
          <span>TEAM HEALTH SCORE</span>
          <strong>{analyzer?.teamHealthScore ?? 100} / 100</strong>
          <small>
            {analyzer?.doneTasks || 0} of {analyzer?.totalTasks || 0} tasks approved
          </small>
        </div>
        <div className={styles.kpiCard}>
          <span>AWAITING YOUR REVIEW</span>
          <strong>{pendingReviews.length}</strong>
          <small>Submitted tasks needing Lead sign-off</small>
        </div>
        <div className={styles.kpiCard}>
          <span>WRITING LIVE RIGHT NOW</span>
          <strong>{liveWriterCount}</strong>
          <small>Active teammates in Yjs + Monaco</small>
        </div>
        <div className={styles.kpiCard}>
          <span>ROSTER CAPACITY</span>
          <strong>
            {teamMembers.length} / {project?.maxTeamSize || 10}
          </strong>
          <small>{project?.organization ? 'Organization Project' : 'Project Team'}</small>
        </div>
      </div>

      {analyzer?.alerts?.length > 0 && (
        <div className={styles.alertsBox}>
          <span className={styles.alertsHead}>
            <AlertTriangle size={15} /> Bus-Factor, Inactivity &amp; Trial Alerts
          </span>
          {analyzer.alerts.map((a, idx) => (
            <div key={idx} className={styles.alertRow}>
              {a.message}
            </div>
          ))}
        </div>
      )}

      <div className={styles.controlGrid}>
        <section className={styles.panel}>
          <div className={styles.panelHead}>
            <div>
              <h2>
                <Users size={17} /> Team Roster &amp; Assignment
              </h2>
              <p>Assign tasks, manage 7-day trials, or watch live typing.</p>
            </div>
            <Button size="sm" variant="secondary" onClick={() => onOpenAssignModal('')}>
              <Plus size={14} /> New Task
            </Button>
          </div>

          <div className={styles.memberList}>
            {teamMembers.map((m) => {
              const u = m.user || {};
              const uid = String(u._id || m.user);
              const stats = analyzer?.memberStats?.find((s) => s.userId === uid);
              const live = liveWriters[uid] || null;
              const isSelfLead = String(project?.creator?._id || project?.creator) === uid;

              return (
                <article key={uid} className={styles.memberCard}>
                  <div className={styles.memberId}>
                    <span className={styles.avatar}>{(u.name || 'M').charAt(0).toUpperCase()}</span>
                    <div>
                      <div className={styles.memberNameRow}>
                        <strong>{u.name || 'Member'}</strong>
                        {isSelfLead && <Badge variant="brass">LEAD</Badge>}
                        {m.membershipStatus === 'TRIAL' && (
                          <Badge variant="warning">7-DAY TRIAL</Badge>
                        )}
                        {live && <Badge variant="success">TYPING LN {live.cursorLine}</Badge>}
                      </div>
                      <small className={styles.memberStats}>
                        {m.role} · {stats?.points || 0} pts · {stats?.codeEdits || 0} edits ·{' '}
                        {stats?.tasksDone || 0}/{stats?.tasksAssigned || 0} done
                      </small>
                    </div>
                  </div>

                  <div className={styles.memberActions}>
                    <Button size="sm" onClick={() => onOpenAssignModal(uid)}>
                      <Plus size={13} /> Assign
                    </Button>
                    {live && (
                      <Button size="sm" variant="secondary" onClick={() => onWatchWriter(live)}>
                        <Eye size={13} /> Watch Live
                      </Button>
                    )}
                    {!isSelfLead && m.membershipStatus === 'TRIAL' && (
                      <>
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={async () => {
                            try {
                              await teamsApi.manageTrial(projectId, uid, 'confirm');
                              pushToast(`Confirmed ${u.name} as permanent member.`, 'success');
                              queryClient.invalidateQueries({ queryKey: queryKeys.project(projectId) });
                              onRefreshAnalytics?.();
                            } catch (err) {
                              pushToast(err.message || 'Could not confirm member.', 'error');
                            }
                          }}
                        >
                          <UserCheck size={13} /> Confirm
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={async () => {
                            try {
                              await teamsApi.manageTrial(projectId, uid, 'extend');
                              pushToast(`Extended ${u.name}'s trial by 7 days.`, 'info');
                              queryClient.invalidateQueries({ queryKey: queryKeys.project(projectId) });
                              onRefreshAnalytics?.();
                            } catch (err) {
                              pushToast(err.message || 'Could not extend trial.', 'error');
                            }
                          }}
                        >
                          +7d
                        </Button>
                      </>
                    )}
                    {!isSelfLead && (
                      <Button
                        size="sm"
                        variant="ghost"
                        aria-label={`Remove ${u.name}`}
                        onClick={async () => {
                          if (!window.confirm(`Remove ${u.name} from the team?`)) return;
                          try {
                            await teamsApi.removeMember(projectId, uid);
                            pushToast(`Removed ${u.name} from team.`, 'info');
                            queryClient.invalidateQueries({ queryKey: queryKeys.project(projectId) });
                            onRefreshAnalytics?.();
                          } catch (err) {
                            pushToast(err.message || 'Could not remove member.', 'error');
                          }
                        }}
                      >
                        <UserMinus size={13} />
                      </Button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>

          <div className={styles.subBox}>
            <h3>
              <GitBranch size={15} /> Link GitHub Repo &amp; Sync Commits
            </h3>
            <form onSubmit={handleGithubSync} className={styles.githubForm}>
              <input
                className="field-input"
                style={{ flex: 1, minWidth: 200 }}
                placeholder="https://github.com/owner/repo"
                value={githubUrl}
                onChange={(e) => setGithubUrl(e.target.value)}
              />
              <Button type="submit" size="sm" variant="secondary" loading={syncingGithub}>
                <RefreshCw size={13} /> Sync Commits
              </Button>
            </form>
            {githubCommits.length > 0 && (
              <ul className={styles.commitList}>
                {githubCommits.slice(0, 5).map((c) => (
                  <li key={c.sha}>
                    <code>{c.sha}</code> <strong>{c.author}</strong>: {c.message}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>

        <section className={styles.panel}>
          <div className={styles.panelHead}>
            <div>
              <h2>
                <CheckCircle2 size={17} /> Review &amp; Approval Queue
              </h2>
              <p>
                Verify submitted code snapshots &amp; contributor notes before approving points.
              </p>
            </div>
          </div>

          {pendingReviews.length === 0 ? (
            <p className="field-hint">
              No tasks are waiting in In Review right now. Contributors submit proof from My Tasks
              or their Code Editor tab.
            </p>
          ) : (
            <div className={styles.reviewQueueList}>
              {pendingReviews.map((task) => {
              const pts =
                task.difficulty === 'hard' ? 20 : task.difficulty === 'easy' ? 5 : 10;
              const shouldAwardPts =
                awardPtsByTask[task._id] ?? task.awardPoints !== false;
              return (
                <div key={task._id} className={styles.reviewCard}>
                  <div className={styles.reviewTop}>
                    <strong>{task.title}</strong>
                    <Badge variant={shouldAwardPts ? 'warning' : 'default'}>
                      {(task.priority || 'medium').toUpperCase()} ·{' '}
                      {shouldAwardPts ? `+${pts} PTS` : '0 PTS (NO POINTS)'}
                    </Badge>
                  </div>
                  <small className="field-hint">
                    Assigned to <strong>{task.assignee?.name || 'Member'}</strong> ·{' '}
                    {task.difficulty}
                    {task.linkedFile && ` · ${task.linkedFile}`}
                    {task.submittedAt &&
                      ` · Submitted ${new Date(task.submittedAt).toLocaleString()}`}
                  </small>
                  {task.description && <p className={styles.taskDesc}>{task.description}</p>}
                  {task.submissionNote && (
                    <div className={styles.taskProofNote}>
                      <strong>Submitted note:</strong> {task.submissionNote}
                    </div>
                  )}
                  <input
                    className="field-input"
                    placeholder="Optional review feedback for contributor..."
                    value={feedbackByTask[task._id] || ''}
                    onChange={(e) =>
                      setFeedbackByTask((prev) => ({ ...prev, [task._id]: e.target.value }))
                    }
                  />
                  <div className={styles.reviewActions}>
                    <label className={styles.pointToggleLabel}>
                      <input
                        type="checkbox"
                        checked={shouldAwardPts}
                        onChange={(e) =>
                          setAwardPtsByTask((prev) => ({
                            ...prev,
                            [task._id]: e.target.checked,
                          }))
                        }
                      />
                      <span>Award +{pts} pts</span>
                    </label>
                    <Button
                      size="sm"
                      onClick={async () => {
                        await onTaskUpdate(task, {
                          column: 'DONE',
                          awardPoints: shouldAwardPts,
                          reviewFeedback: feedbackByTask[task._id] || 'Approved by Lead',
                        });
                      }}
                    >
                      <Check size={14} /> Approve ({shouldAwardPts ? `+${pts} pts` : '0 pts'})
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() =>
                        onTaskUpdate(task, {
                          column: 'IN_PROGRESS',
                          reviewFeedback:
                            feedbackByTask[task._id] ||
                            'Lead requested changes—check review comments.',
                        })
                      }
                    >
                      <RotateCcw size={14} /> Request Changes
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        const target =
                          files.find((item) => item.path === task.linkedFile) || files[0];
                        onOpenFileInCodeViewer?.(target, task._id);
                      }}
                    >
                      <Eye size={14} /> Inspect Code &amp; Review
                    </Button>
                  </div>
                </div>
              );
              })}
            </div>
          )}

          <div className={styles.subBox}>
            <h3>
              <Activity size={15} /> Async Standup Digest (24h)
            </h3>
            {analyzer?.standupDigest?.length ? (
              <ul className={styles.commitList}>
                {analyzer.standupDigest.map((d, i) => (
                  <li key={i}>
                    <strong>{d.user}</strong> — {d.summary}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="field-hint">No workspace activity logged in the last 24 hours yet.</p>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
