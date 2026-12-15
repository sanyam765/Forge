import { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  Calendar,
  Check,
  CheckCircle2,
  Code2,
  ExternalLink,
  Eye,
  Plus,
  RotateCcw,
  Search,
  Send,
  Trash2,
} from 'lucide-react';
import { Badge, Button, Dialog, DialogContent, Drawer, useToast } from '../../shared/ui';
import styles from './workspace.module.css';

const COLUMNS = [
  { key: 'TODO', label: 'To Do' },
  { key: 'IN_PROGRESS', label: 'In Progress' },
  { key: 'REVIEW', label: 'In Review' },
  { key: 'DONE', label: 'Done (Approved)' },
];

const DIFFICULTY_PTS = { easy: 5, medium: 10, hard: 20 };

export default function KanbanBoardView({
  projectId,
  currentUser,
  isWorkspaceAdmin,
  tasks = [],
  teamMembers = [],
  files = [],
  onOpenAssignModal,
  onTaskUpdate,
  onDeleteTask,
  onOpenFileInCodeViewer,
}) {
  const [search, setSearch] = useState('');
  const [filterAssignee, setFilterAssignee] = useState('all');
  const [filterPriority, setFilterPriority] = useState('all');
  const [draggingId, setDraggingId] = useState(null);
  const [dragOverCol, setDragOverCol] = useState(null);

  const [submitModalTask, setSubmitModalTask] = useState(null);
  const [submissionNote, setSubmissionNote] = useState('');
  const [submitLinkedFile, setSubmitLinkedFile] = useState('');
  const [submittingReview, setSubmittingReview] = useState(false);
  const [awardPtsByTask, setAwardPtsByTask] = useState({});
  const [detailTaskId, setDetailTaskId] = useState(null);
  const [drawerFeedback, setDrawerFeedback] = useState('');
  const { pushToast } = useToast();

  const detailTask = useMemo(
    () => tasks.find((t) => t._id === detailTaskId) || null,
    [tasks, detailTaskId]
  );

  const openDetailDrawer = (task) => {
    setDetailTaskId(task._id);
    setDrawerFeedback(task.reviewFeedback || '');
  };

  const filteredTasks = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tasks.filter((t) => {
      if (
        !isWorkspaceAdmin &&
        String(t.assignee?._id || t.assignee) !== String(currentUser?._id)
      ) {
        return false;
      }
      if (
        q &&
        !t.title.toLowerCase().includes(q) &&
        !(t.description || '').toLowerCase().includes(q)
      ) {
        return false;
      }
      if (
        isWorkspaceAdmin &&
        filterAssignee !== 'all' &&
        String(t.assignee?._id || t.assignee) !== filterAssignee
      ) {
        return false;
      }
      if (filterPriority !== 'all' && (t.priority || 'medium') !== filterPriority) {
        return false;
      }
      return true;
    });
  }, [tasks, search, filterAssignee, filterPriority, isWorkspaceAdmin, currentUser?._id]);

  const openSubmitDialog = (task) => {
    setSubmitModalTask(task);
    setSubmissionNote(task.submissionNote || '');
    setSubmitLinkedFile(task.linkedFile || files[0]?.path || '');
  };

  const handleConfirmSubmitReview = async (e) => {
    e.preventDefault();
    if (!submitModalTask || submittingReview) return;
    setSubmittingReview(true);
    try {
      await onTaskUpdate(submitModalTask, {
        column: 'REVIEW',
        submissionNote: submissionNote.trim() || 'Ready for Lead review.',
        linkedFile: submitLinkedFile || submitModalTask.linkedFile || '',
      });
      setSubmitModalTask(null);
      setSubmissionNote('');
    } finally {
      setSubmittingReview(false);
    }
  };

  const handleDropToCol = async (targetCol) => {
    setDragOverCol(null);
    if (!draggingId) return;
    const task = tasks.find((t) => t._id === draggingId);
    setDraggingId(null);
    if (!task || task.column === targetCol) return;

    if (!isWorkspaceAdmin && targetCol === 'REVIEW') {
      openSubmitDialog(task);
      return;
    }

    const colTasks = tasks
      .filter((t) => t.column === targetCol)
      .sort((a, b) => (a.rank || 0) - (b.rank || 0));
    const lastRank = colTasks[colTasks.length - 1]?.rank || 0;
    await onTaskUpdate(task, { column: targetCol, rank: lastRank + 1000 });
  };

  return (
    <div className={styles.scrollPane}>
      {/* Clear 4-Step Workflow Explainer so both Lead & Candidate understand every stage */}
      <div className={styles.workflowStrip}>
        <div className={styles.workflowStep}>
          <span className={styles.workflowStepNum}>1</span>
          <div>
            <strong>Lead Assigns</strong>
            <span>Sets task scope, target file &amp; point tier</span>
          </div>
        </div>
        <div className={styles.workflowStep}>
          <span className={styles.workflowStepNum}>2</span>
          <div>
            <strong>Contributor Codes</strong>
            <span>Edits in full-screen Monaco + Yjs CRDT</span>
          </div>
        </div>
        <div className={styles.workflowStep}>
          <span className={styles.workflowStepNum}>3</span>
          <div>
            <strong>Submit Proof</strong>
            <span>Writes summary + captures frozen code snapshot</span>
          </div>
        </div>
        <div className={styles.workflowStep}>
          <span className={styles.workflowStepNum}>4</span>
          <div>
            <strong>Lead Verifies</strong>
            <span>Inspects code read-only &amp; approves points</span>
          </div>
        </div>
      </div>

      <div className={styles.filterBar}>
        <div className={styles.searchField}>
          <Search size={15} />
          <input
            className="field-input"
            placeholder="Search tasks..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        {isWorkspaceAdmin && (
          <select
            className={`field-select ${styles.filterSelect}`}
            value={filterAssignee}
            onChange={(e) => setFilterAssignee(e.target.value)}
          >
            <option value="all">All Assignees</option>
            {teamMembers.map((m) => (
              <option key={m.user?._id || m.user} value={String(m.user?._id || m.user)}>
                {m.user?.name || 'Member'}
              </option>
            ))}
          </select>
        )}

        <select
          className={`field-select ${styles.filterSelect}`}
          value={filterPriority}
          onChange={(e) => setFilterPriority(e.target.value)}
        >
          <option value="all">All Priorities</option>
          <option value="urgent">Urgent</option>
          <option value="high">High</option>
          <option value="medium">Medium</option>
          <option value="low">Low</option>
        </select>

        {isWorkspaceAdmin ? (
          <Button size="sm" onClick={() => onOpenAssignModal('')}>
            <Plus size={14} /> Assign Task
          </Button>
        ) : (
          <Button
            as="a"
            href={`/projects/${projectId}/editor`}
            target="_blank"
            rel="noopener noreferrer"
            size="sm"
          >
            <Code2 size={14} /> Open Full-Space Code Editor <ExternalLink size={12} />
          </Button>
        )}
      </div>

      <div className={styles.kanbanGrid}>
        {COLUMNS.map((col) => {
          const colTasks = filteredTasks
            .filter((t) => t.column === col.key)
            .sort((a, b) => {
              if (col.key === 'DONE') {
                const ta = new Date(a.approvedAt || a.updatedAt || 0).getTime();
                const tb = new Date(b.approvedAt || b.updatedAt || 0).getTime();
                return tb - ta;
              }
              return (a.rank || 0) - (b.rank || 0);
            });

          return (
            <div
              key={col.key}
              className={[styles.kanbanCol, dragOverCol === col.key ? styles.kanbanColDrop : '']
                .filter(Boolean)
                .join(' ')}
              onDragOver={(e) => {
                e.preventDefault();
                setDragOverCol(col.key);
              }}
              onDragLeave={() => setDragOverCol(null)}
              onDrop={() => handleDropToCol(col.key)}
            >
              <div className={styles.kanbanColHead}>
                <strong>{col.label}</strong>
                <Badge variant={col.key === 'REVIEW' && colTasks.length > 0 ? 'warning' : 'default'}>
                  {colTasks.length}
                </Badge>
              </div>

              <div className={styles.taskStack}>
                {colTasks.length === 0 && (
                  <p className={styles.emptyColHint}>No tasks</p>
                )}
                {colTasks.map((task) => {
                  const isMine =
                    String(task.assignee?._id || task.assignee) === String(currentUser?._id);
                  const canDrag = isWorkspaceAdmin || (isMine && task.column !== 'DONE');
                  const pts = DIFFICULTY_PTS[task.difficulty] || 10;
                  const shouldAwardPts =
                    awardPtsByTask[task._id] ?? task.awardPoints !== false;

                  return (
                    <motion.article
                      key={task._id}
                      layout
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.2 }}
                      draggable={canDrag}
                      onDragStart={() => setDraggingId(task._id)}
                      onDragEnd={() => {
                        setDraggingId(null);
                        setDragOverCol(null);
                      }}
                      onClick={() => openDetailDrawer(task)}
                      className={[
                        styles.taskCard,
                        styles.taskCardCompact,
                        isMine ? styles.taskMine : '',
                        draggingId === task._id ? styles.taskDragging : '',
                      ]
                        .filter(Boolean)
                        .join(' ')}
                    >
                      <div className={styles.taskTop}>
                        <strong className={styles.taskTitleCompact}>{task.title}</strong>
                        <div className={styles.taskCardTopIcons}>
                          {isWorkspaceAdmin && (
                            <Button
                              size="sm"
                              variant="ghost"
                              aria-label="Delete task"
                              onClick={(e) => {
                                e.stopPropagation();
                                onDeleteTask(task._id);
                              }}
                            >
                              <Trash2 size={13} />
                            </Button>
                          )}
                        </div>
                      </div>

                      <div className={styles.pillRow}>
                        <Badge>{task.priority || 'medium'}</Badge>
                        {isWorkspaceAdmin && (
                          <Badge variant={shouldAwardPts ? 'brass' : 'default'}>
                            {shouldAwardPts ? `+${pts} pts` : '0 pts'}
                          </Badge>
                        )}
                        <Badge>@{task.assignee?.name || 'Unassigned'}</Badge>
                        {task.linkedFile && <Badge>{task.linkedFile}</Badge>}
                        {task.dueDate && (
                          <Badge>
                            <Calendar size={11} />
                            {new Date(task.dueDate).toLocaleDateString()}
                          </Badge>
                        )}
                      </div>

                      {task.column === 'DONE' && (
                        <div className={styles.compactDoneFooter}>
                          <Badge variant="success">
                            <CheckCircle2 size={11} />{' '}
                            {task.approvedBy?.name ? `Approved by ${task.approvedBy.name}` : 'Approved'}
                          </Badge>
                          <span className={styles.compactMetaHint}>Click for notes &amp; details</span>
                        </div>
                      )}

                      {isWorkspaceAdmin && task.column === 'REVIEW' && (
                        <div
                          className={styles.reviewActionsCompact}
                          onClick={(e) => e.stopPropagation()}
                        >
                          <Button
                            size="sm"
                            onClick={async () => {
                              await onTaskUpdate(task, {
                                column: 'DONE',
                                awardPoints: shouldAwardPts,
                                reviewFeedback: task.reviewFeedback || 'Verified & approved by Lead',
                              });
                            }}
                          >
                            <Check size={13} /> Approve ({shouldAwardPts ? `+${pts}` : '0 pts'})
                          </Button>
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => openDetailDrawer(task)}
                          >
                            Review
                          </Button>
                        </div>
                      )}

                      {!isWorkspaceAdmin && isMine && task.column !== 'DONE' && (
                        <div
                          className={styles.taskControls}
                          onClick={(e) => e.stopPropagation()}
                        >
                          {task.column === 'TODO' && (
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={() => onTaskUpdate(task, { column: 'IN_PROGRESS' })}
                            >
                              Start Task
                            </Button>
                          )}
                          {task.column === 'IN_PROGRESS' && (
                            <Button size="sm" onClick={() => openSubmitDialog(task)}>
                              <Send size={13} /> Submit Proof for Review
                            </Button>
                          )}
                          {task.column === 'REVIEW' && (
                            <span className="field-hint">
                              Submitted · Waiting for Lead inspection
                            </span>
                          )}
                        </div>
                      )}
                    </motion.article>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      {/* Task Detail & Review Drawer (keeps Kanban cards compact) */}
      <Drawer
        open={Boolean(detailTask)}
        onOpenChange={(open) => {
          if (!open) setDetailTaskId(null);
        }}
        kicker={detailTask ? COLUMNS.find((c) => c.key === detailTask.column)?.label : 'TASK'}
        title={detailTask?.title || 'Task Details'}
        description={
          detailTask
            ? `Assigned to @${detailTask.assignee?.name || 'Unassigned'} · ${detailTask.difficulty} (${
                detailTask.awardPoints === false
                  ? '0 pts'
                  : `+${DIFFICULTY_PTS[detailTask.difficulty] || 10} pts`
              })`
            : ''
        }
      >
        {detailTask && (
          <>
            {detailTask.description && (
              <div className={styles.drawerSection}>
                <h4 className={styles.drawerSectionTitle}>Task Brief</h4>
                <p className={styles.taskDesc}>{detailTask.description}</p>
              </div>
            )}

            <div className={styles.drawerSection}>
              <h4 className={styles.drawerSectionTitle}>Metadata &amp; Code Link</h4>
              <div className={styles.pillRow}>
                <Badge>{detailTask.priority || 'medium'} priority</Badge>
                {detailTask.dueDate && (
                  <Badge>
                    <Calendar size={11} /> Due {new Date(detailTask.dueDate).toLocaleDateString()}
                  </Badge>
                )}
                {detailTask.approvedBy?.name && (
                  <Badge variant="success">
                    <CheckCircle2 size={11} /> Approved by {detailTask.approvedBy.name}
                  </Badge>
                )}
              </div>

              {detailTask.linkedFile && (
                <div style={{ marginTop: '0.6rem' }}>
                  {isWorkspaceAdmin ? (
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => {
                        const target = files.find((item) => item.path === detailTask.linkedFile) || files[0];
                        setDetailTaskId(null);
                        onOpenFileInCodeViewer?.(target, detailTask._id);
                      }}
                    >
                      <Eye size={13} /> Inspect {detailTask.linkedFile}
                    </Button>
                  ) : (
                    <Button
                      as="a"
                      href={`/projects/${projectId}/editor?file=${encodeURIComponent(
                        detailTask.linkedFile
                      )}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      size="sm"
                      variant="secondary"
                    >
                      Open {detailTask.linkedFile} <ExternalLink size={12} />
                    </Button>
                  )}
                </div>
              )}
            </div>

            {detailTask.submissionNote && (
              <div className={styles.drawerSection}>
                <h4 className={styles.drawerSectionTitle}>Contributor Submission</h4>
                <div className={styles.taskProofNote}>
                  {detailTask.submissionNote}
                  {detailTask.submittedAt && (
                    <div className="field-hint">
                      Submitted {new Date(detailTask.submittedAt).toLocaleString()}
                      {detailTask.submissionSnapshotId ? ' · Snapshot captured' : ''}
                    </div>
                  )}
                </div>
              </div>
            )}

            {detailTask.reviewFeedback && (
              <div className={styles.drawerSection}>
                <h4 className={styles.drawerSectionTitle}>Lead Feedback</h4>
                <div className={styles.taskFeedback}>{detailTask.reviewFeedback}</div>
              </div>
            )}

            {isWorkspaceAdmin && (
              <div className={styles.drawerSection}>
                <h4 className={styles.drawerSectionTitle}>Lead Controls</h4>
                <div className={styles.modalStack}>
                  <div className={styles.formRow2}>
                    <div className="field-group">
                      <label htmlFor="drawer-assignee" className="field-label">
                        Assignee
                      </label>
                      <select
                        id="drawer-assignee"
                        className="field-select"
                        value={detailTask.assignee?._id || detailTask.assignee || ''}
                        onChange={(e) => onTaskUpdate(detailTask, { assignee: e.target.value })}
                      >
                        {teamMembers.map((m) => (
                          <option key={m.user?._id || m.user} value={m.user?._id || m.user}>
                            {m.user?.name || 'Member'}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="field-group">
                      <label htmlFor="drawer-status" className="field-label">
                        Column
                      </label>
                      <select
                        id="drawer-status"
                        className="field-select"
                        value={detailTask.column}
                        onChange={(e) => onTaskUpdate(detailTask, { column: e.target.value })}
                      >
                        {COLUMNS.map((c) => (
                          <option key={c.key} value={c.key}>
                            {c.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {detailTask.column === 'REVIEW' && (() => {
                    const dPts = DIFFICULTY_PTS[detailTask.difficulty] || 10;
                    const drawerAwardPts =
                      awardPtsByTask[detailTask._id] ?? detailTask.awardPoints !== false;
                    return (
                      <>
                        <textarea
                          rows={2}
                          className="field-textarea"
                          placeholder="Optional review feedback for contributor..."
                          value={drawerFeedback}
                          onChange={(e) => setDrawerFeedback(e.target.value)}
                        />
                        <label className={styles.pointToggleLabel}>
                          <input
                            type="checkbox"
                            checked={drawerAwardPts}
                            onChange={(e) =>
                              setAwardPtsByTask((prev) => ({
                                ...prev,
                                [detailTask._id]: e.target.checked,
                              }))
                            }
                          />
                          <span>Award +{dPts} proof points on approval</span>
                        </label>
                        <div className={styles.reviewActions}>
                          <Button
                            size="sm"
                            onClick={async () => {
                              await onTaskUpdate(detailTask, {
                                column: 'DONE',
                                awardPoints: drawerAwardPts,
                                reviewFeedback:
                                  drawerFeedback.trim() || 'Verified & approved by Lead',
                              });
                              pushToast(
                                drawerAwardPts
                                  ? `Approved "${detailTask.title}" (+${dPts} pts)!`
                                  : `Approved "${detailTask.title}" (0 pts).`,
                                'success'
                              );
                            }}
                          >
                            <Check size={13} /> Approve ({drawerAwardPts ? `+${dPts}` : '0 pts'})
                          </Button>
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={async () => {
                              await onTaskUpdate(detailTask, {
                                column: 'IN_PROGRESS',
                                reviewFeedback:
                                  drawerFeedback.trim() ||
                                  'Lead requested revisions — check review notes.',
                              });
                            }}
                          >
                            <RotateCcw size={13} /> Request Changes
                          </Button>
                        </div>
                      </>
                    );
                  })()}

                  <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '0.25rem' }}>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={async () => {
                        const targetId = detailTask._id;
                        setDetailTaskId(null);
                        await onDeleteTask(targetId);
                      }}
                    >
                      <Trash2 size={13} /> Delete Task
                    </Button>
                  </div>
                </div>
              </div>
            )}
          </>
        )}
      </Drawer>

      {/* Candidate Submission Proof Modal */}
      <Dialog
        open={Boolean(submitModalTask)}
        onOpenChange={(open) => {
          if (!open) setSubmitModalTask(null);
        }}
      >
        <DialogContent
          kicker="SUBMIT COMPLETED TASK"
          title={submitModalTask ? `Submit "${submitModalTask.title}"` : 'Submit Task'}
          description="Attach a quick completion summary. Forge automatically snapshots the target file so your Lead can inspect exact code proof."
        >
          <form onSubmit={handleConfirmSubmitReview} className={styles.modalStack}>
            <div className="field-group">
              <label htmlFor="submit-linked-file" className="field-label">
                File Containing Your Changes
              </label>
              <select
                id="submit-linked-file"
                className="field-select"
                value={submitLinkedFile}
                onChange={(e) => setSubmitLinkedFile(e.target.value)}
              >
                <option value="">No specific file</option>
                {files.map((f) => (
                  <option key={f._id} value={f.path}>
                    {f.path}
                  </option>
                ))}
              </select>
            </div>

            <div className="field-group">
              <label htmlFor="submit-proof-note" className="field-label">
                What did you implement or fix?
              </label>
              <textarea
                id="submit-proof-note"
                rows={3}
                className="field-textarea"
                placeholder="e.g. Implemented parser error handling, added edge tests in solver.cpp..."
                value={submissionNote}
                onChange={(e) => setSubmissionNote(e.target.value)}
                required
              />
            </div>

            <div className={styles.formRow2}>
              <Button type="submit" loading={submittingReview} block>
                <Send size={14} /> Submit for Lead Review
              </Button>
              <Button type="button" variant="ghost" block onClick={() => setSubmitModalTask(null)}>
                Cancel
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
