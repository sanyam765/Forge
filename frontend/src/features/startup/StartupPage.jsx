import { useState } from 'react';
import { motion } from 'motion/react';
import { Building2, Plus, ShieldCheck, Users } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../../app/providers/AuthProvider';
import { authApi, startupApi } from '../../shared/api/client';
import {
  useHiringTemplatesQuery,
  useStartupDashboardQuery,
  useTalentPoolQuery,
} from '../../shared/api/queries';
import { queryKeys } from '../../shared/api/queryKeys';
import { Badge, Button, FormInput, Skeleton, useToast } from '../../shared/ui';
import styles from './startup.module.css';

export default function StartupPage() {
  const { user: currentUser, setUser } = useAuth();
  const { pushToast } = useToast();
  const queryClient = useQueryClient();

  const { data, isLoading, error } = useStartupDashboardQuery(Boolean(currentUser?._id));
  const { data: templatesRes } = useHiringTemplatesQuery(Boolean(currentUser?._id));
  const [poolSkillFilter, setPoolSkillFilter] = useState('');
  const [poolMinPts, setPoolMinPts] = useState(0);
  const { data: talentRes } = useTalentPoolQuery(
    { skill: poolSkillFilter, minPoints: poolMinPts },
    Boolean(data?.hasOrganization || currentUser?.role === 'admin' || currentUser?.isLeadOrAdmin)
  );
  const blueprints = templatesRes?.templates || [];
  const talentPool = talentRes?.talent || [];

  const [newOrgName, setNewOrgName] = useState('');
  const [creatingOrg, setCreatingOrg] = useState(false);
  const [memberEmail, setMemberEmail] = useState('');
  const [memberRole, setMemberRole] = useState('MEMBER');
  const [memberDept, setMemberDept] = useState('Engineering');
  const [deptName, setDeptName] = useState('');

  if (isLoading) {
    return (
      <div className={styles.pageWrap}>
        <Skeleton height={240} />
      </div>
    );
  }

  if (!data?.hasOrganization) {
    return (
      <div className={styles.pageWrap}>
        <section className={styles.panel}>
          <span className="eyebrow">
            <i className="eyebrow-dot" /> ORGANIZATIONS
          </span>
          <h1 style={{ marginTop: '0.45rem' }}>Create an Organization Workspace</h1>
          <p className="field-hint">
            Any Forge member can launch an organization to manage departments, assign OWNER/MANAGER/MEMBER/VIEWER
            permissions, and hire candidates with proof gates.
          </p>
          <form
            className={styles.formStack}
            style={{ maxWidth: 460, marginTop: '1rem' }}
            onSubmit={async (e) => {
              e.preventDefault();
              if (newOrgName.trim().length < 2) {
                return pushToast('Organization name must be at least 2 characters.', 'error');
              }
              try {
                setCreatingOrg(true);
                const res = await startupApi.createOrganization(newOrgName.trim());
                if (res.success && res.organization) {
                  const me = await authApi.me().catch(() => null);
                  if (me?.success && me.user) {
                    localStorage.setItem('forgeUser', JSON.stringify(me.user));
                    setUser(me.user);
                    window.dispatchEvent(new Event('forge-auth-changed'));
                  }
                  setNewOrgName('');
                  pushToast(`Organization "${res.organization.name}" created!`, 'success');
                  queryClient.invalidateQueries({ queryKey: queryKeys.startupDashboard });
                }
              } catch (err) {
                pushToast(err.message || 'Could not create organization.', 'error');
              } finally {
                setCreatingOrg(false);
              }
            }}
          >
            <FormInput
              label="Organization name"
              id="create-org-name"
              placeholder="e.g. Horizon AI Labs"
              value={newOrgName}
              onChange={(e) => setNewOrgName(e.target.value)}
              required
            />
            <div>
              <Button type="submit" loading={creatingOrg}>
                <Building2 size={15} /> Create Organization
              </Button>
            </div>
          </form>
        </section>
      </div>
    );
  }

  const org = data.organization;
  const canManage = data.myRole === 'OWNER';

  const handleAddDept = async (e) => {
    e.preventDefault();
    if (!deptName.trim()) return;
    try {
      await startupApi.addDepartment(deptName.trim());
      setDeptName('');
      pushToast('Department added.', 'success');
      queryClient.invalidateQueries({ queryKey: queryKeys.startupDashboard });
    } catch (err) {
      pushToast(err.message || 'Could not add department.', 'error');
    }
  };

  const handleAssignMember = async (e) => {
    e.preventDefault();
    if (!memberEmail.trim()) return;
    try {
      await startupApi.upsertMember({
        email: memberEmail.trim(),
        role: memberRole,
        department: memberDept,
      });
      setMemberEmail('');
      pushToast('Organization member updated.', 'success');
      queryClient.invalidateQueries({ queryKey: queryKeys.startupDashboard });
    } catch (err) {
      pushToast(err.message || 'Could not update member.', 'error');
    }
  };

  return (
    <div className={styles.pageWrap}>
      <header className={styles.intro}>
        <span className="eyebrow">
          <i className="eyebrow-dot" /> STARTUP ORGANIZATION CONSOLE
        </span>
        <h1>{org.name}</h1>
        <div className={styles.pillRow}>
          <Badge variant="brass">Your Role: {data.myRole}</Badge>
          <Badge>Org Members: {data.stats.memberCount}</Badge>
          <Badge>Projects: {data.stats.projectCount}</Badge>
          <Badge>Active Seats: {data.stats.totalSeatsAllocated}</Badge>
        </div>
      </header>

      {error && <div className="banner-notice is-error">{error.message}</div>}

      <motion.section
        className={styles.card}
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.28 }}
      >
        <div className={styles.cardHead}>
          <h2>
            <Users size={17} /> Departments &amp; Tiers ({data.allowedTiers?.join(', ')})
          </h2>
          <Button as={Link} to="/app/projects/new" size="sm">
            <Plus size={14} /> New Startup Project
          </Button>
        </div>

        <div className={styles.pillRow}>
          {(org.departments || []).map((d) => (
            <Badge key={d}>{d}</Badge>
          ))}
        </div>

        {canManage && (
          <form onSubmit={handleAddDept} className={styles.inlineForm}>
            <input
              className="field-input"
              style={{ flex: 1 }}
              placeholder="Add department..."
              value={deptName}
              onChange={(e) => setDeptName(e.target.value)}
            />
            <Button type="submit" size="sm" variant="secondary">
              Add Dept
            </Button>
          </form>
        )}
      </motion.section>

      <motion.section
        className={styles.card}
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.28, delay: 0.06 }}
      >
        <div className={styles.cardHead}>
          <h2>
            <ShieldCheck size={17} /> Organization RBAC Roster
          </h2>
        </div>

        {canManage && (
          <form onSubmit={handleAssignMember} className={styles.rosterAssignGrid}>
            <input
              className="field-input"
              placeholder="Existing Forge user email..."
              value={memberEmail}
              onChange={(e) => setMemberEmail(e.target.value)}
            />
            <div className={styles.selectControls}>
              <select
                className="field-select"
                style={{ width: 'auto' }}
                value={memberRole}
                onChange={(e) => setMemberRole(e.target.value)}
              >
                <option value="OWNER">OWNER</option>
                <option value="MANAGER">MANAGER</option>
                <option value="MEMBER">MEMBER</option>
                <option value="VIEWER">VIEWER</option>
              </select>
              <select
                className="field-select"
                style={{ width: 'auto' }}
                value={memberDept}
                onChange={(e) => setMemberDept(e.target.value)}
              >
                {(org.departments || ['Engineering']).map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
              <Button type="submit" size="sm">
                Assign
              </Button>
            </div>
          </form>
        )}

        <div>
          {(data.members || []).map((m) => (
            <div key={m._id} className={styles.memberRow}>
              <span>
                <strong>{m.user?.name}</strong> ({m.user?.email})
              </span>
              <div className={styles.pillRow}>
                <Badge>{m.department}</Badge>
                <Badge variant={m.role === 'OWNER' ? 'success' : 'warning'}>{m.role}</Badge>
              </div>
            </div>
          ))}
        </div>
      </motion.section>

      {blueprints.length > 0 && (
        <motion.section
          className={styles.card}
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.28, delay: 0.09 }}
        >
          <div className={styles.cardHead}>
            <h2>What to Ask Citizens — Role Hiring Blueprints</h2>
            <Button as={Link} to="/app/projects/new" size="sm" variant="secondary">
              Use in New Role
            </Button>
          </div>
          <div style={{ display: 'grid', gap: '0.75rem' }}>
            {blueprints.map((bp) => (
              <div key={bp.key} className={styles.memberRow} style={{ alignItems: 'flex-start' }}>
                <div>
                  <strong>{bp.label}</strong>
                  <div className="field-hint">{bp.summary}</div>
                  <div className="field-hint" style={{ marginTop: '0.25rem' }}>
                    Gate: {bp.minProofScore}+ Proof pts · {bp.minApprovedTasks}+ approved tasks ·{' '}
                    {bp.minExperienceLevel}
                  </div>
                  <div className="field-hint" style={{ marginTop: '0.25rem' }}>
                    Ask: &ldquo;{bp.screeningQuestions?.[0]}&rdquo;
                  </div>
                </div>
                <div className={styles.pillRow}>
                  {(bp.recommendedSkills || []).map((sk) => (
                    <Badge key={sk} variant="skill">
                      {sk}
                    </Badge>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </motion.section>
      )}

      <motion.section
        className={styles.card}
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.28, delay: 0.11 }}
      >
        <div className={styles.cardHead}>
          <h2>Pre-Vetted Citizen Talent Pool ({talentPool.length})</h2>
          <div className={styles.pillRow}>
            <input
              className="field-input"
              style={{ width: '160px' }}
              placeholder="Filter skill (e.g. Java)..."
              value={poolSkillFilter}
              onChange={(e) => setPoolSkillFilter(e.target.value)}
            />
            <input
              type="number"
              min={0}
              className="field-input"
              style={{ width: '110px' }}
              placeholder="Min pts"
              value={poolMinPts}
              onChange={(e) => setPoolMinPts(Number(e.target.value) || 0)}
            />
          </div>
        </div>
        {talentPool.length === 0 ? (
          <p className="field-hint">No Citizens match the current proof score or skill filter.</p>
        ) : (
          <div>
            {talentPool.slice(0, 10).map((cand) => (
              <div key={cand._id} className={styles.memberRow}>
                <div>
                  <strong>{cand.name}</strong> ({cand.college || 'Forge Citizen'})
                  <div className="field-hint">
                    {(cand.skills || []).slice(0, 5).join(', ') || 'No skills listed'}
                  </div>
                </div>
                <div className={styles.pillRow}>
                  <Badge variant="accent">{cand.proofScore} pts</Badge>
                  <Badge>{cand.approvedTasks} tasks</Badge>
                  <Badge>{cand.codeEdits} edits</Badge>
                  {cand.verifiedBuilder && <Badge variant="success">VERIFIED</Badge>}
                </div>
              </div>
            ))}
          </div>
        )}
      </motion.section>

      {data.auditLogs?.length > 0 && (
        <motion.section
          className={styles.card}
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.28, delay: 0.12 }}
        >
          <div className={styles.cardHead}>
            <h2>Audit Log</h2>
          </div>
          <div>
            {data.auditLogs.map((log) => (
              <div key={log._id} className={styles.logRow}>
                <span>
                  <strong>{log.action}</strong> by {log.actor?.name || 'Owner'} — {log.details}
                </span>
              </div>
            ))}
          </div>
        </motion.section>
      )}
    </div>
  );
}
