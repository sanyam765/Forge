const { Server } = require("socket.io");
const jwt = require("jsonwebtoken");
const mongoose = require("mongoose");
const User = require("../models/user.model");
const getJwtSecret = require("../config/jwt");
const {
  verifyProjectMemberAccess,
  createAndPopulateMessage,
} = require("../utils/teamAccess");
const { applyServerYjsUpdate, getEncodedYjsState } = require("../services/yjs.service");

const ALLOWED_ORIGINS = [
  ...(process.env.CLIENT_URL || "")
    .split(",")
    .map((u) => u.trim().replace(/\/$/, ""))
    .filter(Boolean),
  "http://localhost:5173",
  "http://127.0.0.1:5173",
  "http://localhost:5174",
  "http://127.0.0.1:5174",
  "http://localhost:5175",
  "http://127.0.0.1:5175",
  "http://localhost:4173",
];

const ACCESS_CACHE_TTL_MS = 2000;
const MAX_EDITOR_PAYLOAD_BYTES = 256 * 1024;

function payloadByteLength(val) {
  if (val == null) return 0;
  if (typeof val === "string") return Buffer.byteLength(val, "utf8");
  if (Buffer.isBuffer(val) || ArrayBuffer.isView(val)) return val.byteLength;
  try {
    return Buffer.byteLength(JSON.stringify(val), "utf8");
  } catch {
    return MAX_EDITOR_PAYLOAD_BYTES + 1;
  }
}

