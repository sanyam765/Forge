const mongoose = require("mongoose");

const activityEventSchema = new mongoose.Schema(
  {
    project: { type: mongoose.Schema.Types.ObjectId, ref: "Project", required: true },
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    type: {
      type: String,
      enum: ["PROJECT_EDIT", "MEMBER_JOINED", "TASK_MOVED", "CODE_EDIT", "REVIEW_COMMENT", "CHAT"],
      required: true,
    },
    filePath: { type: String, default: "" },
    summary: { type: String, default: "" },
  },
  { timestamps: true }
);
activityEventSchema.index({ project: 1, createdAt: -1 });

const notificationSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    project: { type: mongoose.Schema.Types.ObjectId, ref: "Project", default: null },
    type: {
      type: String,
      enum: ["TASK_ASSIGNED", "TASK_REVIEW", "CODE_REVIEW", "APPLICATION", "SYSTEM"],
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
  ActivityEvent: mongoose.model("ActivityEvent", activityEventSchema),
  Notification: mongoose.model("Notification", notificationSchema),
};
