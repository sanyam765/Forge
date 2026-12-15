import { motion } from 'motion/react';
import { ArrowRight, ArrowUpRight, Code2, ShieldCheck, Users } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../app/providers/AuthProvider';
import { useProjectsQuery } from '../../shared/api/queries';
import { Badge, Button } from '../../shared/ui';
import styles from './HomePage.module.css';

const PROCESS_STEPS = [
  {
    number: '01',
    title: 'Publish the brief',
    text: 'Define roles, required skills, and team cap (up to 10 for individuals or 400 on Startup tiers).',
  },
  {
    number: '02',
    title: 'Match on real skills',
    text: 'Incoming applications are scored against required stack skills and accepted atomically without race overflows.',
  },
  {
    number: '03',
    title: 'Build in the same room',
    text: 'Assign tasks on a real-time Kanban board, pair in bundled Monaco + Yjs CRDT, and ship verified proof of work.',
  },
];

export default function HomePage() {
  const { user } = useAuth();
  const { data } = useProjectsQuery();
  const isLive = Boolean(data?.success && Array.isArray(data.projects));
  const featured = isLive ? data.projects.slice(0, 3) : [];
  const workspaceDestination = user?.role === 'admin' ? '/app/admin' : '/app/today';

  return (
    <>
      <section className={styles.hero}>
        <div className="container">
          <div className={styles.ruler}>
            <span>FORGE / COLLABORATIVE BUILDERS WORKSHOP</span>
            <span>BRIEF · TEAM · PROOF</span>
          </div>

          <div className={styles.heroGrid}>
            <motion.div
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
            >
              <span className="eyebrow">
                <i className="eyebrow-dot" /> GOOD WORK DOESN&apos;T HAPPEN ALONE
              </span>
              <h1 className={styles.heroTitle}>
                Good ideas need <em>good company.</em>
              </h1>
              <p className={styles.heroCopy}>
                Forge brings a project brief, a vetted roster, real-time Kanban, and live
                collaborative editing into one calm studio—with proof of work attached to every
                contribution.
              </p>
              <div className={styles.heroActions}>
                <Button as={Link} to="/explore" size="lg">
                  Explore project board <ArrowUpRight size={17} />
                </Button>
                <Button
                  as={Link}
                  to={user ? workspaceDestination : '/register'}
                  variant="secondary"
                  size="lg"
                >
                  {user ? 'Open Workspace' : 'Join Forge'} <ArrowRight size={16} />
                </Button>
              </div>
              <div className={styles.equationRow}>
                <span>
                  01 <b>IDEA BRIEF</b>
                </span>
                <span>
                  02 <b>VETTED ROSTER</b>
                </span>
                <span>
                  03 <b>LIVE PROOF</b>
                </span>
              </div>
            </motion.div>

            <motion.div
              className={styles.workbenchCard}
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, delay: 0.08, ease: [0.22, 1, 0.36, 1] }}
            >
              <div className={styles.workbenchTop}>
                <span>FIELD INSTRUMENT · YJS + KANBAN</span>
                <span className={styles.liveDot}>LIVE SYNC READY</span>
              </div>
              <pre className={styles.codePreview}>
                <code>
                  {`// Real-time workspace session
const team = await forge.accept(candidate, { trialDays: 7 });
yDoc.transact(() => editor.sync(team.branch), 'crdt');
lead.approve(task, { feedback: 'Clean edge handling!' });`}
                </code>
              </pre>
              <div className={styles.metricStrip}>
                <div className={styles.metricTile}>
                  <span><Users size={11} style={{ display: 'inline' }} /> ATOMIC SEATS</span>
                  <strong>10 – 400 Caps</strong>
                </div>
                <div className={styles.metricTile}>
                  <span><Code2 size={11} style={{ display: 'inline' }} /> LIVE EDITOR</span>
                  <strong>Monaco + Yjs</strong>
                </div>
                <div className={styles.metricTile}>
                  <span><ShieldCheck size={11} style={{ display: 'inline' }} /> PROOF</span>
                  <strong>Lead Approved</strong>
                </div>
              </div>
            </motion.div>
          </div>
        </div>
      </section>

      <section className={styles.sectionBlock} id="how-it-works">
        <div className={`container ${styles.methodGrid}`}>
          <div>
            <span className="eyebrow">
              <i className="eyebrow-dot" /> THE FORGE METHOD
            </span>
            <h2 className={styles.sectionHeading}>
              From first spark to <em>verified work.</em>
            </h2>
            <p className={styles.sectionLead}>
              Designed so project leads keep clarity over capacity, tasks, and code quality while
              contributors focus in a distraction-free editor.
            </p>
          </div>

          <div className={styles.stepList}>
            {PROCESS_STEPS.map((step, idx) => (
              <motion.article
                key={step.number}
                className={styles.stepRow}
                initial={{ opacity: 0, x: 16 }}
                whileInView={{ opacity: 1, x: 0 }}
                viewport={{ once: true, amount: 0.25 }}
                transition={{ duration: 0.35, delay: idx * 0.08 }}
                whileHover={{ x: 4 }}
              >
                <span className={styles.stepNum}>{step.number}</span>
                <div>
                  <h3>{step.title}</h3>
                  <p>{step.text}</p>
                </div>
              </motion.article>
            ))}
          </div>
        </div>
      </section>

      <section className={styles.sectionBlock}>
        <div className="container">
          <div className={styles.samplerHead}>
            <div>
              <span className="eyebrow">
                <i className="eyebrow-dot" /> ACTIVE ON THE BOARD
              </span>
              <h2 className={styles.sectionHeading}>
                Teams open for <em>curious builders.</em>
              </h2>
            </div>
            <Button as={Link} to="/explore" variant="secondary">
              Browse all projects <ArrowUpRight size={16} />
            </Button>
          </div>

          <div className={styles.samplerGrid}>
            {featured.map((project, idx) => {
              const title = project.title || project.name;
              const skills = project.requiredSkills || project.tags || [];
              const status = (project.status || 'open').toLowerCase();
              const target = project._id ? `/projects/${project._id}` : '/explore';

              return (
                <motion.article
                  key={project._id || project.id}
                  className={styles.samplerCard}
                  initial={{ opacity: 0, y: 14 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: 0.2 }}
                  transition={{ duration: 0.32, delay: idx * 0.08 }}
                  whileHover={{ y: -4 }}
                >
                  <div className={styles.samplerMeta}>
                    <Badge>{project.category}</Badge>
                    <Badge variant={status === 'open' ? 'success' : 'warning'}>
                      {status.toUpperCase()}
                    </Badge>
                  </div>
                  <h3>
                    <Link to={target}>{title}</Link>
                  </h3>
                  <p>{project.description}</p>
                  <div className={styles.tagRow}>
                    {skills.slice(0, 3).map((tag) => (
                      <Badge key={tag} variant="skill">
                        {tag}
                      </Badge>
                    ))}
                  </div>
                </motion.article>
              );
            })}
          </div>

          <p className={styles.disclaimer}>
            {featured.length > 0
              ? 'LIVE PROJECTS · CONNECTED TO FORGE BACKEND'
              : 'NO PROJECTS PUBLISHED YET · CREATE THE FIRST TEAM OR EXPLORE WHEN AVAILABLE'}
          </p>
        </div>
      </section>

      <section className={styles.closingBand}>
        <div className={`container ${styles.closingInner}`}>
          <div>
            <span className="eyebrow">END NOTE / 001</span>
            <h2 className={styles.sectionHeading}>
              Make the thing. <em>Meet the people.</em>
            </h2>
          </div>
          <Button
            as={Link}
            to={
              user
                ? user.role === 'admin'
                  ? '/app/admin'
                  : '/app/projects/new'
                : '/register'
            }
            size="lg"
          >
            {user
              ? user.role === 'admin'
                ? 'Open Admin Console'
                : 'Start a Project'
              : 'Start with Forge'}{' '}
            <ArrowUpRight size={17} />
          </Button>
        </div>
      </section>
    </>
  );
}
