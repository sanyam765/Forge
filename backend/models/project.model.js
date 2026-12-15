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
    chatSeq: {
      type: Number,
      default: 0,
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
