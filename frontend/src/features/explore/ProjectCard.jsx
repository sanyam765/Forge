import { motion } from 'motion/react';
import { ArrowUpRight, Clock, Users } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { Badge } from '../../shared/ui';
import styles from './explore.module.css';

export function ProjectCard({ project }) {
  const navigate = useNavigate();
  const projectId = project._id || project.id;
  const targetUrl = projectId ? `/projects/${projectId}` : '/explore';
  const title = project.title || project.name;
  const skills = project.requiredSkills || project.tags || [];
  const status = (project.status || 'open').toLowerCase();
  const teamSize = project.currentTeamSize || project.memberCount || 1;
  const maxTeam = project.maxTeamSize || 10;
  const spotsLeft = Math.max(0, maxTeam - teamSize);

  return (
    <motion.article
      className={styles.projectCard}
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25 }}
      whileHover={{ y: -4 }}
      onClick={() => navigate(targetUrl)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          navigate(targetUrl);
        }
      }}
      tabIndex={0}
      role="link"
      aria-label={`View ${title}`}
    >
      <div className={styles.cardTop}>
        <Badge>{project.category || 'General'}</Badge>
        <Badge variant={status === 'open' ? 'success' : status === 'in-progress' ? 'warning' : 'default'}>
          {status.toUpperCase()}
        </Badge>
      </div>

      <h3 className={styles.cardTitle}>{title}</h3>
      <p className={styles.cardDesc}>{project.description}</p>

      <div className={styles.skillsRow}>
        {skills.slice(0, 4).map((skill) => (
          <Badge key={skill} variant="skill">
            {skill}
          </Badge>
        ))}
      </div>

      <div className={styles.cardFoot}>
        <span>
          <Users size={13} style={{ display: 'inline', marginRight: 4 }} />
          {teamSize} / {maxTeam} ·{' '}
          <span className={spotsLeft > 0 ? styles.seatsOk : ''}>
            {spotsLeft > 0 ? `${spotsLeft} open` : 'Full'}
          </span>
        </span>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.25rem' }}>
          {project.deadline ? (
            <>
              <Clock size={12} />
              {new Date(project.deadline).toLocaleDateString(undefined, {
                month: 'short',
                day: 'numeric',
              })}
            </>
          ) : (
            <>
              Open <ArrowUpRight size={13} />
            </>
          )}
        </span>
      </div>
    </motion.article>
  );
}

export default ProjectCard;
