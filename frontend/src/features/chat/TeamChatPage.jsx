import { useCallback, useState } from 'react';
import { Lock } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import { useAuth } from '../../app/providers/AuthProvider';
import { useProjectQuery } from '../../shared/api/queries';
import { Badge, Button, EmptyState, Skeleton } from '../../shared/ui';
import TeamChat from './TeamChat';
import styles from './chat.module.css';

export default function TeamChatPage() {
  const { id: projectId } = useParams();
  const { user: currentUser } = useAuth();
  const { data: res, isLoading, error } = useProjectQuery(projectId);
  const [onlineIds, setOnlineIds] = useState([]);

  const handleOnlineChange = useCallback((ids) => {
    setOnlineIds(ids);
  }, []);

  if (isLoading) {
    return (
      <div className={styles.pageWrap}>
        <Skeleton height={340} />
      </div>
    );
  }

  const project = res?.project;
  if (error || !project) {
    return (
      <div className={styles.pageWrap}>
        <EmptyState
          title="Chat Unavailable"
          description={error?.message || 'Project could not be found.'}
          actions={
            <Button as={Link} to="/app/teams">
              Back to My Teams
            </Button>
          }
        />
      </div>
    );
  }

  const members = project.team?.members || [];
  const userId = String(currentUser?._id || '');
  const hasAccess =
    currentUser?.role === 'admin' ||
    String(project.creator?._id || project.creator) === userId ||
    members.some((m) => String(m.user?._id || m.user) === userId);

  if (!hasAccess) {
    return (
      <div className={styles.pageWrap}>
        <EmptyState
          icon={Lock}
          title="Team Members Only"
          description="Only accepted teammates and the project lead can access this project's real-time chat."
          actions={
            <Button as={Link} to={`/projects/${projectId}/overview`}>
              View Project Brief
            </Button>
          }
        />
      </div>
    );
  }

  return (
    <div className={styles.pageWrap}>
      <div className={styles.rosterBar}>
        {members.map((m) => {
          const u = m.user || {};
          const uid = String(u._id || m.user);
          const isOnline = onlineIds.includes(uid);
          return (
            <Badge key={uid} variant={isOnline ? 'success' : 'default'}>
              {u.name || 'Member'} · {m.role || 'Contributor'}
            </Badge>
          );
        })}
      </div>

      <TeamChat projectId={projectId} teamMembers={members} onOnlineChange={handleOnlineChange} />
    </div>
  );
}
