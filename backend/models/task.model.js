const mongoose = require("mongoose");

const taskSchema = new mongoose.Schema(
  {
    project: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Project",
      required: true,
    },
    title: {
      type: String,
      required: [true, "Task title is required"],
      trim: true,
      maxlength: 140,
    },
    description: {
      type: String,
      trim: true,
      default: "",
      maxlength: 1000,
    },
    column: {
      type: String,
      enum: ["TODO", "IN_PROGRESS", "REVIEW", "DONE"],
      default: "TODO",
    },
    rank: {
      type: Number,
      default: 1000,
    },
    difficulty: {
      type: String,
      enum: ["easy", "medium", "hard"],
      default: "medium",
    },
    awardPoints: {
      type: Boolean,
      default: true,
    },
    priority: {
      type: String,
      enum: ["low", "medium", "high", "urgent"],
      default: "medium",
    },
    dueDate: {
      type: Date,
      default: null,
    },
    reviewFeedback: {
      type: String,
      trim: true,
      default: "",
      maxlength: 500,
    },
    submissionNote: {
      type: String,
      trim: true,
      default: "",
      maxlength: 600,
    },
    submittedAt: {
      type: Date,
      default: null,
    },
    submittedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    submissionSnapshotId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "FileSnapshot",
      default: null,
    },
    approvedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    approvedAt: {
      type: Date,
      default: null,
    },
    assignee: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    linkedFile: {
      type: String,
      trim: true,
      default: "",
    },
    linkedRange: {
      type: String,
      trim: true,
      default: "",
    },
    acceptanceCriteria: {
      type: [String],
      default: [],
    },
    testResult: {
      status: {
        type: String,
        enum: ["PENDING", "PASSED", "FAILED", "NOT_RUN"],
        default: "NOT_RUN",
      },
      summary: { type: String, trim: true, default: "" },
      ciRunUrl: { type: String, trim: true, default: "" },
      checkName: { type: String, trim: true, default: "" },
    },
    prLink: {
      owner: { type: String, trim: true, default: "" },
      repo: { type: String, trim: true, default: "" },
      prNumber: { type: Number, default: null },
      url: { type: String, trim: true, default: "" },
      title: { type: String, trim: true, default: "" },
      commitSha: { type: String, trim: true, default: "" },
      authorLogin: { type: String, trim: true, default: "" },
      verifiedAuthor: { type: Boolean, default: false },
      ciStatus: { type: String, enum: ["PENDING", "PASSED", "FAILED", "NONE"], default: "NONE" },
    },
    explainQuestions: {
      type: [
        {
          prompt: { type: String, trim: true, required: true },
          answer: { type: String, trim: true, default: "" },
          updatedAt: { type: Date, default: Date.now },
        },
      ],
      default: [],
    },
    aiUsed: { type: Boolean, default: false },
    aiDisclosure: { type: String, trim: true, default: "", maxlength: 400 },
    version: {
      type: Number,
      default: 1,
    },
  },
  { timestamps: true }
);

taskSchema.index({ project: 1, column: 1, rank: 1 });

const Task = mongoose.model("Task", taskSchema);
module.exports = Task;
