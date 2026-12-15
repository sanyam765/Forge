const Y = require("yjs");
const FileNode = require("../models/fileNode.model");
const { YjsDocState } = require("../models/fileNode.model");

const docCache = new Map();
const persistTimers = new Map();

function docKey(projectId, fileId) {
  return `${projectId}:${fileId}`;
}

async function getOrHydrateYjsDoc(projectId, fileId) {
  const key = docKey(projectId, fileId);
  if (docCache.has(key)) {
    return docCache.get(key);
  }

  const [persisted, fileNode] = await Promise.all([
    YjsDocState.findOne({ project: projectId, file: fileId }),
    FileNode.findOne({ _id: fileId, project: projectId }).select("content"),
  ]);

  const doc = new Y.Doc();
  if (persisted?.state && persisted.state.length > 0) {
    Y.applyUpdate(doc, new Uint8Array(persisted.state));
  } else if (fileNode?.content) {
    doc.transact(() => {
      doc.getText("monaco").insert(0, fileNode.content);
    }, "hydrate");
  }

  const entry = { doc, dirty: false };
  docCache.set(key, entry);
  return entry;
}

async function persistYjsDocNow(projectId, fileId, userId = null) {
  const key = docKey(projectId, fileId);
  const entry = docCache.get(key);
  if (!entry) return null;

  const stateBytes = Buffer.from(Y.encodeStateAsUpdate(entry.doc));
  entry.dirty = false;
  return YjsDocState.findOneAndUpdate(
    { project: projectId, file: fileId },
    {
      $set: {
        state: stateBytes,
        lastUpdatedBy: userId || null,
      },
      $inc: { version: 1 },
    },
    { upsert: true, returnDocument: "after" }
  );
}

async function applyServerYjsUpdate(projectId, fileId, updateArrayOrBytes, userId = null) {
  const entry = await getOrHydrateYjsDoc(projectId, fileId);
  const bytes = Uint8Array.from(updateArrayOrBytes);
  Y.applyUpdate(entry.doc, bytes);
  entry.dirty = true;

  // Immediate flush for small/active edits while clearing pending debounce timer
  const key = docKey(projectId, fileId);
  if (persistTimers.has(key)) {
    clearTimeout(persistTimers.get(key));
  }
  await persistYjsDocNow(projectId, fileId, userId);
  return entry.doc;
}

async function getEncodedYjsState(projectId, fileId) {
  const entry = await getOrHydrateYjsDoc(projectId, fileId);
  const state = Y.encodeStateAsUpdate(entry.doc);
  return {
    state: Array.from(state),
    text: entry.doc.getText("monaco").toString(),
  };
}

function clearYjsCacheForProject(projectId) {
  const prefix = `${projectId}:`;
  for (const key of docCache.keys()) {
    if (key.startsWith(prefix)) {
      docCache.delete(key);
    }
  }
}

module.exports = {
  getOrHydrateYjsDoc,
  applyServerYjsUpdate,
  persistYjsDocNow,
  getEncodedYjsState,
  clearYjsCacheForProject,
};
