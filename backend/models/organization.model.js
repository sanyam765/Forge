const mongoose = require("mongoose");

const organizationSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
    },
    owner: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      unique: true,
    },
    plan: {
      type: String,
      enum: ["startup"],
      default: "startup",
    },
    departments: {
      type: [String],
      default: ["Engineering", "Product & Design", "Operations"],
    },
  },
  { timestamps: true }
);

const orgMembershipSchema = new mongoose.Schema(
  {
    organization: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Organization",
      required: true,
    },
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    role: {
      type: String,
      enum: ["OWNER", "MANAGER", "MEMBER", "VIEWER"],
      default: "MEMBER",
    },
    department: {
      type: String,
      trim: true,
      default: "Engineering",
    },
  },
  { timestamps: true }
);

orgMembershipSchema.index({ organization: 1, user: 1 }, { unique: true });

const Organization = mongoose.model("Organization", organizationSchema);
const OrgMembership = mongoose.model("OrgMembership", orgMembershipSchema);

module.exports = { Organization, OrgMembership };
