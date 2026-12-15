import { useEffect, useState } from 'react';
import { Award, ShieldCheck } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import { useAuth } from '../../app/providers/AuthProvider';
import { proofApi } from '../../shared/api/client';
import { Badge, Button, EmptyState, Skeleton } from '../../shared/ui';
import styles from './proof.module.css';

export default function PublicProofProfilePage() {
  const { slug } = useParams();
  const { user } = useAuth();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    proofApi
      .getPublicProfile(slug)
      .then((res) => {
        if (active) setData(res);
      })
      .catch((err) => {
        if (active) setError(err.message || 'Proof profile unavailable.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [slug]);

  if (loading) {
    return (
      <div className={styles.pageWrap}>
        <Skeleton height={160} />
        <Skeleton height={220} />
      </div>
    );
  }

  if (error || !data?.profile) {
    return (
      <div className={styles.pageWrap}>
        <EmptyState
          icon={ShieldCheck}
          title="Proof Profile Revoked or Not Found"
          description={error || 'This public verification link is no longer active.'}
          actions={
            <Button as={Link} to={user ? '/app/today' : '/'}>
              {user ? 'Go to Workspace' : 'Visit Forge'}
            </Button>
          }
        />
      </div>
    );
  }

  const { profile, receipts = [] } = data;

  return (
    <div className={styles.pageWrap}>
      <header className={styles.receiptHero}>
        <div className={styles.heroMeta}>
          <span className="eyebrow">
            <i className="eyebrow-dot" /> VERIFIED WORK HISTORY
          </span>
          <h1 className={styles.heroTitle}>{profile.name}</h1>
          <p className="field-hint">
            {profile.college || 'Independent Builder'} · {profile.receiptsCount} verified Proof
            Receipts
          </p>
          {profile.bio && <p>{profile.bio}</p>}
          <div className={styles.pillRow}>
            {(profile.skills || []).map((s) => (
              <Badge key={s} variant="skill">
                {s}
              </Badge>
            ))}
          </div>
        </div>

        <aside className={styles.sealBox}>
          <span className="eyebrow">NET VERIFIED SCORE</span>
          <strong className={styles.pointsFigure}>{profile.netProofScore} pts</strong>
          <small className="field-hint">
            Indep: {profile.summaryByLevel?.INDEPENDENTLY_VERIFIED || 0} · Machine:{' '}
            {profile.summaryByLevel?.MACHINE_CHECKED || 0} · Peer:{' '}
            {profile.summaryByLevel?.PEER_REVIEWED || 0}
          </small>
        </aside>
      </header>

      <section className={styles.panel}>
        <h2>Verified Proof Receipts</h2>
        {receipts.length === 0 ? (
          <p className="field-hint">No active proof receipts published yet.</p>
        ) : (
          <div className={styles.ledgerList}>
            {receipts.map((r) => (
              <div key={r._id} className={styles.ledgerRow}>
                <div>
                  <strong>{r.taskTitle}</strong>
                  <div className="field-hint">
                    {r.receiptCode} · {r.projectTitle} · {r.proofLevel}
                  </div>
                </div>
                <div className={styles.actionsRow}>
                  <Badge variant="accent">
                    <Award size={12} /> +{r.netPoints} pts
                  </Badge>
                  <Button as={Link} to={`/verify/${r.receiptCode}`} size="sm" variant="secondary">
                    Inspect Receipt
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
