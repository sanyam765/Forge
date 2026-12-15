import { useCallback, useEffect, useRef, useState } from 'react';
import * as Y from 'yjs';
import { projectsApi, workspaceApi } from '../api/client';
import { readAuthUser } from '../utils/auth';
import { ensureRealtimeSocket, useRealtimeSync } from '../utils/realtime';

function applyStringDiffToYText(yText, nextValue, doc) {
  const prevValue = yText.toString();
  if (prevValue === nextValue) return;

  let start = 0;
  const minLen = Math.min(prevValue.length, nextValue.length);
  while (start < minLen && prevValue[start] === nextValue[start]) {
    start += 1;
  }

  let prevEnd = prevValue.length;
  let nextEnd = nextValue.length;
  while (
    prevEnd > start &&
    nextEnd > start &&
    prevValue[prevEnd - 1] === nextValue[nextEnd - 1]
  ) {
    prevEnd -= 1;
    nextEnd -= 1;
  }

  doc.transact(() => {
    if (prevEnd > start) yText.delete(start, prevEnd - start);
    if (nextEnd > start) yText.insert(start, nextValue.slice(start, nextEnd));
  }, 'local');
}

/**
 * Shared real-time IDE + persistent Yjs CRDT + Socket.IO file/comment/snapshot session hook.
 * Keeping Yjs Docs inside this hook ensures Admin receives & catches up on live Candidate
 * edits even while switching between Mission Control, Code Viewer, and Taskboard.
 */
