import { useState } from 'react';
import { ArrowUpRight, Hammer, Pencil, Plus, Save, Trash2, Users } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../../app/providers/AuthProvider';
import { projectsApi } from '../../shared/api/client';
import { useMyProjectsQuery } from '../../shared/api/queries';
import { queryKeys } from '../../shared/api/queryKeys';
import {
  Badge,
  Button,
  Dialog,
  DialogContent,
  EmptyState,
  FormInput,
  Skeleton,
  useToast,
} from '../../shared/ui';
import styles from './projects.module.css';

export default function MyProjectsPage() {
  const { user: currentUser } = useAuth();
  const { pushToast } = useToast();
  const queryClient = useQueryClient();

  const { data: res, isLoading, error } = useMyProjectsQuery(Boolean(currentUser?._id));
  const projects = res?.projects || [];

  const [busyId, setBusyId] = useState(null);
  const [editingProject, setEditingProject] = useState(null);
  const [editForm, setEditForm] = useState({
    title: '',
    description: '',
    maxTeamSize: 4,
    skillsText: '',
  });
  const [savingEdit, setSavingEdit] = useState(false);

  if (!isLoading && projects.length === 0) {
    return (
      <div className={styles.pageWrap}>
        <EmptyState
          icon={Hammer}
          title="You have not launched any projects yet"
          description="Any Forge member can launch a project to assemble a team, review submissions, and issue Proof Receipts."
          actions={
            <Button as={Link} to="/app/projects/new">
              <Plus size={15} /> Create First Project
            </Button>
          }
        />
      </div>
    );
  }

  const handleStatusChange = async (projectId, nextStatus) => {
    try {
      setBusyId(projectId);
      const upd = await projectsApi.update(projectId, { status: nextStatus });
      if (upd.success) {
        pushToast(`Project status set to ${nextStatus.toUpperCase()}.`, 'success');
        queryClient.invalidateQueries({ queryKey: queryKeys.myProjects });
      }
    } catch (err) {
      pushToast(err.message || 'Could not update status.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (projectId, title) => {
    if (!window.confirm(`Delete "${title}" permanently?`)) return;
    try {
      setBusyId(projectId);
      const del = await projectsApi.delete(projectId);
      if (del.success) {
        pushToast(`Deleted "${title}".`, 'info');
        queryClient.invalidateQueries({ queryKey: queryKeys.myProjects });
      }
    } catch (err) {
      pushToast(err.message || 'Could not delete project.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const openEdit = (p) => {
    setEditingProject(p);
    setEditForm({
      title: p.title || '',
      description: p.description || '',
      maxTeamSize: p.maxTeamSize || 4,
      skillsText: (p.requiredSkills || []).join(', '),
    });
  };

  const handleSaveEdit = async (e) => {
    e.preventDefault();
    if (!editingProject) return;
    try {
      setSavingEdit(true);
      const resUpd = await projectsApi.update(editingProject._id, {
        title: editForm.title.trim(),
        description: editForm.description.trim(),
        maxTeamSize: Number(editForm.maxTeamSize),
        requiredSkills: editForm.skillsText
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
      });
      if (resUpd.success) {
        pushToast('Project updated.', 'success');
        setEditingProject(null);
        queryClient.invalidateQueries({ queryKey: queryKeys.myProjects });
      }
    } catch (err) {
      pushToast(err.message || 'Failed to update project.', 'error');
    } finally {
      setSavingEdit(false);
    }
  };

  return (
    <div className={styles.pageWrap}>
      <header className={styles.pageIntro}>
        <div>
          <span className="eyebrow">
            <i className="eyebrow-dot" /> PROJECT CREATOR CONSOLE
          </span>
          <h1>Led Projects</h1>
          <p>Review incoming applicants, adjust status, or enter each project&apos;s Mission Control.</p>
        </div>
        <Button as={Link} to="/app/projects/new" size="sm">
          <Plus size={14} /> New Project
        </Button>
      </header>

      {error && <div className="banner-notice is-error">{error.message}</div>}

      {isLoading ? (
        <div className={styles.recordList}>
          <Skeleton height={160} />
          <Skeleton height={160} />
        </div>
      ) : projects.length === 0 ? (
        <EmptyState
          icon={Hammer}
          title="No led projects yet"
          description="Publish a brief to start recruiting collaborators."
          actions={
            <Button as={Link} to="/app/projects/new">
              <Plus size={15} /> Create Project
            </Button>
          }
        />
      ) : (
        <div className={styles.recordList}>
          {projects.map((p) => {
            const pendingCount = p.pendingApplicationsCount || 0;
            return (
              <article key={p._id} className={styles.recordCard}>
                <div className={styles.recordMain}>
                  <div className={styles.pillRow}>
                    <Badge>{p.category}</Badge>
                    <Badge
                      variant={
                        p.status === 'open'
                          ? 'success'
                          : p.status === 'in-progress'
                          ? 'warning'
                          : 'default'
                      }
                    >
                      {p.status.toUpperCase()}
                    </Badge>
                    <Badge>
                      {p.currentTeamSize || 1} / {p.maxTeamSize} seats
                    </Badge>
                  </div>
                  <h2>
                    <Link to={`/projects/${p._id}/overview`}>{p.title}</Link>
                  </h2>
                  <p className={styles.proseBody}>{p.description}</p>
                  <div className={styles.pillRow}>
                    {(p.requiredSkills || []).map((s) => (
                      <Badge key={s} variant="skill">
                        {s}
                      </Badge>
                    ))}
                  </div>
                </div>

                <div className={styles.recordSide}>
                  <div className={styles.recordActions}>
                    <Button
                      as={Link}
                      to={`/projects/${p._id}/applicants`}
                      size="sm"
                      variant={pendingCount > 0 ? 'primary' : 'secondary'}
                    >
                      <Users size={14} /> Applicants {pendingCount > 0 ? `(${pendingCount})` : ''}
                    </Button>
                    <Button as={Link} to={`/projects/${p._id}/control`} size="sm" variant="secondary">
                      Mission Control <ArrowUpRight size={13} />
                    </Button>
                  </div>

                  <div className={styles.recordActions}>
                    <select
                      className="field-select"
                      value={p.status}
                      disabled={busyId === p._id}
                      onChange={(e) => handleStatusChange(p._id, e.target.value)}
                    >
                      <option value="open">Open</option>
                      <option value="in-progress">In Progress</option>
                      <option value="completed">Completed</option>
                    </select>
                    <Button size="sm" variant="ghost" onClick={() => openEdit(p)}>
                      <Pencil size={13} /> Edit
                    </Button>
                    <Button
                      size="sm"
                      variant="danger"
                      disabled={busyId === p._id}
                      onClick={() => handleDelete(p._id, p.title)}
                    >
                      <Trash2 size={13} />
                    </Button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      <Dialog open={Boolean(editingProject)} onOpenChange={(o) => !o && setEditingProject(null)}>
        <DialogContent kicker="EDIT PROJECT" title="Update Project Brief">
          <form onSubmit={handleSaveEdit} className={styles.modalForm}>
            <FormInput
              label="Title"
              id="edit-title"
              value={editForm.title}
              onChange={(e) => setEditForm((p) => ({ ...p, title: e.target.value }))}
              required
            />
            <div className="field-group">
              <label htmlFor="edit-desc" className="field-label">
                Description
              </label>
              <textarea
                id="edit-desc"
                rows={4}
                className="field-textarea"
                value={editForm.description}
                onChange={(e) => setEditForm((p) => ({ ...p, description: e.target.value }))}
              />
            </div>
            <div className={styles.formRow2}>
              <div className="field-group">
                <label htmlFor="edit-cap" className="field-label">
                  Team Cap (2–400)
                </label>
                <input
                  id="edit-cap"
                  type="number"
                  min={2}
                  max={400}
                  className="field-input"
                  value={editForm.maxTeamSize}
                  onChange={(e) => setEditForm((p) => ({ ...p, maxTeamSize: e.target.value }))}
                />
              </div>
              <FormInput
                label="Skills (comma-separated)"
                id="edit-skills"
                value={editForm.skillsText}
                onChange={(e) => setEditForm((p) => ({ ...p, skillsText: e.target.value }))}
              />
            </div>
            <Button type="submit" loading={savingEdit} block>
              <Save size={14} /> Save Changes
            </Button>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
