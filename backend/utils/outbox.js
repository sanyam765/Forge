const User = require("../models/user.model");
const { ScoreEvent, ActivityEvent, OutboxEvent } = require("../models/ledger.model");

const DAILY_CAP_BY_CATEGORY = {
  task: 120,
  review: 45,
  code: 60,
  chat: 25,
  team: 40,
};

let onScoreUpdatedHook = null;
function setScoreUpdatedHook(fn) {
  onScoreUpdatedHook = fn;
}

function todayKey() {
  return new Date().toISOString().slice(0, 10);
}

async function recordActivityAndScore({
  userId,
  projectId,
  organizationId = null,
  activityType,
  filePath = "",
  summary = "",
  points = 0,
  category = "task",
  reason = "",
  verifiedBy = null,
  sourceOutboxId = null,
}) {
  if (activityType && userId && projectId) {
    try {
      await ActivityEvent.create({
        project: projectId,
        organization: organizationId || null,
        user: userId,
        type: activityType,
        filePath,
        summary,
        ...(sourceOutboxId ? { sourceOutboxId } : {}),
      });
    } catch (err) {
      if (err.code !== 11000) throw err;
    }
  }

  if (points > 0 && userId && projectId) {
    const dayKey = todayKey();
    const existing = await ScoreEvent.aggregate([
      { $match: { user: userId, dayKey, category } },
      { $group: { _id: null, total: { $sum: "$points" } } },
    ]);
    const todayTotal = existing[0]?.total || 0;
    const cap = DAILY_CAP_BY_CATEGORY[category] || 100;
    const allowedPoints = Math.max(0, Math.min(points, cap - todayTotal));

    if (allowedPoints > 0) {
      try {
        await ScoreEvent.create({
          user: userId,
          project: projectId,
          points: allowedPoints,
          reason: reason || summary || category,
          category,
          dayKey,
          verifiedBy,
          ...(sourceOutboxId ? { sourceOutboxId } : {}),
        });
        await User.findByIdAndUpdate(userId, { $inc: { reputation: allowedPoints } });
        onScoreUpdatedHook?.();
      } catch (err) {
        if (err.code !== 11000) throw err;
      }
    }
  }
}

async function processOutboxBatch() {
  // Atomically claim up to 25 PENDING events one by one to eliminate concurrent double-crediting
  for (let i = 0; i < 25; i++) {
    const evt = await OutboxEvent.findOneAndUpdate(
      { status: "PENDING" },
      { $set: { status: "PROCESSING" } },
      { sort: { createdAt: 1 }, returnDocument: "after" }
    );
    if (!evt) break;

    try {
      const p = evt.payload || {};
      if (evt.type === "MEMBER_ACCEPTED") {
        await recordActivityAndScore({
          userId: p.applicantId,
          projectId: p.projectId,
          organizationId: p.organizationId || null,
          activityType: "MEMBER_JOINED",
          summary: p.summary || "Joined project team (7-day trial)",
          points: 10,
          category: "team",
          reason: "Accepted to project team",
          verifiedBy: p.actorId || null,
          sourceOutboxId: evt._id,
        });
      } else if (evt.type === "TASK_COMPLETED") {
        const difficultyPoints = p.difficulty === "hard" ? 20 : p.difficulty === "easy" ? 5 : 10;
        await recordActivityAndScore({
          userId: p.userId,
          projectId: p.projectId,
          organizationId: p.organizationId || null,
          activityType: "TASK_MOVED",
          summary: p.summary || `Completed task: ${p.title || ""}`,
          points: difficultyPoints,
          category: "task",
          reason: `Completed task (${p.difficulty || "medium"})`,
          verifiedBy: p.verifiedBy || null,
          sourceOutboxId: evt._id,
        });
      } else if (evt.type === "REVIEW_COMMENT") {
        await recordActivityAndScore({
          userId: p.userId,
          projectId: p.projectId,
          organizationId: p.organizationId || null,
          activityType: "REVIEW_COMMENT",
          filePath: p.filePath || "",
          summary: p.summary || "Posted inline code review",
          points: 3,
          category: "review",
          reason: "Inline code review comment",
          sourceOutboxId: evt._id,
        });
      } else if (evt.type === "CODE_EDIT") {
        await recordActivityAndScore({
          userId: p.userId,
          projectId: p.projectId,
          organizationId: p.organizationId || null,
          activityType: "CODE_EDIT",
          filePath: p.filePath || "",
          summary: p.summary || `Updated ${p.filePath || "file"}`,
          points: 4,
          category: "code",
          reason: `Code contribution in ${p.filePath || "workspace"}`,
          sourceOutboxId: evt._id,
        });
      }

      evt.status = "PROCESSED";
      evt.publishedAt = new Date();
      await evt.save();
    } catch {
      evt.attempts = (evt.attempts || 0) + 1;
      evt.status = evt.attempts >= 5 ? "DEAD" : "PENDING";
      await evt.save();
    }
  }
}

async function enqueueOutbox(type, payload, session = null) {
  const options = session ? { session } : {};
  await OutboxEvent.create([{ type, payload }], options);
  if (!session) {
    setImmediate(() => {
      processOutboxBatch().catch(() => {});
    });
  }
}

module.exports = {
  recordActivityAndScore,
  processOutboxBatch,
  enqueueOutbox,
  setScoreUpdatedHook,
};
