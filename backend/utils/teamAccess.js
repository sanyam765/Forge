const mongoose = require("mongoose");
const Project = require("../models/project.model");
const Team = require("../models/team.model");
const Message = require("../models/message.model");
const { OrgMembership } = require("../models/organization.model");
const { can } = require("./rbac");

function createError(message, statusCode) {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
}

async function verifyProjectMemberAccess(projectId, user, requiredAction = "read_workspace") {
  if (!mongoose.Types.ObjectId.isValid(projectId)) {
    throw createError("Invalid project ID.", 400);
  }

  const [project, team] = await Promise.all([
    Project.findById(projectId).select("title status creator maxTeamSize memberCount organization"),
    Team.findOne({ project: projectId }),
  ]);

  if (!project) {
    throw createError("Project not found.", 404);
  }

  let orgMembership = null;
  if (project.organization && user?._id) {
    orgMembership = await OrgMembership.findOne({
      organization: project.organization,
      user: user._id,
    });
  }

  if (!can(user, requiredAction, { project, team, orgMembership })) {
    throw createError("Only authorized project or organization members can access this workspace.", 403);
  }

  return { project, team, orgMembership };
}

async function createAndPopulateMessage(projectId, senderId, rawText, rawClientMsgId = null) {
  const text = typeof rawText === "string" ? rawText.trim() : "";
  if (!text) {
    throw createError("Message text cannot be empty.", 400);
  }
  if (text.length > 1500) {
    throw createError("Message cannot exceed 1500 characters.", 400);
  }

  const clientMsgId =
    typeof rawClientMsgId === "string" && rawClientMsgId.trim()
      ? rawClientMsgId.trim().slice(0, 128)
      : undefined;

  if (clientMsgId) {
    const existing = await Message.findOne({ project: projectId, clientMsgId }).populate(
      "sender",
      "name role college"
    );
    if (existing) return existing;
  }

  const updatedProj = await Project.findByIdAndUpdate(
    projectId,
    { $inc: { chatSeq: 1 } },
    { returnDocument: "after" }
  );
  const seq = updatedProj ? updatedProj.chatSeq : 1;

  try {
    const doc = {
      project: projectId,
      sender: senderId,
      text,
      seq,
      ...(clientMsgId ? { clientMsgId } : {}),
    };
    const created = await Message.create(doc);
    return Message.findById(created._id).populate("sender", "name role college");
  } catch (err) {
    if (err.code === 11000 && clientMsgId) {
      const existing = await Message.findOne({ project: projectId, clientMsgId }).populate(
        "sender",
        "name role college"
      );
      if (existing) return existing;
    }
    throw err;
  }
}

module.exports = {
  verifyProjectMemberAccess,
  createAndPopulateMessage,
};
