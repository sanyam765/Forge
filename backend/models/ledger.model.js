const mongoose = require("mongoose");

const scoreEventSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    project: { type: mongoose.Schema.Types.ObjectId, ref: "Project", default: null },
    task: { type: mongoose.Schema.Types.ObjectId, ref: "Task", default: null },
    proofReceipt: { type: mongoose.Schema.Types.ObjectId, ref: "ProofReceipt", default: null },
    entryType: {
      type: String,
      enum: ["AWARD", "REVERSAL"],
      default: "AWARD",
    },
    reversalOf: { type: mongoose.Schema.Types.ObjectId, ref: "ScoreEvent", default: null },
    proofLevel: {
      type: String,
      enum: ["PEER_REVIEWED", "MACHINE_CHECKED", "INDEPENDENTLY_VERIFIED"],
      default: "PEER_REVIEWED",
    },
    diminishingFactor: { type: Number, default: 1 },
    flaggedReciprocal: { type: Boolean, default: false },
    points: { type: Number, required: true },
    reason: { type: String, required: true, trim: true },
    category: {
      type: String,
      enum: ["task", "review", "code", "chat", "team", "challenge"],
      default: "task",
    },
    dayKey: { type: String, required: true },
    verifiedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    sourceOutboxId: { type: mongoose.Schema.Types.ObjectId },
  },
  { timestamps: true }
);
scoreEventSchema.index({ user: 1, createdAt: -1 });
scoreEventSchema.index({ user: 1, dayKey: 1, category: 1 });
scoreEventSchema.index({ sourceOutboxId: 1 }, { unique: true, sparse: true });
scoreEventSchema.index(
  { task: 1, user: 1, entryType: 1 },
  {
    unique: true,
    partialFilterExpression: { task: { $type: "objectId" }, entryType: "AWARD" },
  }
);

const proofReceiptSchema = new mongoose.Schema(
  {
    receiptCode: { type: String, required: true, unique: true, trim: true },
    challengeKey: { type: String, default: null, trim: true },
    task: { type: mongoose.Schema.Types.ObjectId, ref: "Task", default: null },
    project: { type: mongoose.Schema.Types.ObjectId, ref: "Project", default: null },
    contributor: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    reviewer: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    // Immutable evidence snapshot preserved across user/project deletion
    taskTitle: { type: String, required: true, trim: true },
    projectTitle: { type: String, default: "Forge Project", trim: true },
    contributorName: { type: String, default: "Contributor", trim: true },
    reviewerName: { type: String, default: "Reviewer", trim: true },
    acceptanceCriteria: { type: [String], default: [] },
    diffText: { type: String, default: "" },
    diffStats: {
      filePath: { type: String, default: "" },
      additions: { type: Number, default: 0 },
      deletions: { type: Number, default: 0 },
    },
    testResult: {
      status: {
        type: String,
        enum: ["PENDING", "PASSED", "FAILED", "NOT_RUN"],
        default: "NOT_RUN",
      },
      summary: { type: String, default: "" },
      ciRunUrl: { type: String, default: "" },
      checkName: { type: String, default: "" },
    },
    prLink: {
      url: { type: String, default: "" },
      prNumber: { type: Number, default: null },
      commitSha: { type: String, default: "" },
      verifiedAuthor: { type: Boolean, default: false },
    },
    rubricFeedback: { type: String, default: "" },
    contributorExplanation: { type: String, default: "" },
    explainAnswers: {
      type: [
        {
          prompt: { type: String, default: "" },
          answer: { type: String, default: "" },
        },
      ],
      default: [],
    },
    aiUsed: { type: Boolean, default: false },
    aiDisclosure: { type: String, default: "" },
    proofLevel: {
      type: String,
      enum: ["PEER_REVIEWED", "MACHINE_CHECKED", "INDEPENDENTLY_VERIFIED"],
      default: "PEER_REVIEWED",
    },
    awardedPoints: { type: Number, required: true },
    reversedPoints: { type: Number, default: 0 },
    netPoints: { type: Number, required: true },
    diminishingFactor: { type: Number, default: 1 },
    pairApprovalIndex: { type: Number, default: 1 },
    reciprocalFlagged: { type: Boolean, default: false },
    reciprocalReviewedByAdmin: { type: Boolean, default: false },
    status: {
      type: String,
      enum: ["ACTIVE", "REVERSED", "DISPUTED"],
      default: "ACTIVE",
    },
    reversalReason: { type: String, default: "" },
    contributorDeleted: { type: Boolean, default: false },
    reviewerDeleted: { type: Boolean, default: false },
    projectDeleted: { type: Boolean, default: false },
  },
  { timestamps: true }
);
proofReceiptSchema.index(
  { task: 1, contributor: 1 },
  { unique: true, partialFilterExpression: { task: { $type: "objectId" } } }
);
proofReceiptSchema.index(
  { challengeKey: 1, contributor: 1 },
  { unique: true, partialFilterExpression: { challengeKey: { $type: "string" } } }
);
proofReceiptSchema.index({ contributor: 1, createdAt: -1 });
proofReceiptSchema.index({ reviewer: 1, contributor: 1 });
proofReceiptSchema.index({ reciprocalFlagged: 1, createdAt: -1 });