function initChatSocket(httpServer) {
  const io = new Server(httpServer, {
    maxHttpBufferSize: 512 * 1024,
    cors: {
      origin: (origin, callback) => {
        if (!origin || ALLOWED_ORIGINS.includes(origin)) {
          return callback(null, true);
        }
        return callback(new Error("Origin not allowed by Socket.IO CORS."));
      },
      methods: ["GET", "POST"],
    },
  });

  const roomPresence = new Map();

  const getOnlineUserIds = (projectId) => {
    const usersMap = roomPresence.get(projectId);
    return usersMap ? Array.from(usersMap.keys()) : [];
  };

  const addPresence = (projectId, userId, socketId) => {
    if (!roomPresence.has(projectId)) {
      roomPresence.set(projectId, new Map());
    }
    const usersMap = roomPresence.get(projectId);
    if (!usersMap.has(userId)) {
      usersMap.set(userId, new Set());
    }
    usersMap.get(userId).add(socketId);
  };

  const removePresence = (projectId, userId, socketId) => {
    const usersMap = roomPresence.get(projectId);
    if (!usersMap) return;
    const sockets = usersMap.get(userId);
    if (!sockets) return;
    sockets.delete(socketId);
    if (sockets.size === 0) usersMap.delete(userId);
    if (usersMap.size === 0) roomPresence.delete(projectId);
  };

  const authorizeProjectSocket = async (socket, rawProjectId, { forceDb = false } = {}) => {
    if (!socket.user) throw new Error("Authentication required.");
    const projectId = rawProjectId ? String(rawProjectId) : "";
    if (!mongoose.isValidObjectId(projectId)) {
      throw new Error("Invalid project ID.");
    }

    const now = Date.now();
    const cached = socket.accessCache?.get(projectId);
    if (!forceDb && cached && now - cached.verifiedAt < ACCESS_CACHE_TTL_MS) {
      return projectId;
    }

    const freshUser = await User.findById(socket.user._id).select("role tokenVersion name");
    if (!freshUser) {
      throw new Error("Account no longer exists.");
    }
    if (socket.tokenVersion !== undefined && socket.tokenVersion !== (freshUser.tokenVersion ?? 0)) {
      throw new Error("Session expired.");
    }
    socket.user = freshUser;

    await verifyProjectMemberAccess(projectId, freshUser);
    socket.accessCache?.set(projectId, { verifiedAt: now });
    return projectId;
  };

  const evictUserFromProject = (rawProjectId, rawUserId, reason = "Access revoked.") => {
    const projectId = rawProjectId ? String(rawProjectId) : "";
    const targetUserId = rawUserId ? String(rawUserId) : "";
    if (!projectId || !targetUserId) return;

    const roomName = `project:${projectId}`;
    for (const [, sock] of io.sockets.sockets) {
      if (sock.user && String(sock.user._id) === targetUserId) {
        sock.accessCache?.delete(projectId);
        if (sock.joinedProjects?.has(projectId) || sock.rooms.has(roomName)) {
          sock.emit("project:evicted", { projectId, reason });
          sock.leave(roomName);
          sock.joinedProjects?.delete(projectId);
        }
        removePresence(projectId, targetUserId, sock.id);
      }
    }
    io.to(roomName).emit("room-online-users", getOnlineUserIds(projectId));
  };

  const evictProject = (rawProjectId, reason = "Project was deleted.") => {
    const projectId = rawProjectId ? String(rawProjectId) : "";
    if (!projectId) return;
    const roomName = `project:${projectId}`;
    for (const [, sock] of io.sockets.sockets) {
      sock.accessCache?.delete(projectId);
      if (sock.joinedProjects?.has(projectId) || sock.rooms.has(roomName)) {
        sock.emit("project:evicted", { projectId, reason });
        sock.leave(roomName);
        sock.joinedProjects?.delete(projectId);
      }
    }
    roomPresence.delete(projectId);
  };

  const evictUser = (rawUserId, reason = "Session revoked.") => {
    const targetUserId = rawUserId ? String(rawUserId) : "";
    if (!targetUserId) return;
    for (const [, sock] of io.sockets.sockets) {
      if (sock.user && String(sock.user._id) === targetUserId) {
        for (const projectId of sock.joinedProjects || []) {
          sock.emit("project:evicted", { projectId, reason });
          sock.leave(`project:${projectId}`);
          removePresence(projectId, targetUserId, sock.id);
          io.to(`project:${projectId}`).emit("room-online-users", getOnlineUserIds(projectId));
        }
        sock.joinedProjects?.clear();
        sock.accessCache?.clear();
        sock.disconnect(true);
      }
    }
  };

  io._forgeHooks = {
    evictUserFromProject,
    evictProject,
    evictUser,
  };

  io.use(async (socket, next) => {
    try {
      const token = socket.handshake.auth?.token;
      const isGuestFeed = socket.handshake.auth?.guest === true;

      if (!token) {
        if (isGuestFeed) {
          socket.user = null;
          socket.tokenVersion = undefined;
          socket.joinedProjects = new Set();
          socket.accessCache = new Map();
          return next();
        }
        return next(new Error("Authentication required."));
      }

      const secret = getJwtSecret();
      if (!secret) {
        return next(new Error("Authentication required."));
      }

      const decoded = jwt.verify(token, secret);
      if (decoded.purpose) {
        return next(new Error("Incomplete authentication token."));
      }

      const userId = decoded.sub || decoded.id;
      const user = await User.findById(userId).select("-password");
      if (!user) {
        return next(new Error("User not found."));
      }
      if (decoded.tv !== undefined && decoded.tv !== (user.tokenVersion ?? 0)) {
        return next(new Error("Session expired after a password change."));
      }

      socket.user = user;
      socket.tokenVersion = decoded.tv ?? (user.tokenVersion ?? 0);
      socket.joinedProjects = new Set();
      socket.accessCache = new Map();
      next();
    } catch {
      next(new Error("Invalid or expired authentication token."));
    }
  });

  io.on("connection", (socket) => {
    socket.join("forge:public");
    const userId = socket.user ? String(socket.user._id) : null;

    let msgWindowStart = Date.now();
    let msgWindowCount = 0;
    let editorWindowStart = Date.now();
    let editorWindowCount = 0;
    let joinWindowStart = Date.now();
    let joinWindowCount = 0;

    const allowEditorEvent = () => {
      const now = Date.now();
      if (now - editorWindowStart > 5000) {
        editorWindowStart = now;
        editorWindowCount = 0;
      }
      editorWindowCount += 1;
      return editorWindowCount <= 150;
    };

    if (socket.user) {
      socket.join(`user:${userId}`);
      if (socket.user.role === "admin") {
        socket.join("forge:admin");
      }
    }

    socket.on("join-project", async (rawProjectId, ack) => {
      try {
        const now = Date.now();
        if (now - joinWindowStart > 30000) {
          joinWindowStart = now;
          joinWindowCount = 0;
        }
        joinWindowCount += 1;
        if (joinWindowCount > 20) {
          throw new Error("Too many room join requests.");
        }

        const projectId = await authorizeProjectSocket(socket, rawProjectId, { forceDb: true });
        const roomName = `project:${projectId}`;
        socket.join(roomName);
        socket.joinedProjects.add(projectId);
        addPresence(projectId, userId, socket.id);

        const onlineUserIds = getOnlineUserIds(projectId);
        io.to(roomName).emit("room-online-users", onlineUserIds);
        if (typeof ack === "function") ack({ success: true, onlineUserIds });
      } catch (err) {
        if (typeof ack === "function") {
          ack({ success: false, message: err.message || "Could not join chat room." });
        }
      }
    });

    socket.on("leave-project", (rawProjectId) => {
      if (!socket.user || !userId || !rawProjectId) return;
      const projectId = String(rawProjectId);
      const roomName = `project:${projectId}`;
      socket.leave(roomName);
      socket.joinedProjects.delete(projectId);
      socket.accessCache?.delete(projectId);
      removePresence(projectId, userId, socket.id);
      io.to(roomName).emit("room-online-users", getOnlineUserIds(projectId));
    });

    socket.on("send-message", async (payload = {}, ack) => {
      try {
        if (!socket.user) throw new Error("Authentication required.");

        const now = Date.now();
        if (now - msgWindowStart > 10000) {
          msgWindowStart = now;
          msgWindowCount = 0;
        }
        msgWindowCount += 1;
        if (msgWindowCount > 20) {
          throw new Error("Sending messages too fast. Please wait a few seconds.");
        }

        const { projectId: rawProjectId, text, clientMsgId } = payload || {};
        const projectId = await authorizeProjectSocket(socket, rawProjectId, { forceDb: true });
        const message = await createAndPopulateMessage(
          projectId,
          socket.user._id,
          text,
          clientMsgId
        );
        io.to(`project:${projectId}`).emit("new-message", message);
        if (typeof ack === "function") ack({ success: true, message });
      } catch (err) {
        if (typeof ack === "function") {
          ack({ success: false, message: err.message || "Failed to send message." });
        }
      }
    });

    socket.on("typing", async (payload = {}) => {
      try {
        const { projectId: rawProjectId, isTyping } = payload || {};
        if (!socket.user || !userId || !rawProjectId || !allowEditorEvent()) return;
        const pid = String(rawProjectId);
        if (!socket.joinedProjects.has(pid)) return;
        await authorizeProjectSocket(socket, pid);
        socket.to(`project:${pid}`).emit("user-typing", {
          userId,
          name: socket.user.name,
          isTyping: Boolean(isTyping),
        });
      } catch {
        // Unauthorized or evicted socket
      }
    });

    // Yjs CRDT binary delta broadcast (conflict-free real-time collaborative editing)
    socket.on("editor:yjs-update", async (payload = {}) => {
      try {
        const { projectId: rawProjectId, fileId, update, cursorLine } = payload || {};
        if (!socket.user || !userId || !rawProjectId || !fileId || !update) return;
        if (!allowEditorEvent() || payloadByteLength(update) > MAX_EDITOR_PAYLOAD_BYTES) return;
        const pid = String(rawProjectId);
        const cleanFileId = String(fileId).slice(0, 128);
        if (!socket.joinedProjects.has(pid)) return;
        await authorizeProjectSocket(socket, pid);

        if (mongoose.isValidObjectId(cleanFileId)) {
          await applyServerYjsUpdate(pid, cleanFileId, update, userId).catch(() => {});
        }

        socket.to(`project:${pid}`).emit("editor:yjs-update", {
          fileId: cleanFileId,
          update,
          userId,
          userName: socket.user.name,
          cursorLine: Number(cursorLine) || 1,
          ts: Date.now(),
        });
      } catch {
        // Unauthorized or evicted socket
      }
    });

    // Late-join / tab-switch CRDT catch-up handshake (backed by server-persisted Yjs docs)
    socket.on("editor:sync-request", async (payload = {}) => {
      try {
        const { projectId: rawProjectId, fileId } = payload || {};
        if (!socket.user || !userId || !rawProjectId || !fileId || !allowEditorEvent()) return;
        const pid = String(rawProjectId);
        const cleanFileId = String(fileId).slice(0, 128);
        if (!socket.joinedProjects.has(pid)) return;
        await authorizeProjectSocket(socket, pid);

        if (mongoose.isValidObjectId(cleanFileId)) {
          const persisted = await getEncodedYjsState(pid, cleanFileId).catch(() => null);
          if (persisted?.state) {
            socket.emit("editor:sync-state", {
              fileId: cleanFileId,
              state: persisted.state,
              userId: "server",
              userName: "Forge Server",
              cursorLine: 1,
              ts: Date.now(),
            });
          }
        }

        socket.to(`project:${pid}`).emit("editor:sync-request", {
          fileId: cleanFileId,
          requesterId: userId,
          requesterSocketId: socket.id,
        });
      } catch {
        // Unauthorized or evicted socket
      }
    });

    socket.on("editor:sync-state", async (payload = {}) => {
      try {
        const { projectId: rawProjectId, fileId, state, targetSocketId, cursorLine } = payload || {};
        if (!socket.user || !userId || !rawProjectId || !fileId || !state) return;
        if (!allowEditorEvent() || payloadByteLength(state) > MAX_EDITOR_PAYLOAD_BYTES) return;
        const pid = String(rawProjectId);
        if (!socket.joinedProjects.has(pid)) return;
        await authorizeProjectSocket(socket, pid);

        const roomName = `project:${pid}`;
        const outPayload = {
          fileId: String(fileId).slice(0, 128),
          state,
          userId,
          userName: socket.user.name,
          cursorLine: Number(cursorLine) || 1,
          ts: Date.now(),
        };

        if (targetSocketId && typeof targetSocketId === "string") {
          const roomSockets = io.sockets.adapter.rooms.get(roomName);
          if (!roomSockets || !roomSockets.has(targetSocketId)) {
            return;
          }
          io.to(targetSocketId).emit("editor:sync-state", outPayload);
        } else {
          socket.to(roomName).emit("editor:sync-state", outPayload);
        }
      } catch {
        // Unauthorized or evicted socket
      }
    });

    // Collaborative Editor Live Presence + Cursors + Live Watch (no code execution)
    socket.on("editor:change", async (payload = {}) => {
      try {
        const { projectId: rawProjectId, fileId, filePath, content, cursorLine } = payload || {};
        if (!socket.user || !userId || !rawProjectId || !fileId) return;
        if (!allowEditorEvent() || payloadByteLength(content) > MAX_EDITOR_PAYLOAD_BYTES) return;
        const pid = String(rawProjectId);
        if (!socket.joinedProjects.has(pid)) return;
        await authorizeProjectSocket(socket, pid);

        socket.to(`project:${pid}`).emit("editor:remote-change", {
          fileId: String(fileId).slice(0, 128),
          filePath: typeof filePath === "string" ? filePath.slice(0, 260) : "",
          content,
          userId,
          userName: socket.user.name,
          cursorLine: Number(cursorLine) || 1,
          ts: Date.now(),
        });
      } catch {
        // Unauthorized or evicted socket
      }
    });

    socket.on("editor:cursor", async (payload = {}) => {
      try {
        const { projectId: rawProjectId, fileId, filePath, line } = payload || {};
        if (!socket.user || !userId || !rawProjectId || !fileId || !allowEditorEvent()) return;
        const pid = String(rawProjectId);
        if (!socket.joinedProjects.has(pid)) return;
        await authorizeProjectSocket(socket, pid);

        socket.to(`project:${pid}`).emit("editor:remote-cursor", {
          fileId: String(fileId).slice(0, 128),
          filePath: typeof filePath === "string" ? filePath.slice(0, 260) : "",
          userId,
          userName: socket.user.name,
          line: Number(line) || 1,
          ts: Date.now(),
        });
      } catch {
        // Unauthorized or evicted socket
      }
    });

    socket.on("disconnect", () => {
      if (!userId) return;
      for (const projectId of socket.joinedProjects) {
        removePresence(projectId, userId, socket.id);
        io.to(`project:${projectId}`).emit("room-online-users", getOnlineUserIds(projectId));
      }
      socket.joinedProjects.clear();
      socket.accessCache?.clear();
    });
  });

  return io;
}

module.exports = initChatSocket;
