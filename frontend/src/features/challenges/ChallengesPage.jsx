import { useEffect, useState } from 'react';
import Editor from '@monaco-editor/react';
import { CheckCircle2, Play, ShieldCheck, Terminal } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { challengesApi } from '../../shared/api/client';
import { useStarterChallengesQuery } from '../../shared/api/queries';
import { queryKeys } from '../../shared/api/queryKeys';
import { Badge, Button, EmptyState, Skeleton, useToast } from '../../shared/ui';
import { ensureOfflineMonaco } from '../../utils/monacoSetup';
import styles from './challenges.module.css';

ensureOfflineMonaco();

function runTestsInBrowserWorker(userCode, testsCode) {
  return new Promise((resolve) => {
    // Convert ES export syntax cleanly inside isolated Web Worker (never executed on API server)
    const cleanSource = String(userCode || '').replace(/\bexport\s+(?=function|const|let|var)/g, '');
    const script = `
      self.onmessage = function() {
        try {
          ${cleanSource}
          ${testsCode}
          self.postMessage({ passed: true, summary: 'All challenge assertions passed in browser sandbox.' });
        } catch (err) {
          self.postMessage({ passed: false, summary: err && err.message ? err.message : 'Test assertion failed.' });
        }
      };
    `;
    const blob = new Blob([script], { type: 'application/javascript' });
    const url = URL.createObjectURL(blob);
    const worker = new Worker(url);
    const timer = setTimeout(() => {
      worker.terminate();
      URL.revokeObjectURL(url);
      resolve({ passed: false, summary: 'Execution timed out in browser sandbox (2s limit).' });
    }, 2000);

    worker.onmessage = (e) => {
      clearTimeout(timer);
      worker.terminate();
      URL.revokeObjectURL(url);
      resolve(e.data);
    };
    worker.onerror = (err) => {
      clearTimeout(timer);
      worker.terminate();
      URL.revokeObjectURL(url);
      resolve({ passed: false, summary: err.message || 'Syntax/runtime error in solution.' });
    };
    worker.postMessage('run');
  });
}

