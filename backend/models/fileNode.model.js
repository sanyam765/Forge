const mongoose = require("mongoose");

const inlineCommentSchema = new mongoose.Schema(
  {
    line: { type: Number, required: true, min: 1 },
    text: { type: String, required: true, trim: true, maxlength: 500 },
    severity: {
      type: String,
      enum: ["suggestion", "blocker", "praise"],
      default: "suggestion",
    },
    author: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    authorName: { type: String, default: "" },
    authorRole: { type: String, default: "Member" },
    resolved: { type: Boolean, default: false },
    resolvedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    createdAt: { type: Date, default: Date.now },
  },
  { _id: true }
);

const fileSnapshotSchema = new mongoose.Schema(
  {
    project: { type: mongoose.Schema.Types.ObjectId, ref: "Project", required: true },
    file: { type: mongoose.Schema.Types.ObjectId, ref: "FileNode", required: true },
    content: { type: String, default: "", maxlength: 200000 },
    savedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    savedByName: { type: String, default: "" },
    summary: { type: String, default: "Snapshot" },
  },
  { timestamps: true }
);
fileSnapshotSchema.index({ file: 1, createdAt: -1 });

const fileNodeSchema = new mongoose.Schema(
  {
    project: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Project",
      required: true,
    },
    path: {
      type: String,
      required: true,
      trim: true,
      maxlength: 160,
    },
    language: {
      type: String,
      trim: true,
      default: "javascript",
    },
    content: {
      type: String,
      default: "",
      maxlength: 200000,
    },
    version: {
      type: Number,
      default: 1,
    },
    lastEditedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    comments: {
      type: [inlineCommentSchema],
      default: [],
    },
  },
  { timestamps: true }
);

fileNodeSchema.index({ project: 1, path: 1 }, { unique: true });

const yjsDocStateSchema = new mongoose.Schema(
  {
    project: { type: mongoose.Schema.Types.ObjectId, ref: "Project", required: true },
    file: { type: mongoose.Schema.Types.ObjectId, ref: "FileNode", required: true },
    state: { type: Buffer, required: true },
    version: { type: Number, default: 1 },
    lastUpdatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: true }
);
yjsDocStateSchema.index({ project: 1, file: 1 }, { unique: true });

const FileNode = mongoose.model("FileNode", fileNodeSchema);
const FileSnapshot = mongoose.model("FileSnapshot", fileSnapshotSchema);
const YjsDocState = mongoose.model("YjsDocState", yjsDocStateSchema);

module.exports = FileNode;
module.exports.FileNode = FileNode;
module.exports.FileSnapshot = FileSnapshot;
module.exports.YjsDocState = YjsDocState;
