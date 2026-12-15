import { useEffect, useMemo, useRef, useState } from 'react';
import Editor, { DiffEditor } from '@monaco-editor/react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Eye,
  FileCode2,
  FilePlus,
  GitCompare,
  History,
  Lock,
  MessageSquare,
  PanelRightClose,
  PanelRightOpen,
  Pencil,
  Radio,
  RotateCcw,
  Save,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { Button, Dialog, DialogContent, Tooltip } from '../../shared/ui';
import { ensureOfflineMonaco, inferMonacoLanguage } from '../../utils/monacoSetup';
import styles from './editor.module.css';

ensureOfflineMonaco();

function getLanguageColor(lang, path = '') {
  const resolved = inferMonacoLanguage(path, lang);
  const map = {
    javascript: 'var(--lang-js)',
    typescript: 'var(--lang-ts)',
    python: 'var(--lang-py)',
    java: 'var(--lang-java)',
    cpp: 'var(--lang-cpp)',
    c: 'var(--lang-c)',
    css: 'var(--lang-css)',
    markdown: 'var(--lang-md)',
    json: 'var(--lang-json)',
    html: 'var(--lang-html)',
  };
  return map[resolved] || 'var(--lang-default)';
}

export default function VsCodeWorkbench({
  projectTitle,
  files = [],
  activeFile,
  activeSnapshots = [],
  onSelectFile,
  onCreateFile,
  onRenameFile,
  onDeleteFile,
  onSaveFile,
  onRestoreSnapshot,
  onAddComment,
  onResolveComment,
  draftContent,
  onApplyLocalEdit,
  onRequestFileSync,
  onCursorLineChange,
  remoteTextListenerRef,
  liveWriters = {},
  followingUserId,
  onToggleFollowUser,
  liveReviewBanner,
  onDismissBanner,
  isWorkspaceAdmin = false,
  readOnlyCode = false,
  isReadOnlyRole = false,
  canPostReview = true,
  socketConnected = false,
}) {
  const [openTabIds, setOpenTabIds] = useState([]);
  const [newFilePath, setNewFilePath] = useState('');
  const [showNewFileInput, setShowNewFileInput] = useState(false);
  const [renamingId, setRenamingId] = useState(null);
  const [renameText, setRenameText] = useState('');
  const [inspectorTab, setInspectorTab] = useState('reviews');
  const [inspectorOpen, setInspectorOpen] = useState(true);
  const [cursorPos, setCursorPos] = useState({ line: 1, col: 1 });
  const [commentLine, setCommentLine] = useState(1);
  const [commentSeverity, setCommentSeverity] = useState('suggestion');
  const [commentText, setCommentText] = useState('');
  const [savingSnap, setSavingSnap] = useState(false);
  const [postingComment, setPostingComment] = useState(false);

  const [showQuickOpen, setShowQuickOpen] = useState(false);
  const [quickQuery, setQuickQuery] = useState('');
  const [diffSnapshot, setDiffSnapshot] = useState(null);

  const editorRef = useRef(null);
  const cursorLineRef = useRef(1);
  const applyingRemoteRef = useRef(false);
  const activeFileId = activeFile?._id || null;

  const writerList = Object.values(liveWriters);
  const isCodeLocked = Boolean(readOnlyCode || isReadOnlyRole);
  const isReadOnly = Boolean(followingUserId) || isCodeLocked;
  const allowReviewPost = canPostReview && !isReadOnlyRole;

  useEffect(() => {
    if (!activeFileId) return;
    setOpenTabIds((prev) => (prev.includes(activeFileId) ? prev : [...prev, activeFileId]));
    onRequestFileSync?.(activeFileId);
  }, [activeFileId, onRequestFileSync]);

  useEffect(() => {
    if (!remoteTextListenerRef) return undefined;
    remoteTextListenerRef.current = (fileId, mergedText) => {
      if (editorRef.current && activeFileId === fileId) {
        const model = editorRef.current.getModel();
        if (model && model.getValue() !== mergedText) {
          applyingRemoteRef.current = true;
          const pos = editorRef.current.getPosition();
          model.setValue(mergedText);
          if (pos) editorRef.current.setPosition(pos);
          applyingRemoteRef.current = false;
        }
      }
    };
    return () => {
      remoteTextListenerRef.current = null;
    };
  }, [remoteTextListenerRef, activeFileId]);

  const watchedWriter = followingUserId ? liveWriters[followingUserId] : null;
  useEffect(() => {
    if (!watchedWriter || !editorRef.current) return;
    if (watchedWriter.fileId === activeFileId && watchedWriter.cursorLine) {
      editorRef.current.revealLineInCenter(watchedWriter.cursorLine);
    }
  }, [watchedWriter, activeFileId]);

  useEffect(() => {
    const onKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === 'p' || e.key.toLowerCase() === 'k')) {
        e.preventDefault();
        setShowQuickOpen((v) => !v);
        setQuickQuery('');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const openedFiles = openTabIds
    .map((id) => files.find((f) => f._id === id))
    .filter(Boolean);

  const quickFilteredFiles = useMemo(() => {
    const q = quickQuery.trim().toLowerCase();
    if (!q) return files;
    return files.filter((f) => f.path.toLowerCase().includes(q));
  }, [files, quickQuery]);

  const closeTab = (e, fileId) => {
    e.stopPropagation();
    const remaining = openTabIds.filter((id) => id !== fileId);
    setOpenTabIds(remaining);
    if (activeFileId === fileId) {
      const next = remaining[remaining.length - 1] || files[0]?._id;
      const nextFile = files.find((f) => f._id === next);
      if (nextFile) onSelectFile(nextFile);
    }
  };

  const jumpToLine = (line) => {
    const ln = Math.max(1, Number(line) || 1);
    setCommentLine(ln);
    if (editorRef.current) {
      editorRef.current.revealLineInCenter(ln);
      editorRef.current.setPosition({ lineNumber: ln, column: 1 });
      editorRef.current.focus();
    }
  };

  const handleEditorMount = (editor) => {
    editorRef.current = editor;
    editor.onDidChangeCursorPosition((e) => {
      const ln = e.position.lineNumber;
      const col = e.position.column;
      cursorLineRef.current = ln;
      setCursorPos({ line: ln, col });
      setCommentLine(ln);
      onCursorLineChange?.(ln);
    });
  };

  const handleLocalMonacoChange = (value) => {
    if (applyingRemoteRef.current || isReadOnly || !activeFileId) return;
    onApplyLocalEdit?.(activeFileId, value ?? '', cursorLineRef.current);
  };

  const handleCreateSubmit = async (e) => {
    e.preventDefault();
    const clean = newFilePath.trim();
    if (!clean) return;
    const ok = await onCreateFile(clean);
    if (ok) {
      setNewFilePath('');
      setShowNewFileInput(false);
    }
  };

  const handleRenameSubmit = async (e, fileId) => {
    e.preventDefault();
    if (!renameText.trim()) return;
    const ok = await onRenameFile?.(fileId, renameText.trim());
    if (ok) {
      setRenamingId(null);
      setRenameText('');
    }
  };

  const handleSnapshotSubmit = async () => {
    if (!activeFile || savingSnap) return;
    setSavingSnap(true);
    try {
      await onSaveFile(activeFile._id, draftContent, true);
    } finally {
      setSavingSnap(false);
    }
  };

  const handlePostComment = async (e) => {
    e.preventDefault();
    if (!activeFile || !commentText.trim() || postingComment) return;
    setPostingComment(true);
    try {
      await onAddComment(activeFile._id, {
        line: Number(commentLine) || 1,
        severity: commentSeverity,
        text: commentText.trim(),
      });
      setCommentText('');
    } finally {
      setPostingComment(false);
    }
  };

  const isDirty = activeFile ? draftContent !== (activeFile.content || '') : false;
  const openComments = (activeFile?.comments || []).filter((c) => !c.resolved);
  const resolvedComments = (activeFile?.comments || []).filter((c) => c.resolved);

  return (
    <div className={styles.workbench}>
      {/* Left Explorer + Admin-only Live Surveillance Rail */}
      <aside className={styles.explorer}>
        <div className={styles.paneHeader}>
          <span>EXPLORER</span>
          <div className={styles.paneActions}>
            <Tooltip content="Quick Open (Ctrl+P)">
              <button
                type="button"
                className={styles.iconBtn}
                onClick={() => setShowQuickOpen(true)}
                aria-label="Quick Open"
              >
                <Search size={14} />
              </button>
            </Tooltip>
            {!isCodeLocked && (
              <Tooltip content="New File">
                <button
                  type="button"
                  className={styles.iconBtn}
                  onClick={() => setShowNewFileInput((v) => !v)}
                  aria-label="New File"
                >
                  <FilePlus size={15} />
                </button>
              </Tooltip>
            )}
          </div>
        </div>

        <div className={styles.projectRoot}>{(projectTitle || 'WORKSPACE').toUpperCase()}</div>

        {showNewFileInput && (
          <form onSubmit={handleCreateSubmit} className={styles.miniForm}>
            <input
              autoFocus
              className={styles.miniInput}
              placeholder="e.g. src/App.java, main.cpp, app.c, index.js"
              value={newFilePath}
              onChange={(e) => setNewFilePath(e.target.value)}
            />
            <button type="submit" className={styles.miniBtn}>
              Add
            </button>
          </form>
        )}

        <div className={styles.fileTree}>
          {files.map((file) => {
            const active = file._id === activeFile?._id;
            const fileWriters = writerList.filter((w) => w.fileId === file._id);
            const reviewCount = (file.comments || []).filter((c) => !c.resolved).length;

            if (renamingId === file._id) {
              return (
                <form
                  key={file._id}
                  onSubmit={(e) => handleRenameSubmit(e, file._id)}
                  className={styles.miniForm}
                >
                  <input
                    autoFocus
                    className={styles.miniInput}
                    value={renameText}
                    onChange={(e) => setRenameText(e.target.value)}
                    onBlur={() => setRenamingId(null)}
                  />
                </form>
              );
            }

            return (
              <div
                key={file._id}
                className={[styles.fileRow, active ? styles.fileRowActive : '']
                  .filter(Boolean)
                  .join(' ')}
              >
                <button
                  type="button"
                  className={styles.fileItem}
                  onClick={() => onSelectFile(file)}
                >
                  <span
                    className={styles.langDot}
                    style={{ background: getLanguageColor(file.language, file.path) }}
                  />
                  <span className={styles.fileName}>{file.path}</span>
                  {isWorkspaceAdmin && fileWriters.length > 0 && (
                    <span className={styles.typingBadge}>CRDT</span>
                  )}
                  {reviewCount > 0 && <span className={styles.reviewCount}>{reviewCount}</span>}
                </button>
                {!isCodeLocked && (
                  <div className={styles.fileHoverActions}>
                    <button
                      type="button"
                      className={styles.iconBtn}
                      aria-label={`Rename ${file.path}`}
                      onClick={() => {
                        setRenamingId(file._id);
                        setRenameText(file.path);
                      }}
                    >
                      <Pencil size={12} />
                    </button>
                    {files.length > 1 && (
                      <button
                        type="button"
                        className={`${styles.iconBtn} ${styles.iconBtnDanger}`}
                        aria-label={`Delete ${file.path}`}
                        onClick={() => {
                          if (window.confirm(`Delete "${file.path}"?`)) onDeleteFile?.(file._id);
                        }}
                      >
                        <Trash2 size={12} />
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {isWorkspaceAdmin && (
          <div className={styles.livePanel}>
            <div className={styles.paneHeader}>
              <span>WRITING LIVE ({writerList.length})</span>
              <Radio size={13} className={writerList.length > 0 ? styles.liveRadioOn : ''} />
            </div>
            {writerList.length === 0 ? (
              <p className={styles.emptyHint}>No contributors typing right now.</p>
            ) : (
              <div className={styles.writersList}>
                {writerList.map((w) => {
                  const isFollowing = followingUserId === w.userId;
                  return (
                    <div key={w.userId} className={styles.writerRow}>
                      <div className={styles.writerMeta}>
                        <strong>{w.userName}</strong>
                        <small>
                          {w.filePath || 'editor'} · Ln {w.cursorLine || 1}
                        </small>
                      </div>
                      <button
                        type="button"
                        className={[styles.followBtn, isFollowing ? styles.followBtnActive : '']
                          .filter(Boolean)
                          .join(' ')}
                        onClick={() => onToggleFollowUser(w)}
                      >
                        <Eye size={12} /> {isFollowing ? 'Stop' : 'Watch'}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </aside>

      {/* Center Monaco Editor Area */}
      <div className={styles.editorCol}>
        <div className={styles.tabsBar}>
          <div className={styles.tabsScroll}>
            {openedFiles.map((file) => {
              const isActive = file._id === activeFile?._id;
              return (
                <div
                  key={file._id}
                  role="tab"
                  tabIndex={0}
                  aria-selected={isActive}
                  className={[styles.tab, isActive ? styles.tabActive : '']
                    .filter(Boolean)
                    .join(' ')}
                  onClick={() => onSelectFile(file)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') onSelectFile(file);
                  }}
                >
                  <span
                    className={styles.langDot}
                    style={{ background: getLanguageColor(file.language, file.path) }}
                  />
                  <span>{file.path}</span>
                  {isActive && isDirty && <span className={styles.dirtyDot} />}
                  {openedFiles.length > 1 && (
                    <button
                      type="button"
                      className={styles.tabClose}
                      onClick={(e) => closeTab(e, file._id)}
                      aria-label={`Close ${file.path}`}
                    >
                      <X size={12} />
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          <div className={styles.tabsActions}>
            <button
              type="button"
              className={styles.miniBtn}
              onClick={() => setShowQuickOpen(true)}
            >
              Ctrl+P
            </button>
            {activeFile && !isReadOnly && (
              <Button size="sm" variant="secondary" loading={savingSnap} onClick={handleSnapshotSubmit}>
                <Save size={13} /> Save Snapshot
              </Button>
            )}
            <Tooltip content={inspectorOpen ? 'Hide Inspector' : 'Show Inspector'}>
              <button
                type="button"
                className={styles.iconBtn}
                onClick={() => setInspectorOpen((v) => !v)}
                aria-label="Toggle review inspector"
              >
                {inspectorOpen ? <PanelRightClose size={16} /> : <PanelRightOpen size={16} />}
              </button>
            </Tooltip>
          </div>
        </div>

        {activeFile && (
          <div className={styles.breadcrumb}>
            <FileCode2 size={13} />
            <span>{activeFile.path}</span>
            <span>/</span>
            <span>v{activeFile.version}</span>
            <span>·</span>
            <span>Yjs CRDT + Offline Monaco</span>
            {isReadOnly && (
              <span className={styles.followingPill}>
                <Lock size={12} />
                {followingUserId && liveWriters[followingUserId]
                  ? `Live Watch: ${liveWriters[followingUserId].userName}`
                  : isWorkspaceAdmin
                  ? 'Admin Read-Only Review Mode'
                  : 'Read-Only Mode'}
              </span>
            )}
          </div>
        )}

        {liveReviewBanner && (
          <div className={styles.reviewToast}>
            <div className={styles.reviewToastBody}>
              <AlertCircle size={15} />
              <span>
                <strong>
                  {liveReviewBanner.comment?.authorName} ({liveReviewBanner.comment?.authorRole})
                </strong>{' '}
                reviewed <code>{liveReviewBanner.filePath}:{liveReviewBanner.comment?.line}</code>:{' '}
                &ldquo;{liveReviewBanner.comment?.text}&rdquo;
              </span>
            </div>
            <div className={styles.tabsActions}>
              <button
                type="button"
                className={styles.miniBtn}
                onClick={() => {
                  const target = files.find((f) => f._id === liveReviewBanner.fileId);
                  if (target) onSelectFile(target);
                  setTimeout(() => jumpToLine(liveReviewBanner.comment?.line), 60);
                }}
              >
                Jump to Line
              </button>
              <button
                type="button"
                className={styles.iconBtn}
                onClick={onDismissBanner}
                aria-label="Dismiss banner"
              >
                <X size={14} />
              </button>
            </div>
          </div>
        )}

        <div className={styles.monacoWrap}>
          {activeFile ? (
            <Editor
              height="100%"
              theme="vs-dark"
              path={activeFile.path}
              language={inferMonacoLanguage(activeFile.path, activeFile.language)}
              value={draftContent}
              onMount={handleEditorMount}
              onChange={handleLocalMonacoChange}
              options={{
                readOnly: isReadOnly,
                fontSize: 14,
                fontFamily: "'JetBrains Mono', 'Fira Code', Consolas, monospace",
                minimap: { enabled: true },
                automaticLayout: true,
                scrollBeyondLastLine: false,
                wordWrap: 'on',
                tabSize: 2,
                padding: { top: 12, bottom: 12 },
                smoothScrolling: true,
                cursorBlinking: 'smooth',
                quickSuggestions: { other: true, comments: false, strings: true },
                suggestOnTriggerCharacters: true,
                wordBasedSuggestions: 'currentDocument',
                snippetSuggestions: 'top',
                tabCompletion: 'on',
                acceptSuggestionOnEnter: 'on',
                parameterHints: { enabled: true },
                autoClosingBrackets: 'always',
                autoClosingQuotes: 'always',
                formatOnType: true,
              }}
            />
          ) : (
            <div className={styles.emptyEditor}>Select or create a file from Explorer.</div>
          )}
        </div>

        <footer className={styles.statusBar}>
          <div className={styles.statusGroup}>
            <span className={socketConnected ? styles.connReady : styles.connOff}>
              {socketConnected ? 'YJS + SOCKET READY' : 'RECONNECTING...'}
            </span>
            <span>{activeFile?.path || 'No file open'}</span>
            <span>
              {isCodeLocked
                ? 'Read-Only Review'
                : isDirty
                ? 'Auto-saving...'
                : 'Synced to MongoDB'}
            </span>
          </div>
          <div className={styles.statusGroup}>
            <span>
              Ln {cursorPos.line}, Col {cursorPos.col}
            </span>
            <span>{inferMonacoLanguage(activeFile?.path, activeFile?.language).toUpperCase()}</span>
            <span>OFFLINE BUNDLED</span>
          </div>
        </footer>
      </div>

      {/* Right Review & Snapshot Inspector */}
      {inspectorOpen && (
        <aside className={styles.inspector}>
          <div className={styles.inspectorTabs}>
            <button
              type="button"
              className={[
                styles.inspectorTab,
                inspectorTab === 'reviews' ? styles.inspectorTabActive : '',
              ]
                .filter(Boolean)
                .join(' ')}
              onClick={() => setInspectorTab('reviews')}
            >
              <MessageSquare size={14} /> Reviews ({openComments.length})
            </button>
            <button
              type="button"
              className={[
                styles.inspectorTab,
                inspectorTab === 'snapshots' ? styles.inspectorTabActive : '',
              ]
                .filter(Boolean)
                .join(' ')}
              onClick={() => setInspectorTab('snapshots')}
            >
              <History size={14} /> Snapshots ({activeSnapshots.length})
            </button>
          </div>

          {inspectorTab === 'reviews' && (
            <div className={styles.inspectorBody}>
              {allowReviewPost && (
                <form onSubmit={handlePostComment} className={styles.reviewForm}>
                  <div className={styles.reviewRow}>
                    <label>
                      Line
                      <input
                        type="number"
                        min={1}
                        className={styles.miniInput}
                        value={commentLine}
                        onChange={(e) => setCommentLine(e.target.value)}
                      />
                    </label>
                    <label>
                      Type
                      <select
                        className={styles.miniInput}
                        value={commentSeverity}
                        onChange={(e) => setCommentSeverity(e.target.value)}
                      >
                        <option value="suggestion">Suggestion</option>
                        <option value="blocker">Blocker</option>
                        <option value="praise">Praise</option>
                      </select>
                    </label>
                  </div>
                  <textarea
                    rows={2}
                    className={styles.miniInput}
                    placeholder={
                      isWorkspaceAdmin
                        ? 'Review while contributor types (notifies live)...'
                        : 'Ask a question or leave a line note...'
                    }
                    value={commentText}
                    onChange={(e) => setCommentText(e.target.value)}
                  />
                  <Button type="submit" size="sm" loading={postingComment}>
                    <Sparkles size={13} /> Post Live Line Review
                  </Button>
                </form>
              )}

              <div className={styles.commentsList}>
                {openComments.length === 0 && resolvedComments.length === 0 ? (
                  <p className={styles.emptyHint}>
                    Click any line in Monaco and leave a live review comment.
                  </p>
                ) : (
                  <>
                    {openComments.map((c) => (
                      <div
                        key={c._id}
                        className={[
                          styles.commentCard,
                          c.severity === 'blocker' ? styles.commentBlocker : '',
                          c.severity === 'praise' ? styles.commentPraise : '',
                        ]
                          .filter(Boolean)
                          .join(' ')}
                      >
                        <div className={styles.commentMetaRow}>
                          <button
                            type="button"
                            className={styles.lineLink}
                            onClick={() => jumpToLine(c.line)}
                          >
                            Line {c.line}
                          </button>
                          <span className={styles.severityTag}>{c.severity || 'suggestion'}</span>
                        </div>
                        <p className={styles.commentText}>{c.text}</p>
                        <div className={styles.commentFoot}>
                          <span>
                            {c.authorName} · {c.authorRole || 'Member'}
                          </span>
                          <button
                            type="button"
                            className={styles.resolveBtn}
                            onClick={() => onResolveComment(activeFile._id, c._id)}
                          >
                            <Check size={12} /> Resolve
                          </button>
                        </div>
                      </div>
                    ))}

                    {resolvedComments.length > 0 && (
                      <div className={styles.commentsList}>
                        <small className="field-hint">Resolved ({resolvedComments.length})</small>
                        {resolvedComments.map((c) => (
                          <div
                            key={c._id}
                            className={`${styles.commentCard} ${styles.commentResolved}`}
                          >
                            <div className={styles.commentMetaRow}>
                              <button
                                type="button"
                                className={styles.lineLink}
                                onClick={() => jumpToLine(c.line)}
                              >
                                Line {c.line}
                              </button>
                              <CheckCircle2 size={13} />
                            </div>
                            <p className={styles.commentText}>{c.text}</p>
                            <div className={styles.commentFoot}>
                              <span>{c.authorName}</span>
                              <button
                                type="button"
                                className={styles.resolveBtn}
                                onClick={() => onResolveComment(activeFile._id, c._id)}
                              >
                                Reopen
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </>
                )}
              </div>
            </div>
          )}

          {inspectorTab === 'snapshots' && (
            <div className={styles.inspectorBody}>
              {activeSnapshots.length === 0 ? (
                <p className={styles.emptyHint}>
                  Click &ldquo;Save Snapshot&rdquo; to capture a restorable checkpoint of this file.
                </p>
              ) : (
                <div className={styles.commentsList}>
                  {activeSnapshots.map((s) => (
                    <div key={s._id} className={styles.commentCard}>
                      <strong>{s.summary}</strong>
                      <small className="field-hint">
                        {s.savedByName} · {new Date(s.createdAt || s.savedAt).toLocaleString()}
                      </small>
                      <div className={styles.paneActions}>
                        <button
                          type="button"
                          className={styles.miniBtn}
                          onClick={() => setDiffSnapshot(s)}
                        >
                          <GitCompare size={12} /> Compare Diff
                        </button>
                        {!isCodeLocked && (
                          <button
                            type="button"
                            className={styles.miniBtn}
                            onClick={() => onRestoreSnapshot(activeFile._id, s._id)}
                          >
                            <RotateCcw size={12} /> Restore
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </aside>
      )}

      {/* Radix Accessible Quick Open Palette */}
      <Dialog open={showQuickOpen} onOpenChange={setShowQuickOpen}>
        <DialogContent kicker="QUICK OPEN (CTRL+P)" title="Jump to workspace file">
          <input
            autoFocus
            className="field-input"
            placeholder="Type filename to jump..."
            value={quickQuery}
            onChange={(e) => setQuickQuery(e.target.value)}
          />
          <div className={styles.quickList}>
            {quickFilteredFiles.map((f) => (
              <button
                key={f._id}
                type="button"
                className={styles.fileItem}
                onClick={() => {
                  onSelectFile(f);
                  setShowQuickOpen(false);
                }}
              >
                <span
                  className={styles.langDot}
                  style={{ background: getLanguageColor(f.language, f.path) }}
                />
                <span>{f.path}</span>
              </button>
            ))}
          </div>
        </DialogContent>
      </Dialog>

      {/* Radix Accessible Snapshot Diff Preview */}
      <Dialog open={Boolean(diffSnapshot && activeFile)} onOpenChange={(open) => !open && setDiffSnapshot(null)}>
        <DialogContent
          wide
          kicker="SNAPSHOT DIFF PREVIEW"
          title={
            diffSnapshot && activeFile
              ? `${diffSnapshot.summary} vs Current ${activeFile.path}`
              : 'Diff'
          }
        >
          {diffSnapshot && activeFile && (
            <>
              <div className={styles.diffBox}>
                <DiffEditor
                  height="100%"
                  theme="vs-dark"
                  language={inferMonacoLanguage(activeFile.path, activeFile.language)}
                  original={diffSnapshot.content || ''}
                  modified={draftContent || ''}
                  options={{ readOnly: true, renderSideBySide: true, automaticLayout: true }}
                />
              </div>
              <div className={styles.modalFooter}>
                {!isCodeLocked && (
                  <Button
                    onClick={async () => {
                      await onRestoreSnapshot(activeFile._id, diffSnapshot._id);
                      setDiffSnapshot(null);
                    }}
                  >
                    <RotateCcw size={14} /> Restore This Snapshot
                  </Button>
                )}
                <Button variant="ghost" onClick={() => setDiffSnapshot(null)}>
                  Close
                </Button>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
