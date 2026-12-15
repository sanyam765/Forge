const mongoose = require("mongoose");

const stripSensitive = (_doc, ret) => {
  delete ret.password;
  delete ret.tokenVersion;
  delete ret.mfaSecret;
  delete ret.emailVerifyTokenHash;
  delete ret.emailVerifyExpiresAt;
  delete ret.passwordResetTokenHash;
  delete ret.passwordResetExpiresAt;
  return ret;
};

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
    },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },
    password: {
      type: String,
      required: true,
      select: false,
    },
    role: {
      type: String,
      enum: ["student", "admin"],
      default: "student",
    },
    emailVerified: {
      type: Boolean,
      default: false,
    },
    emailVerifyTokenHash: {
      type: String,
      select: false,
      default: null,
    },
    emailVerifyExpiresAt: {
      type: Date,
      select: false,
      default: null,
    },
    passwordResetTokenHash: {
      type: String,
      select: false,
      default: null,
    },
    passwordResetExpiresAt: {
      type: Date,
      select: false,
      default: null,
    },
    mfaEnabled: {
      type: Boolean,
      default: false,
    },
    mfaSecret: {
      type: String,
      select: false,
      default: null,
    },
    githubLogin: {
      type: String,
      trim: true,
      default: "",
    },
    githubVerified: {
      type: Boolean,
      default: false,
    },
    proofProfileToken: {
      type: String,
      default: null,
      trim: true,
    },
    proofProfileEnabled: {
      type: Boolean,
      default: false,
    },
    completedChallenges: {
      type: [String],
      default: [],
    },
    college: {
      type: String,
      trim: true,
      default: "",
    },
    skills: {
      type: [String],
      default: [],
    },
    bio: {
      type: String,
      trim: true,
      default: "",
    },
    accountType: {
      type: String,
      enum: ["individual", "leader", "startup"],
      default: "individual",
    },
    organization: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Organization",
      default: null,
    },
    organizationName: {
      type: String,
      trim: true,
      default: "",
    },
    reputation: {
      type: Number,
      default: 0,
    },
    tokenVersion: {
      type: Number,
      default: 0,
    },
  },
  {
    timestamps: true,
    toJSON: { transform: stripSensitive },
    toObject: { transform: stripSensitive },
  }
);

const User = mongoose.model("User", userSchema);
module.exports = User;
