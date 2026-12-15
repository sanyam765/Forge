const { Notification } = require("../models/ledger.model");
const { emitToUsers } = require("./realtime");

async function createAndEmitNotifications(req, userIds = [], data = {}) {
  const uniqueIds = Array.from(
    new Set((userIds || []).map((id) => (id ? String(id) : "")).filter(Boolean))
  );
  if (uniqueIds.length === 0) return [];

  const docs = uniqueIds.map((uid) => ({
    user: uid,
    project: data.projectId || null,
    type: data.type || "SYSTEM",
    title: String(data.title || "Forge Update").slice(0, 140),
    message: String(data.message || "").slice(0, 300),
    link: data.link || "/app/today",
  }));

  const created = await Notification.insertMany(docs);
  emitToUsers(req, uniqueIds, "notifications", {
    action: "created",
    projectId: data.projectId || null,
  });
  return created;
}

module.exports = { createAndEmitNotifications };
