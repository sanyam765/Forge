const mongoose = require("mongoose");

const applicationSchema = new mongoose.Schema(
  {
    project: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Project",
      required: true,
    },
    applicant: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    requestedRole: {
      type: String,
      trim: true,
      default: "Contributor",
    },
    experienceLevel: {
      type: String,
      enum: ["Beginner", "Intermediate", "Advanced"],
      default: "Intermediate",
    },
    availability: {
      type: String,
      trim: true,
      default: "10-15 hrs/week",
    },
    relevantSkills: {
      type: [String],
      default: [],
    },
    portfolioUrl: {
      type: String,
      trim: true,
      default: "",
    },
    message: {
      type: String,
      trim: true,
      default: "",
    },
    status: {
      type: String,
      enum: ["pending", "trial_offered", "accepted", "rejected", "trial_declined"],
      default: "pending",
    },
    version: {
      type: Number,
      default: 1,
    },
    skillMatchScore: {
      type: Number,
      default: 100,
    },
    skillBreakdown: {
      matched: { type: [String], default: [] },
      missing: { type: [String], default: [] },
    },
    screeningAnswers: {
      type: [
        {
          question: { type: String, trim: true, default: "" },
          answer: { type: String, trim: true, default: "", maxlength: 1000 },
        },
      ],
      default: [],
    },
    proofSnapshot: {
      reputationScore: { type: Number, default: 0 },
      approvedTasksCount: { type: Number, default: 0 },
      codeEditsCount: { type: Number, default: 0 },
      reviewsCount: { type: Number, default: 0 },
    },
    readinessScore: {
      type: Number,
      default: 100,
      min: 0,
      max: 100,
    },
    qualificationStatus: {
      type: String,
      enum: ["QUALIFIED", "NEEDS_REVIEW", "BELOW_GATE"],
      default: "QUALIFIED",
    },
    gateChecks: {
      type: [
        {
          key: { type: String, default: "" },
          label: { type: String, default: "" },
          required: { type: mongoose.Schema.Types.Mixed, default: "" },
          actual: { type: mongoose.Schema.Types.Mixed, default: "" },
          passed: { type: Boolean, default: true },
        },
      ],
      default: [],
    },
    qualificationReasons: { type: [String], default: [] },
    failedReasons: { type: [String], default: [] },
    trialTerms: {
      scope: { type: String, trim: true, default: "" },
      durationDays: { type: Number, default: 7 },
      compensationType: { type: String, enum: ["PAID", "UNPAID"], default: "UNPAID" },
      compensationAmount: { type: String, trim: true, default: "" },
    },
    startupNotes: {
      type: String,
      trim: true,
      default: "",
      maxlength: 500,
    },
  },
  { timestamps: true }
);

// Prevent duplicate applications by the same applicant to the same project
applicationSchema.index({ project: 1, applicant: 1 }, { unique: true });

const Application = mongoose.model("Application", applicationSchema);
module.exports = Application;