export default function ChallengesPage() {
  const navigate = useNavigate();
  const { pushToast } = useToast();
  const queryClient = useQueryClient();
  const { data: res, isLoading, error } = useStarterChallengesQuery(true);
  const challenges = res?.challenges || [];

  const [selectedKey, setSelectedKey] = useState(null);
  const [codeByKey, setCodeByKey] = useState({});
  const [answersByKey, setAnswersByKey] = useState({});
  const [testReport, setTestReport] = useState(null);
  const [aiUsed, setAiUsed] = useState(false);
  const [aiDisclosure, setAiDisclosure] = useState('');
  const [running, setRunning] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const active =
    challenges.find((c) => c.key === selectedKey) || challenges[0] || null;

  useEffect(() => {
    if (active && !selectedKey) {
      setSelectedKey(active.key);
    }
  }, [active, selectedKey]);

  if (isLoading) {
    return (
      <div className={styles.pageWrap}>
        <Skeleton height={280} />
      </div>
    );
  }

  if (error || challenges.length === 0) {
    return (
      <div className={styles.pageWrap}>
        <EmptyState
          icon={Terminal}
          title="Starter Challenges Unavailable"
          description={error?.message || 'Could not load starter challenges.'}
        />
      </div>
    );
  }

  const currentCode = codeByKey[active.key] ?? active.starterCode;
  const currentAnswers = answersByKey[active.key] || ['', ''];

  const handleRunChecks = async () => {
    setRunning(true);
    const result = await runTestsInBrowserWorker(currentCode, active.clientTestsCode);
    setTestReport(result);
    setRunning(false);
    pushToast(result.summary, result.passed ? 'success' : 'error');
  };

  const handleSubmitChallenge = async () => {
    if (!testReport?.passed) {
      return pushToast('Run and pass the browser sandbox checks first.', 'error');
    }
    try {
      setSubmitting(true);
      const payload = {
        code: currentCode,
        clientTestReport: { passed: true, summary: testReport.summary },
        explainAnswers: active.explainPrompts.map((prompt, idx) => ({
          prompt,
          answer: (currentAnswers[idx] || '').trim(),
        })),
        aiUsed,
        aiDisclosure: aiUsed ? aiDisclosure.trim() : '',
      };
      const out = await challengesApi.submit(active.key, payload);
      queryClient.invalidateQueries({ queryKey: queryKeys.challenges });
      queryClient.invalidateQueries({ queryKey: queryKeys.me });
      pushToast('Proof Receipt minted!', 'success');
      if (out?.proofReceipt?._id) {
        navigate(`/proof/${out.proofReceipt._id}`);
      }
    } catch (err) {
      pushToast(err.message || 'Could not submit challenge.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className={styles.pageWrap}>
      <header>
        <span className="eyebrow">
          <i className="eyebrow-dot" /> STARTER PROOF CHALLENGES
        </span>
        <h1 style={{ marginTop: '0.4rem' }}>Earn Your First Independently Verified Proof</h1>
        <p className="field-hint">
          Write solutions in Monaco, execute assertions safely inside an isolated client Web Worker,
          explain your diff, and mint verifiable Proof Receipts for strict hiring gates.
        </p>
      </header>

      <div className={styles.layoutGrid}>
        <div className={styles.challengeList} role="tablist" aria-label="Starter challenges">
          {challenges.map((c) => {
            const isActive = c.key === active.key;
            return (
              <button
                key={c.key}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => {
                  setSelectedKey(c.key);
                  setTestReport(null);
                }}
                className={[styles.challengeItem, isActive ? styles.challengeItemActive : '']
                  .filter(Boolean)
                  .join(' ')}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <strong>{c.title}</strong>
                  <Badge variant={c.completed ? 'success' : 'accent'}>
                    {c.completed ? 'Verified' : `+${c.points} pts`}
                  </Badge>
                </div>
                <small className="field-hint">{c.difficulty} · {c.language}</small>
              </button>
            );
          })}
        </div>

        <section className={styles.workspacePanel}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
            <h2>{active.title}</h2>
            <Badge variant="accent">
              <ShieldCheck size={12} /> +{active.points} pts · Independently Verified
            </Badge>
          </div>
          <p>{active.description}</p>

          <div>
            <strong className="field-label">Acceptance Criteria</strong>
            <ul className={styles.criteriaList}>
              {active.acceptanceCriteria.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </div>

          <div className={styles.editorBox}>
            <Editor
              height="270px"
              language={active.language || 'javascript'}
              theme="vs-dark"
              value={currentCode}
              onChange={(val) =>
                setCodeByKey((prev) => ({ ...prev, [active.key]: val ?? '' }))
              }
              options={{ minimap: { enabled: false }, fontSize: 13 }}
            />
          </div>

          {testReport && (
            <div className={`banner-notice ${testReport.passed ? 'is-success' : 'is-error'}`}>
              {testReport.summary}
            </div>
          )}

          <div className="field-group">
            <span className="field-label">Explain Your Diff (Required)</span>
            {active.explainPrompts.map((prompt, idx) => (
              <div key={prompt} className="field-group" style={{ marginTop: '0.45rem' }}>
                <label htmlFor={`ch-q-${idx}`} className="field-hint">
                  Q{idx + 1}: {prompt}
                </label>
                <textarea
                  id={`ch-q-${idx}`}
                  rows={2}
                  className="field-textarea"
                  placeholder="Concise explanation (min 10 characters)..."
                  value={currentAnswers[idx] || ''}
                  onChange={(e) => {
                    const next = [...currentAnswers];
                    next[idx] = e.target.value;
                    setAnswersByKey((prev) => ({ ...prev, [active.key]: next }));
                  }}
                />
              </div>
            ))}
          </div>

          <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.85rem' }}>
            <input type="checkbox" checked={aiUsed} onChange={(e) => setAiUsed(e.target.checked)} />
            I used AI assistance (allowed — disclose how you verified understanding)
          </label>
          {aiUsed && (
            <input
              className="field-input"
              placeholder="Optional disclosure note (e.g. generated edge case tests with AI)..."
              value={aiDisclosure}
              onChange={(e) => setAiDisclosure(e.target.value)}
            />
          )}

          <div className={styles.actionBar}>
            <Button type="button" variant="secondary" loading={running} onClick={handleRunChecks}>
              <Play size={14} /> Run Browser Sandbox Tests
            </Button>
            <Button type="button" loading={submitting} onClick={handleSubmitChallenge}>
              <CheckCircle2 size={14} /> Submit &amp; Mint Proof Receipt
            </Button>
          </div>
        </section>
      </div>
    </div>
  );
}
