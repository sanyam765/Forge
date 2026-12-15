const mongoose = require("mongoose");

const teamMemberSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    role: {
      type: String,
      trim: true,
      default: "Member",
    },
    joinedAt: {
      type: Date,
      default: Date.now,
    },
    membershipStatus: {
      type: String,
      enum: ["TRIAL", "ACTIVE"],
      default: "ACTIVE",
    },
    trialEndsAt: {
      type: Date,
      default: null,
    },
    trialTerms: {
      scope: { type: String, trim: true, default: "" },
      durationDays: { type: Number, default: 7 },
      compensationType: { type: String, enum: ["PAID", "UNPAID"], default: "UNPAID" },
      compensationAmount: { type: String, trim: true, default: "" },
    },
  },
  { _id: false }
);

const teamSchema = new mongoose.Schema(
  {
    project: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Project",
      required: true,
      unique: true,
    },
    members: [teamMemberSchema],
  },
  { timestamps: true }
);

const Team = mongoose.model("Team", teamSchema);
module.exports = Team;
