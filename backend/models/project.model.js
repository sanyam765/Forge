const mongoose = require("mongoose");

const projectSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: [true, "Project title is required"],
      trim: true,
      maxlength: [120, "Title cannot exceed 120 characters"],
    },
    description: {
      type: String,
      required: [true, "Project description is required"],
      trim: true,
    },
    category: {
      type: String,
      required: [true, "Category is required"],
      trim: true,
      default: "Web Development",
    },
    requiredSkills: {
      type: [String],
      default: [],
    },
    requiredRoles: {
      type: [String],
      default: [],
    },
    maxTeamSize: {
      type: Number,
      required: true,
      min: [2, "Team size must be at least 2"],
      max: [400, "Team size cannot exceed 400"],
      default: 4,
    },
    memberCount: {
      type: Number,
      default: 1,
      min: [1, "Member count must be at least 1"],
    },
    accountType: {
      type: String,
      enum: ["individual", "startup"],
      default: "individual",
    },
    hiringGate: {
      presetKey: { type: String, trim: true, default: "custom" },
      minProofScore: { type: Number, default: 0, min: 0, max: 10000 },
      minApprovedTasks: { type: Number, default: 0, min: 0, max: 500 },
      minExperienceLevel: {
        type: String,
        enum: ["Any", "Beginner", "Intermediate", "Advanced"],
        default: "Any",
      },
      requirePortfolio: { type: Boolean, default: false },
      strictMode: { type: Boolean, default: false },
      allowedProofLevels: {
        type: [String],
        enum: ["PEER_REVIEWED", "MACHINE_CHECKED", "INDEPENDENTLY_VERIFIED"],
        default: ["PEER_REVIEWED", "MACHINE_CHECKED", "INDEPENDENTLY_VERIFIED"],
      },
      screeningQuestions: { type: [String], default: [] },
      evaluationRubric: { type: [String], default: [] },
    },
    trialTerms: {
      scope: { type: String, trim: true, default: "Sprint deliverable & PR review" },
      durationDays: { type: Number, default: 7, min: 1, max: 60 },
      compensationType: { type: String, enum: ["PAID", "UNPAID"], default: "UNPAID" },
      compensationAmount: { type: String, trim: true, default: "" },
    },
    organization: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Organization",
      default: null,
    },
    department: {
      type: String,
      trim: true,
      default: "General",
    },
    chatSeq: {
      type: Number,
      default: 0,
    },
    githubRepoUrl: {
      type: String,
      trim: true,
      default: "",
    },
    projectType: {
      type: String,
      enum: ["hackathon", "college", "personal", "open-source"],
      default: "college",
    },
    deadline: {
      type: Date,
    },
    status: {
      type: String,
      enum: ["open", "in-progress", "completed"],
      default: "open",
    },
    creator: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
  },
  { timestamps: true }
);

// Indexes for search & paginated explore queries
projectSchema.index({ title: "text", description: "text", category: "text" });
projectSchema.index({ status: 1, category: 1, createdAt: -1 });

const Project = mongoose.model("Project", projectSchema);
module.exports = Project;
