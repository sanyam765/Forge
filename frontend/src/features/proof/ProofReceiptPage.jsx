import { useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Bot,
  CheckCircle2,
  Copy,
  FileCode2,
  GitPullRequest,
  RotateCcw,
  ShieldCheck,
  Terminal,
} from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../../app/providers/AuthProvider';
import { proofApi } from '../../shared/api/client';
import { useProofReceiptQuery } from '../../shared/api/queries';
import { queryKeys } from '../../shared/api/queryKeys';
import { Badge, Button, EmptyState, Skeleton, useToast } from '../../shared/ui';
import styles from './proof.module.css';

const LEVEL_META = {
  INDEPENDENTLY_VERIFIED: {
    label: 'Independently Verified',
    variant: 'success',
    detail: 'Machine checks passed plus non-reciprocal / challenge verification.',
  },
  MACHINE_CHECKED: {
    label: 'Machine-Checked',
    variant: 'accent',
    detail: 'Peer-reviewed plus passing CI or deterministic test checks attached to diff.',
  },
  PEER_REVIEWED: {
    label: 'Peer-Reviewed',
    variant: 'neutral',
    detail: 'Reviewed and signed off by a qualified project reviewer.',
  },
};

export default function ProofReceiptPage({ verificationMode = false }) {
  const { id, receiptCode } = useParams();
  const lookupKey = receiptCode || id;
  const { user } = useAuth();
  const { pushToast } = useToast();
  const queryClient = useQueryClient();

  const { data: res, isLoading, error } = useProofReceiptQuery(lookupKey);
  const [reverseReason, setReverseReason] = useState('');
  const [reversing, setReversing] = useState(false);
  const [disputeReason, setDisputeReason] = useState('');
  const [disputeEvidence, setDisputeEvidence] = useState('');
  const [disputing, setDisputing] = useState(false);

  if (isLoading) {
    return (
      <div className={styles.pageWrap}>
        <Skeleton height={180} />
        <Skeleton height={260} />
      </div>
    );
  }

  if (error || !res?.receipt) {
    return (
      <div className={styles.pageWrap}>
        <EmptyState
          icon={AlertTriangle}
          title="Proof Receipt not found"
          description={error?.message || 'That receipt ID or verification code does not exist.'}
          actions={
            <Button as={Link} to={user ? '/app/today' : '/'}>
              Return to Forge
            </Button>
          }
        />
      </div>
    );
  }

  const receipt = res.receipt;
  const ledgerEntries = res.ledgerEntries || [];
  const levelInfo = LEVEL_META[receipt.proofLevel] || LEVEL_META.PEER_REVIEWED;
  const isContributor =
    user && String(user._id) === String(receipt.contributor?._id || receipt.contributor);
  const isReviewerOrAdmin =
    user &&
    (user.role === 'admin' ||
      String(user._id) === String(receipt.reviewer?._id || receipt.reviewer));

  const copyVerifyLink = async () => {
    const url = `${window.location.origin}/verify/${receipt.receiptCode}`;
    try {
      await navigator.clipboard.writeText(url);
      pushToast('Verification URL copied to clipboard.', 'success');
    } catch {
      pushToast(url, 'info');
    }
  };

  const handleReverse = async (e) => {
    e.preventDefault();
    if (reverseReason.trim().length < 5) {
      return pushToast('Provide a 5+ character reversal reason.', 'error');
    }
    try {
      setReversing(true);
      await proofApi.reverseReceipt(receipt._id, reverseReason.trim());
      setReverseReason('');
      pushToast('Reversal entry appended to ledger.', 'info');
      queryClient.invalidateQueries({ queryKey: queryKeys.proofReceipt(lookupKey) });
    } catch (err) {
      pushToast(err.message || 'Could not append reversal.', 'error');
    } finally {
      setReversing(false);
    }
  };

  const handleDispute = async (e) => {
    e.preventDefault();
    if (disputeReason.trim().length < 5) {
      return pushToast('Describe the reason for your appeal (5+ characters).', 'error');
    }
    try {
      setDisputing(true);
      await proofApi.createDispute({
        proofReceiptId: receipt._id,
        reason: disputeReason.trim(),
        evidence: disputeEvidence.trim(),
      });
      setDisputeReason('');
      setDisputeEvidence('');
      pushToast('Appeal filed for Admin review.', 'success');
      queryClient.invalidateQueries({ queryKey: queryKeys.proofReceipt(lookupKey) });
    } catch (err) {
      pushToast(err.message || 'Could not file dispute.', 'error');
    } finally {
      setDisputing(false);
    }
  };

  return (
    <div className={styles.pageWrap}>
      <div className={styles.actionsRow}>
        <Button as={Link} to={user ? '/app/today' : '/explore'} variant="ghost" size="sm">
          <ArrowLeft size={14} /> {verificationMode ? 'Explore Forge' : 'Back to Today'}
        </Button>
        <Button size="sm" variant="secondary" onClick={copyVerifyLink}>
          <Copy size={14} /> Copy Public Verification Link
        </Button>
      </div>

      <header className={styles.receiptHero}>
        <div className={styles.heroMeta}>
          <div className={styles.pillRow}>
            <span className={styles.receiptCode}>{receipt.receiptCode}</span>
            <Badge variant={levelInfo.variant}>
              <ShieldCheck size={12} /> {levelInfo.label}
            </Badge>
            <Badge
              variant={
                receipt.status === 'ACTIVE'
                  ? 'success'
                  : receipt.status === 'REVERSED'
                  ? 'danger'
                  : 'warning'
              }
            >
              {receipt.status}
            </Badge>
            {receipt.reciprocalFlagged && (
              <Badge variant="warning">
                <AlertTriangle size={12} /> Reciprocal Pair Flagged
              </Badge>
            )}
          </div>
          <h1 className={styles.heroTitle}>{receipt.taskTitle}</h1>
          <p className="field-hint">
            Project: <strong>{receipt.projectTitle}</strong>
            {receipt.projectDeleted ? ' (Project archived/deleted — evidence preserved)' : ''} ·
            Contributor: <strong>{receipt.contributorName}</strong> · Reviewer:{' '}
            <strong>{receipt.reviewerName}</strong>
          </p>
          <p className="field-hint">{levelInfo.detail}</p>
        </div>

        <aside className={styles.sealBox} aria-label="Proof score telemetry">
          <span className="eyebrow">NET VERIFIED PROOF</span>
          <strong className={styles.pointsFigure}>{receipt.netPoints} pts</strong>
          <small className="field-hint">
            Awarded: {receipt.awardedPoints} pts · Reversed: {receipt.reversedPoints} pts
          </small>
          {receipt.diminishingFactor < 1 && (
            <small className="field-hint">
              Pair diminishing multiplier: {receipt.diminishingFactor}x (approval #{receipt.pairApprovalIndex})
            </small>
          )}
        </aside>
      </header>

      <div className={styles.grid2}>
        <section className={styles.panel}>
          <div className={styles.panelTitle}>
            <h2>Acceptance Criteria &amp; Rubric Review</h2>
            <CheckCircle2 size={16} />
          </div>
          {receipt.acceptanceCriteria?.length > 0 ? (
            <ul className={styles.criteriaList}>
              {receipt.acceptanceCriteria.map((c, idx) => (
                <li key={idx}>
                  <CheckCircle2 size={14} style={{ color: 'var(--status-success)', flexShrink: 0, marginTop: 2 }} />
                  <span>{c}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="field-hint">Reviewed against task scope &amp; repository diff.</p>
          )}
          <div className={styles.qaCard}>
            <strong>Reviewer Feedback ({receipt.reviewerName})</strong>
            <p>{receipt.rubricFeedback || 'Verified & approved.'}</p>
          </div>
          <div className={styles.qaCard}>
            <strong>
              <Terminal size={13} style={{ display: 'inline', marginRight: 4 }} />
              Automated / CI Test Result: {receipt.testResult?.status || 'NOT_RUN'}
            </strong>
            <p>{receipt.testResult?.summary || 'No CI summary attached.'}</p>
            {receipt.prLink?.url && (
              <p>
                <GitPullRequest size={13} style={{ display: 'inline', marginRight: 4 }} />
                PR #{receipt.prLink.prNumber} ({receipt.prLink.verifiedAuthor ? 'Author Verified' : 'Unverified Author'}){' '}
                — <a href={receipt.prLink.url} target="_blank" rel="noreferrer">{receipt.prLink.url}</a>
              </p>
            )}
          </div>
        </section>

        <section className={styles.panel}>
          <div className={styles.panelTitle}>
            <h2>Contributor Explanation &amp; AI Disclosure</h2>
            <Badge variant={receipt.aiUsed ? 'warning' : 'neutral'}>
              <Bot size={12} /> {receipt.aiUsed ? 'AI Assisted (Disclosed)' : 'No AI Reported'}
            </Badge>
          </div>
          {receipt.contributorExplanation && (
            <div className={styles.qaCard}>
              <strong>Submission Note</strong>
              <p>{receipt.contributorExplanation}</p>
            </div>
          )}
          {receipt.aiUsed && receipt.aiDisclosure && (
            <div className={styles.qaCard}>
              <strong>AI Usage Disclosure</strong>
              <p>{receipt.aiDisclosure}</p>
            </div>
          )}
          {receipt.explainAnswers?.length > 0 ? (
            receipt.explainAnswers.map((qa, idx) => (
              <div key={idx} className={styles.qaCard}>
                <strong>Q{idx + 1}: {qa.prompt}</strong>
                <p>{qa.answer}</p>
              </div>
            ))
          ) : (
            <p className="field-hint">No supplementary Explain Your Diff responses recorded.</p>
          )}
        </section>
      </div>

      <section className={styles.panel}>
        <div className={styles.panelTitle}>
          <h2>
            <FileCode2 size={16} style={{ display: 'inline', marginRight: 6 }} />
            Evidence Diff {receipt.diffStats?.filePath ? `· ${receipt.diffStats.filePath}` : ''}
          </h2>
          <div className={styles.pillRow}>
            <Badge variant="success">+{receipt.diffStats?.additions || 0}</Badge>
            <Badge variant="danger">-{receipt.diffStats?.deletions || 0}</Badge>
          </div>
        </div>
        {receipt.diffText ? (
          <div className={styles.diffContainer} role="region" aria-label="Code diff snapshot">
            {receipt.diffText.split('\n').map((line, i) => (
              <div
                key={i}
                className={[
                  styles.diffLine,
                  line.startsWith('+')
                    ? styles.diffAdd
                    : line.startsWith('-')
                    ? styles.diffDel
                    : '',
                ]
                  .filter(Boolean)
                  .join(' ')}
              >
                {line || ' '}
              </div>
            ))}
          </div>
        ) : (
          <p className="field-hint">Diff verified externally on linked Pull Request or snapshot.</p>
        )}
      </section>

      <section className={styles.panel}>
        <h2>Append-Only Score Ledger</h2>
        <div className={styles.ledgerList}>
          {ledgerEntries.length === 0 ? (
            <p className="field-hint">Ledger entries loaded with receipt snapshot.</p>
          ) : (
            ledgerEntries.map((ev) => (
              <div key={ev._id} className={styles.ledgerRow}>
                <div>
                  <strong>{ev.entryType}</strong> · {ev.reason}
                  <div className="field-hint">{new Date(ev.createdAt).toLocaleString()}</div>
                </div>
                <Badge variant={ev.points >= 0 ? 'success' : 'danger'}>
                  {ev.points >= 0 ? `+${ev.points}` : ev.points} pts
                </Badge>
              </div>
            ))
          )}
        </div>
      </section>

      {(isReviewerOrAdmin || isContributor) && (
        <div className={styles.grid2}>
          {isReviewerOrAdmin && receipt.status !== 'REVERSED' && (
            <form onSubmit={handleReverse} className={styles.panel}>
              <h3>Append Reversal Entry</h3>
              <p className="field-hint">
                Corrections never mutate prior ledger rows — they append a negative reversal event.
              </p>
              <input
                className="field-input"
                placeholder="Reason for reversal (e.g. regression or failed verification)"
                value={reverseReason}
                onChange={(e) => setReverseReason(e.target.value)}
              />
              <div>
                <Button type="submit" variant="danger" size="sm" loading={reversing}>
                  <RotateCcw size={14} /> Append Reversal (-{receipt.netPoints} pts)
                </Button>
              </div>
            </form>
          )}

          {isContributor && (
            <form onSubmit={handleDispute} className={styles.panel}>
              <h3>File Proof Dispute / Appeal</h3>
              <p className="field-hint">
                Contest a reversal, proof level classification, or missing CI attestation.
              </p>
              <input
                className="field-input"
                placeholder="Appeal reason..."
                value={disputeReason}
                onChange={(e) => setDisputeReason(e.target.value)}
              />
              <input
                className="field-input"
                placeholder="Evidence URL (optional CI run or PR)"
                value={disputeEvidence}
                onChange={(e) => setDisputeEvidence(e.target.value)}
              />
              <div>
                <Button type="submit" variant="secondary" size="sm" loading={disputing}>
                  Submit Appeal
                </Button>
              </div>
            </form>
          )}
        </div>
      )}
    </div>
  );
}