const disputeAppealSchema = new mongoose.Schema(
  {
    proofReceipt: { type: mongoose.Schema.Types.ObjectId, ref: "ProofReceipt", default: null },
    task: { type: mongoose.Schema.Types.ObjectId, ref: "Task", default: null },
    project: { type: mongoose.Schema.Types.ObjectId, ref: "Project", default: null },
    appellant: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    reason: { type: String, required: true, trim: true, maxlength: 1200 },
    evidence: { type: String, default: "", trim: true, maxlength: 1200 },
    status: {
      type: String,
      enum: ["OPEN", "UPHELD", "DISMISSED"],
      default: "OPEN",
    },
    resolutionNote: { type: String, default: "", trim: true, maxlength: 800 },
    resolvedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    resolvedAt: { type: Date, default: null },
  },
  { timestamps: true }
);
disputeAppealSchema.index({ status: 1, createdAt: -1 });
disputeAppealSchema.index({ appellant: 1, createdAt: -1 });

const activityEventSchema = new mongoose.Schema(
  {
    project: { type: mongoose.Schema.Types.ObjectId, ref: "Project", required: true },
    organization: { type: mongoose.Schema.Types.ObjectId, ref: "Organization", default: null },
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    type: {
      type: String,
      enum: [
        "PROJECT_EDIT",
        "MEMBER_JOINED",
        "TASK_MOVED",
        "CODE_EDIT",
        "REVIEW_COMMENT",
        "CHAT",
        "GITHUB_COMMIT",
      ],
      required: true,
    },
    filePath: { type: String, default: "" },
    summary: { type: String, default: "" },
    sourceOutboxId: { type: mongoose.Schema.Types.ObjectId },
  },
  { timestamps: true }
);
activityEventSchema.index({ project: 1, createdAt: -1 });
activityEventSchema.index({ sourceOutboxId: 1 }, { unique: true, sparse: true });

const outboxEventSchema = new mongoose.Schema(
  {
    type: { type: String, required: true },
    payload: { type: mongoose.Schema.Types.Mixed, required: true },
    status: {
      type: String,
      enum: ["PENDING", "PROCESSING", "PROCESSED", "DEAD"],
      default: "PENDING",
    },
    attempts: { type: Number, default: 0 },
    publishedAt: { type: Date, default: null },
  },
  { timestamps: true }
);
outboxEventSchema.index({ status: 1, createdAt: 1 });

const idempotencyKeySchema = new mongoose.Schema(
  {
    key: { type: String, required: true },
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    methodPath: { type: String, required: true },
    requestHash: { type: String, required: true },
    state: { type: String, enum: ["IN_PROGRESS", "COMPLETED"], default: "IN_PROGRESS" },
    statusCode: { type: Number, default: 200 },
    responseBody: { type: mongoose.Schema.Types.Mixed, default: null },
    expiresAt: {
      type: Date,
      default: () => new Date(Date.now() + 24 * 60 * 60 * 1000),
    },
  },
  { timestamps: true }
);
idempotencyKeySchema.index({ key: 1, user: 1 }, { unique: true });
idempotencyKeySchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

const auditLogSchema = new mongoose.Schema(
  {
    organization: { type: mongoose.Schema.Types.ObjectId, ref: "Organization", required: true },
    actor: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    action: { type: String, required: true },
    target: { type: String, default: "" },
    details: { type: String, default: "" },
  },
  { timestamps: true }
);
auditLogSchema.index({ organization: 1, createdAt: -1 });

const notificationSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    project: { type: mongoose.Schema.Types.ObjectId, ref: "Project", default: null },
    type: {
      type: String,
      enum: ["TASK_ASSIGNED", "TASK_REVIEW", "CODE_REVIEW", "APPLICATION", "TRIAL", "SYSTEM"],
      default: "SYSTEM",
    },
    title: { type: String, required: true, trim: true, maxlength: 140 },
    message: { type: String, default: "", trim: true, maxlength: 300 },
    link: { type: String, default: "/app/today" },
    read: { type: Boolean, default: false },
  },
  { timestamps: true }
);
notificationSchema.index({ user: 1, read: 1, createdAt: -1 });

module.exports = {
  ScoreEvent: mongoose.model("ScoreEvent", scoreEventSchema),
  ProofReceipt: mongoose.model("ProofReceipt", proofReceiptSchema),
  DisputeAppeal: mongoose.model("DisputeAppeal", disputeAppealSchema),
  ActivityEvent: mongoose.model("ActivityEvent", activityEventSchema),
  OutboxEvent: mongoose.model("OutboxEvent", outboxEventSchema),
  IdempotencyKey: mongoose.model("IdempotencyKey", idempotencyKeySchema),
  AuditLog: mongoose.model("AuditLog", auditLogSchema),
  Notification: mongoose.model("Notification", notificationSchema),
};
