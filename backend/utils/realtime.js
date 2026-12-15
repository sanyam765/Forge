/**
 * Broadcast real-time workspace updates over Socket.IO without crashing
 * if a controller runs outside an HTTP/Socket server context.
 */
function getIo(req) {
  return req?.app?.get ? req.app.get("io") : null;
}

function emitPublic(req, scope, extra = {}) {
  const io = getIo(req);
  if (!io) return;
  io.to("forge:public").emit("forge:update", { scope, ...extra, ts: Date.now() });
}

function emitToUsers(req, userIds = [], scope, extra = {}) {
  const io = getIo(req);
  if (!io || !Array.isArray(userIds)) return;

  const uniqueIds = new Set(
    userIds.map((id) => (id ? String(id) : "")).filter(Boolean)
  );

  for (const id of uniqueIds) {
    io.to(`user:${id}`).emit("forge:update", { scope, ...extra, ts: Date.now() });
  }
}

function emitToAdmin(req, scope, extra = {}) {
  const io = getIo(req);
  if (!io) return;
  io.to("forge:admin").emit("forge:update", { scope, ...extra, ts: Date.now() });
}

function evictUserFromProject(req, projectId, userId, reason) {
  const io = getIo(req);
  io?._forgeHooks?.evictUserFromProject?.(projectId, userId, reason);
}

function evictProject(req, projectId, reason) {
  const io = getIo(req);
  io?._forgeHooks?.evictProject?.(projectId, reason);
}

function evictUserSessions(req, userId, reason) {
  const io = getIo(req);
  io?._forgeHooks?.evictUser?.(userId, reason);
}

module.exports = {
  emitPublic,
  emitToUsers,
  emitToAdmin,
  evictUserFromProject,
  evictProject,
  evictUserSessions,
};
