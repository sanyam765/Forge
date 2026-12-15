import { useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import { Button, Dialog, DialogContent } from '../../shared/ui';
import styles from './workspace.module.css';

export default function AssignTaskDialog({
  open,
  onOpenChange,
  teamMembers = [],
  files = [],
  defaultAssignee = '',
  defaultFile = '',
  onCreateTask,
}) {
  const [form, setForm] = useState({
    title: '',
    description: '',
    assignee: defaultAssignee,
    priority: 'medium',
    difficulty: 'medium',
    awardPoints: true,
    linkedFile: defaultFile,
    dueDate: '',
  });
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (open) {
      setForm({
        title: '',
        description: '',
        assignee: defaultAssignee || teamMembers[0]?.user?._id || '',
        priority: 'medium',
        difficulty: 'medium',
        awardPoints: true,
        linkedFile: defaultFile || files[0]?.path || '',
        dueDate: '',
      });
    }
  }, [open, defaultAssignee, defaultFile, teamMembers, files]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.title.trim()) return;
    setSubmitting(true);
    try {
      const ok = await onCreateTask({
        title: form.title.trim(),
        description: form.description.trim(),
        assignee: form.assignee,
        priority: form.priority,
        difficulty: form.difficulty,
        awardPoints: form.awardPoints,
        linkedFile: form.linkedFile.trim(),
        dueDate: form.dueDate || undefined,
      });
      if (ok) onOpenChange(false);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        kicker="LEAD TASK ASSIGNMENT"
        title="Assign Task to Team Member"
        description="Link a workspace file so contributors can jump directly from their board to the editor."
      >
        <form onSubmit={handleSubmit} className={styles.modalStack}>
          <div className="field-group">
            <label htmlFor="assign-member" className="field-label">
              Assign To
            </label>
            <select
              id="assign-member"
              className="field-select"
              value={form.assignee}
              onChange={(e) => setForm((p) => ({ ...p, assignee: e.target.value }))}
              required
            >
              {teamMembers.map((m) => (
                <option key={m.user?._id || m.user} value={m.user?._id || m.user}>
                  {m.user?.name || 'Member'} ({m.role})
                </option>
              ))}
            </select>
          </div>

          <div className="field-group">
            <label htmlFor="assign-title" className="field-label">
              Task Title
            </label>
            <input
              id="assign-title"
              className="field-input"
              placeholder="e.g. Implement JWT refresh interceptor"
              value={form.title}
              onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))}
              required
            />
          </div>

          <div className="field-group">
            <label htmlFor="assign-desc" className="field-label">
              Acceptance Notes
            </label>
            <textarea
              id="assign-desc"
              rows={3}
              className="field-textarea"
              placeholder="Describe expected edge cases or files to modify..."
              value={form.description}
              onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
            />
          </div>

          <div className={styles.formRow2}>
            <div className="field-group">
              <label htmlFor="assign-priority" className="field-label">
                Priority
              </label>
              <select
                id="assign-priority"
                className="field-select"
                value={form.priority}
                onChange={(e) => setForm((p) => ({ ...p, priority: e.target.value }))}
              >
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
                <option value="urgent">Urgent</option>
              </select>
            </div>
            <div className="field-group">
              <label htmlFor="assign-difficulty" className="field-label">
                Difficulty &amp; Points
              </label>
              <select
                id="assign-difficulty"
                className="field-select"
                value={form.difficulty}
                onChange={(e) => setForm((p) => ({ ...p, difficulty: e.target.value }))}
              >
                <option value="easy">Easy (+5 pts)</option>
                <option value="medium">Medium (+10 pts)</option>
                <option value="hard">Hard (+20 pts)</option>
              </select>
            </div>
          </div>

          <label className={styles.pointToggleLabel}>
            <input
              type="checkbox"
              checked={form.awardPoints}
              onChange={(e) => setForm((p) => ({ ...p, awardPoints: e.target.checked }))}
            />
            <span>
              <strong>Award proof points on approval</strong>{' '}
              <span className="field-hint">
                {form.awardPoints
                  ? '(Contributor earns points when approved)'
                  : '(0 pts — Proof Receipt only, no points awarded)'}
              </span>
            </span>
          </label>

          <div className={styles.formRow2}>
            <div className="field-group">
              <label htmlFor="assign-file" className="field-label">
                Target Workspace File
              </label>
              <select
                id="assign-file"
                className="field-select"
                value={form.linkedFile}
                onChange={(e) => setForm((p) => ({ ...p, linkedFile: e.target.value }))}
              >
                <option value="">None</option>
                {files.map((f) => (
                  <option key={f._id} value={f.path}>
                    {f.path}
                  </option>
                ))}
              </select>
            </div>
            <div className="field-group">
              <label htmlFor="assign-due" className="field-label">
                Due Date (Optional)
              </label>
              <input
                id="assign-due"
                type="date"
                className="field-input"
                value={form.dueDate}
                onChange={(e) => setForm((p) => ({ ...p, dueDate: e.target.value }))}
              />
            </div>
          </div>

          <div className={styles.formRow2} style={{ marginTop: '0.5rem' }}>
            <Button type="submit" loading={submitting} block>
              <Plus size={15} /> Assign Task
            </Button>
            <Button variant="ghost" block onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