export function useProjectIdeSession(
  projectId,
  { initialFilePath = '', onProjectAdminLoaded, onTasksLoaded, onTaskEvent } = {}
) {
  const [currentUser] = useState(readAuthUser);

  const [project, setProject] = useState(null);
  const [tasks, setTasks] = useState([]);
  const [files, setFiles] = useState([]);
  const [activeFileDetail, setActiveFileDetail] = useState(null);
  const [activeSnapshots, setActiveSnapshots] = useState([]);
  const [draftByFile, setDraftByFile] = useState({});
  const [isWorkspaceAdmin, setIsWorkspaceAdmin] = useState(false);

  const [activeFileId, setActiveFileId] = useState(null);
  const [socketConnected, setSocketConnected] = useState(false);

  const [liveWriters, setLiveWriters] = useState({});
  const [followingUserId, setFollowingUserId] = useState(null);
  const [liveReviewBanner, setLiveReviewBanner] = useState(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const saveTimerRef = useRef(null);
  const activeFileIdRef = useRef(null);
  const activeFilePathRef = useRef('');
  const roomJoinedRef = useRef(false);
  const followingUserRef = useRef(null);
  const isWorkspaceAdminRef = useRef(false);
  const cursorLineRef = useRef(1);
  const yDocsRef = useRef(new Map());
  const remoteTextListenerRef = useRef(null);
  const callbacksRef = useRef({ onProjectAdminLoaded, onTasksLoaded, onTaskEvent });

  useEffect(() => {
    activeFileIdRef.current = activeFileId;
    followingUserRef.current = followingUserId;
    isWorkspaceAdminRef.current = isWorkspaceAdmin;
    callbacksRef.current = { onProjectAdminLoaded, onTasksLoaded, onTaskEvent };
  });

  const showNotice = useCallback((msg) => {
    setNotice(msg);
    setTimeout(() => setNotice(''), 3500);
  }, []);

  const getOrInitYDoc = useCallback(
    (fileId, initialText = '') => {
      if (!fileId) return null;
      if (yDocsRef.current.has(fileId)) {
        const existing = yDocsRef.current.get(fileId);
        if (initialText && existing.yText.length === 0) {
          const realId = existing.doc.clientID;
          existing.doc.clientID = 1;
          existing.doc.transact(() => existing.yText.insert(0, initialText), 'init');
          existing.doc.clientID = realId;
        }
        return existing;
      }

      const doc = new Y.Doc();
      const yText = doc.getText('monaco');
      if (initialText) {
        const realId = doc.clientID;
        doc.clientID = 1; // deterministic baseline clock shared across Admin & Candidate peers
        doc.transact(() => yText.insert(0, initialText), 'init');
        doc.clientID = realId;
      }

      doc.on('update', (update, origin) => {
        if (origin === 'local') {
          if (isWorkspaceAdminRef.current) return;
          const socket = ensureRealtimeSocket(false);
          if (socket) {
            socket.emit('editor:yjs-update', {
              projectId,
              fileId,
              update: Array.from(update),
              cursorLine: cursorLineRef.current,
            });
          }
        } else if (origin === 'remote') {
          const merged = yText.toString();
          setDraftByFile((prev) => (prev[fileId] === merged ? prev : { ...prev, [fileId]: merged }));
          remoteTextListenerRef.current?.(fileId, merged);
        }
      });

      const entry = { doc, yText };
      yDocsRef.current.set(fileId, entry);
      return entry;
    },
    [projectId]
  );

  const requestFileSync = useCallback(
    (fileId) => {
      if (!fileId || !roomJoinedRef.current) return;
      const socket = ensureRealtimeSocket(false);
      if (socket && socket.connected) {
        socket.emit('editor:sync-request', { projectId, fileId });
      }
    },
    [projectId]
  );

  const loadSingleFile = useCallback(
    async (fileId, { forceSyncContent = false } = {}) => {
      if (!fileId) return;
      try {
        const res = await workspaceApi.getFile(projectId, fileId);
        if (res.success && res.file) {
          activeFilePathRef.current = res.file.path || '';
          setActiveFileDetail(res.file);
          setActiveSnapshots(res.snapshots || []);
          const dbContent = res.file.content || '';
          const entry = getOrInitYDoc(fileId, dbContent);
          const currentY = entry ? entry.yText.toString() : dbContent;

          if (forceSyncContent && entry && currentY !== dbContent) {
            applyStringDiffToYText(entry.yText, dbContent, entry.doc);
            setDraftByFile((prev) => ({ ...prev, [fileId]: dbContent }));
            remoteTextListenerRef.current?.(fileId, dbContent);
          } else {
            setDraftByFile((prev) => {
              if (prev[fileId] !== undefined) return prev;
              return { ...prev, [fileId]: entry ? currentY : dbContent };
            });
          }

          if (roomJoinedRef.current) {
            requestFileSync(fileId);
            if (!isWorkspaceAdminRef.current) {
              const sock = ensureRealtimeSocket(false);
              sock?.emit('editor:cursor', {
                projectId,
                fileId: res.file._id,
                filePath: res.file.path || '',
                line: cursorLineRef.current,
              });
            }
          }
        }
      } catch (err) {
        setError(err.message || 'Could not load file contents.');
      }
    },
    [projectId, getOrInitYDoc, requestFileSync]
  );

  const loadInitial = useCallback(async () => {
    try {
      setLoading(true);
      setError('');
      const [projRes, taskRes, fileRes] = await Promise.all([
        projectsApi.getById(projectId),
        workspaceApi.getTasks(projectId),
        workspaceApi.getFiles(projectId),
      ]);

      if (projRes.success) {
        setProject(projRes.project);
      }
      if (taskRes.success) {
        setTasks(taskRes.tasks || []);
        callbacksRef.current.onTasksLoaded?.(taskRes);
      }

      const adminFlag = Boolean(taskRes.isWorkspaceAdmin);
      setIsWorkspaceAdmin(adminFlag);
      isWorkspaceAdminRef.current = adminFlag;
      callbacksRef.current.onProjectAdminLoaded?.(adminFlag, projRes.project);

      if (fileRes.success) {
        const list = fileRes.files || [];
        setFiles(list);
        const requested = initialFilePath
          ? list.find((f) => f.path === initialFilePath)
          : null;
        const initialFile = requested || list[0];
        if (initialFile?._id) {
          setActiveFileId(initialFile._id);
          await loadSingleFile(initialFile._id);
        }
      }
    } catch (err) {
      setError(err.message || 'Unable to load workspace.');
    } finally {
      setLoading(false);
    }
  }, [projectId, initialFilePath, loadSingleFile]);

  useEffect(() => {
    loadInitial();
  }, [loadInitial]);

  useRealtimeSync(['teams', 'projects'], async (payload) => {
    if (!payload.projectId || String(payload.projectId) === String(projectId)) {
      const projRes = await projectsApi.getById(projectId).catch(() => null);
      if (projRes?.success) setProject(projRes.project);
    }
  });

  useEffect(() => {
    const socket = ensureRealtimeSocket(false);
    if (!socket) return undefined;

    const joinRoom = () => {
      setSocketConnected(socket.connected);
      socket.emit('join-project', projectId, () => {
        roomJoinedRef.current = true;
        if (activeFileIdRef.current) {
          socket.emit('editor:sync-request', { projectId, fileId: activeFileIdRef.current });
          if (!isWorkspaceAdminRef.current) {
            socket.emit('editor:cursor', {
              projectId,
              fileId: activeFileIdRef.current,
              filePath: activeFilePathRef.current,
              line: cursorLineRef.current,
            });
          }
        }
      });
    };

    const handleDisconnect = () => {
      roomJoinedRef.current = false;
      setSocketConnected(false);
    };

    if (socket.connected) joinRoom();
    socket.on('connect', joinRoom);
    socket.on('disconnect', handleDisconnect);

    const recordWriterPresence = ({ fileId, filePath, userId, userName, cursorLine, ts }) => {
      if (!userId || (currentUser?._id && String(userId) === String(currentUser._id))) return;
      setLiveWriters((prev) => ({
        ...prev,
        [userId]: {
          ...(prev[userId] || {}),
          userId,
          userName,
          fileId,
          filePath: filePath || prev[userId]?.filePath,
          cursorLine,
          ts: ts || Date.now(),
        },
      }));
    };

    const onYjsUpdate = async ({ fileId, update, userId, userName, cursorLine, ts }) => {
      recordWriterPresence({ fileId, userId, userName, cursorLine, ts });

      if (followingUserRef.current === userId && fileId !== activeFileIdRef.current) {
        setActiveFileId(fileId);
        await loadSingleFile(fileId);
      }

      if (fileId && Array.isArray(update)) {
        if (!yDocsRef.current.has(fileId) && isWorkspaceAdminRef.current) {
          await loadSingleFile(fileId);
        }
        const entry = getOrInitYDoc(fileId, '');
        if (entry) {
          Y.applyUpdate(entry.doc, new Uint8Array(update), 'remote');
        }
      }
    };

    const onSyncRequest = ({ fileId, requesterSocketId }) => {
      if (!fileId || !yDocsRef.current.has(fileId)) return;
      const entry = yDocsRef.current.get(fileId);
      if (!entry || (isWorkspaceAdminRef.current && entry.yText.length === 0)) return;
      socket.emit('editor:sync-state', {
        projectId,
        fileId,
        targetSocketId: requesterSocketId,
        state: Array.from(Y.encodeStateAsUpdate(entry.doc)),
        cursorLine: cursorLineRef.current,
      });
    };

    const onSyncState = ({ fileId, state, userId, userName, cursorLine, ts }) => {
      if (userId) recordWriterPresence({ fileId, userId, userName, cursorLine, ts });
      if (!fileId || !Array.isArray(state)) return;
      const entry = getOrInitYDoc(fileId, '');
      if (entry) {
        Y.applyUpdate(entry.doc, new Uint8Array(state), 'remote');
      }
    };

    const onRemoteCursor = ({ fileId, filePath, userId, userName, line, ts }) => {
      recordWriterPresence({ fileId, filePath, userId, userName, cursorLine: line, ts });
    };

    const onWorkspaceFiles = async (payload) => {
      if (payload?.liveReview && String(payload.projectId) === String(projectId)) {
        const authorId = payload.liveReview.comment?.author;
        if (!currentUser?._id || String(authorId) !== String(currentUser._id)) {
          setLiveReviewBanner(payload.liveReview);
        }
      }
      const fileRes = await workspaceApi.getFiles(projectId).catch(() => null);
      if (fileRes?.success) setFiles(fileRes.files || []);
      if (payload?.fileId && payload.fileId === activeFileIdRef.current) {
        if (payload.action !== 'saved' || isWorkspaceAdminRef.current || followingUserRef.current) {
          loadSingleFile(payload.fileId, { forceSyncContent: payload.action === 'saved' });
        }
      }
    };

    const onWorkspaceTasks = (payload) => {
      if (!payload) return;
      if (payload.action === 'created' && payload.task) {
        setTasks((prev) =>
          prev.some((t) => t._id === payload.task._id) ? prev : [...prev, payload.task]
        );
      } else if (payload.action === 'updated' && payload.task) {
        setTasks((prev) =>
          prev.map((t) => (t._id === payload.task._id ? payload.task : t))
        );
      } else if (payload.action === 'deleted' && payload.taskId) {
        setTasks((prev) => prev.filter((t) => t._id !== payload.taskId));
      }
      callbacksRef.current.onTaskEvent?.(payload);
    };

    socket.on('editor:yjs-update', onYjsUpdate);
    socket.on('editor:sync-request', onSyncRequest);
    socket.on('editor:sync-state', onSyncState);
    socket.on('editor:remote-cursor', onRemoteCursor);
    socket.on('workspace:files', onWorkspaceFiles);
    socket.on('workspace:tasks', onWorkspaceTasks);

    const heartbeatTimer = setInterval(() => {
      if (
        roomJoinedRef.current &&
        socket.connected &&
        !isWorkspaceAdminRef.current &&
        activeFileIdRef.current
      ) {
        socket.emit('editor:cursor', {
          projectId,
          fileId: activeFileIdRef.current,
          filePath: activeFilePathRef.current,
          line: cursorLineRef.current,
        });
      }
    }, 15000);

    const pruneTimer = setInterval(() => {
      const now = Date.now();
      setLiveWriters((prev) => {
        const next = {};
        let changed = false;
        for (const [uid, info] of Object.entries(prev)) {
          if (now - (info.ts || 0) < 45000) next[uid] = info;
          else changed = true;
        }
        return changed ? next : prev;
      });
    }, 5000);

    return () => {
      roomJoinedRef.current = false;
      clearInterval(heartbeatTimer);
      clearInterval(pruneTimer);
      clearTimeout(saveTimerRef.current);
      socket.off('connect', joinRoom);
      socket.off('disconnect', handleDisconnect);
      socket.off('editor:yjs-update', onYjsUpdate);
      socket.off('editor:sync-request', onSyncRequest);
      socket.off('editor:sync-state', onSyncState);
      socket.off('editor:remote-cursor', onRemoteCursor);
      socket.off('workspace:files', onWorkspaceFiles);
      socket.off('workspace:tasks', onWorkspaceTasks);
      socket.emit('leave-project', projectId);
    };
  }, [projectId, currentUser?._id, getOrInitYDoc, loadSingleFile]);

  const activeMeta = files.find((f) => f._id === activeFileId) || null;
  const activeFile =
    activeFileDetail && activeFileDetail._id === activeFileId ? activeFileDetail : activeMeta;
  const draftContent =
    activeFileId && draftByFile[activeFileId] !== undefined
      ? draftByFile[activeFileId]
      : activeFile?.content || '';

  const selectFile = useCallback(
    async (file) => {
      if (!file?._id) return;
      setActiveFileId(file._id);
      await loadSingleFile(file._id);
    },
    [loadSingleFile]
  );

  const handleDraftContentSync = (fileId, nextVal, scheduleSave = false) => {
    setDraftByFile((prev) => ({ ...prev, [fileId]: nextVal }));
    if (scheduleSave && !isWorkspaceAdminRef.current) {
      clearTimeout(saveTimerRef.current);
      saveTimerRef.current = setTimeout(async () => {
        try {
          const res = await workspaceApi.saveFile(projectId, fileId, { content: nextVal });
          if (res.success && res.file && activeFileIdRef.current === fileId) {
            setActiveFileDetail(res.file);
          }
        } catch {
          // non-blocking auto-save
        }
      }, 1200);
    }
  };

  const applyLocalEditorDiff = useCallback(
    (fileId, nextVal, line = 1) => {
      if (isWorkspaceAdminRef.current || !fileId) return;
      cursorLineRef.current = Number(line) || 1;
      const entry = getOrInitYDoc(fileId, nextVal);
      if (entry) {
        applyStringDiffToYText(entry.yText, nextVal, entry.doc);
      }
      handleDraftContentSync(fileId, nextVal, true);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [getOrInitYDoc, projectId]
  );

  const handleCursorLineChange = (line) => {
    cursorLineRef.current = Number(line) || 1;
    const socket = ensureRealtimeSocket(false);
    if (socket && activeFile) {
      socket.emit('editor:cursor', {
        projectId,
        fileId: activeFile._id,
        filePath: activeFile.path,
        line,
      });
    }
  };

  const handleCreateFile = async (filePath) => {
    if (isWorkspaceAdminRef.current) return false;
    try {
      setError('');
      const res = await workspaceApi.createFile(projectId, { path: filePath });
      const listRes = await workspaceApi.getFiles(projectId);
      if (listRes.success) setFiles(listRes.files || []);
      if (res.file) await selectFile(res.file);
      return true;
    } catch (err) {
      setError(err.message || 'Could not create file.');
      return false;
    }
  };

  const handleRenameFile = async (fileId, nextPath) => {
    if (isWorkspaceAdminRef.current) return false;
    try {
      setError('');
      await workspaceApi.renameFile(projectId, fileId, nextPath);
      const listRes = await workspaceApi.getFiles(projectId);
      if (listRes.success) setFiles(listRes.files || []);
      if (activeFileId === fileId) await loadSingleFile(fileId);
      return true;
    } catch (err) {
      setError(err.message || 'Could not rename file.');
      return false;
    }
  };

  const handleDeleteFile = async (fileId) => {
    if (isWorkspaceAdminRef.current) return;
    try {
      setError('');
      await workspaceApi.deleteFile(projectId, fileId);
      const listRes = await workspaceApi.getFiles(projectId);
      const nextFiles = listRes.success ? listRes.files || [] : [];
      setFiles(nextFiles);
      if (activeFileId === fileId && nextFiles[0]) {
        await selectFile(nextFiles[0]);
      }
      showNotice('File removed from workspace.');
    } catch (err) {
      setError(err.message || 'Could not delete file.');
    }
  };

  const handleSaveFile = async (fileId, content, saveSnapshot = false) => {
    if (isWorkspaceAdminRef.current) return;
    try {
      setError('');
      const res = await workspaceApi.saveFile(projectId, fileId, {
        content,
        saveSnapshot,
      });
      if (res.success && res.file) {
        setActiveFileDetail(res.file);
        if (Array.isArray(res.snapshots)) setActiveSnapshots(res.snapshots);
      }
      if (saveSnapshot) showNotice('Snapshot saved to version history.');
    } catch (err) {
      setError(err.message || 'Could not save file.');
    }
  };

  const handleRestoreSnapshot = async (fileId, snapshotId) => {
    if (isWorkspaceAdminRef.current) return;
    try {
      const res = await workspaceApi.restoreSnapshot(projectId, fileId, snapshotId);
      if (res.file) {
        const restored = res.file.content || '';
        setActiveFileDetail(res.file);
        setDraftByFile((prev) => ({ ...prev, [fileId]: restored }));
        const entry = getOrInitYDoc(fileId, '');
        if (entry) applyStringDiffToYText(entry.yText, restored, entry.doc);
        if (Array.isArray(res.snapshots)) setActiveSnapshots(res.snapshots);
      }
      showNotice('Restored file to selected snapshot.');
    } catch (err) {
      setError(err.message || 'Failed to restore snapshot.');
    }
  };

  const handleAddComment = async (fileId, payload) => {
    try {
      setError('');
      const res = await workspaceApi.addComment(projectId, fileId, payload);
      if (res.success && res.file) {
        setActiveFileDetail(res.file);
        setFiles((prev) =>
          prev.map((f) => (f._id === fileId ? { ...f, comments: res.file.comments } : f))
        );
      }
      showNotice(`Live ${payload.severity} posted on Line ${payload.line}.`);
    } catch (err) {
      setError(err.message || 'Failed to post review.');
    }
  };

  const handleResolveComment = async (fileId, commentId) => {
    try {
      const res = await workspaceApi.resolveComment(projectId, fileId, commentId);
      if (res.success && res.file) {
        setActiveFileDetail(res.file);
        setFiles((prev) =>
          prev.map((f) => (f._id === fileId ? { ...f, comments: res.file.comments } : f))
        );
      }
    } catch (err) {
      setError(err.message || 'Could not update review comment.');
    }
  };

  return {
    currentUser,
    project,
    setProject,
    tasks,
    setTasks,
    files,
    activeFile,
    activeSnapshots,
    draftContent,
    isWorkspaceAdmin,
    socketConnected,
    liveWriters,
    followingUserId,
    setFollowingUserId,
    liveReviewBanner,
    setLiveReviewBanner,
    loading,
    error,
    setError,
    notice,
    showNotice,
    remoteTextListenerRef,
    requestFileSync,
    applyLocalEditorDiff,
    selectFile,
    loadSingleFile,
    handleDraftContentSync,
    handleCursorLineChange,
    handleCreateFile,
    handleRenameFile,
    handleDeleteFile,
    handleSaveFile,
    handleRestoreSnapshot,
    handleAddComment,
    handleResolveComment,
  };
}
