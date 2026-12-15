const mongoose = require("mongoose");
const Team = require("../models/team.model");
const Project = require("../models/project.model");
const Application = require("../models/application.model");
const { OrgMembership } = require("../models/organization.model");
const { ActivityEvent, AuditLog } = require("../models/ledger.model");
const { emitPublic, emitToUsers, emitToAdmin, evictUserFromProject } = require("../utils/realtime");
const { can } = require("../utils/rbac");

// GET /api/teams/project/:projectId - Get team for a project
const getTeamByProject = async (req, res, next) => {
  try {
    const team = await Team.findOne({ project: req.params.projectId })
      .populate("members.user", "name college skills bio accountType")
      .populate("project", "title category status maxTeamSize memberCount creator accountType");

    if (!team) {
      const error = new Error("Team not found for this project");
      error.statusCode = 404;
      return next(error);
    }

    res.json({ success: true, team });
  } catch (error) {
    next(error);
  }
};

// GET /api/teams/my - Get all teams where logged-in user is a member
const getMyTeams = async (req, res, next) => {
  try {
    const teams = await Team.find({ "members.user": req.user._id })
      .populate("members.user", "name college skills bio accountType")
      .populate(
        "project",
        "title description category status maxTeamSize memberCount projectType creator accountType"
      )
      .sort({ updatedAt: -1 });

    res.json({ success: true, teams });
  } catch (error) {
    next(error);
  }
};

// PUT /api/teams/:projectId/members/:userId/trial - Confirm or extend a member's 7-day trial
const manageTrialMember = async (req, res, next) => {
  try {
    const { projectId, userId } = req.params;
    const action = req.body?.action;
    if (!["confirm", "extend"].includes(action)) {
      const error = new Error("Trial action must be 'confirm' or 'extend'.");
      error.statusCode = 400;
      return next(error);
    }

    const project = await Project.findById(projectId);
    if (!project) {
      const error = new Error("Project not found");
      error.statusCode = 404;
      return next(error);
    }

    let orgMembership = null;
    if (project.organization) {
      orgMembership = await OrgMembership.findOne({
        organization: project.organization,
        user: req.user._id,
      });
    }
    if (!can(req.user, "manage_members", { project, orgMembership })) {
      const error = new Error("Not authorized to manage trial status for this team");
      error.statusCode = 403;
      return next(error);
    }

    const team = await Team.findOne({ project: projectId });
    if (!team) {
      const error = new Error("Team not found");
      error.statusCode = 404;
      return next(error);
    }

    const member = team.members.find((m) => m.user.toString() === userId);
    if (!member) {
      const error = new Error("Member not found on this team");
      error.statusCode = 404;
      return next(error);
    }

    if (action === "confirm") {
      member.membershipStatus = "ACTIVE";
      member.trialEndsAt = null;
    } else {
      const base = member.trialEndsAt && member.trialEndsAt > new Date()
        ? member.trialEndsAt.getTime()
        : Date.now();
      member.membershipStatus = "TRIAL";
      member.trialEndsAt = new Date(base + 7 * 24 * 60 * 60 * 1000);
    }

    await team.save();
    const activitySummary = await ActivityEvent.countDocuments({
      project: projectId,
      user: userId,
    });

    if (project.organization) {
      await AuditLog.create({
        organization: project.organization,
        actor: req.user._id,
        action: `TRIAL_${action.toUpperCase()}`,
        target: userId,
        details: `${action} trial for member in ${project.title}`,
      });
    }

    const memberIds = team.members.map((m) => m.user);
    emitToUsers(req, [...memberIds, project.creator], "teams", {
      action: `trial-${action}`,
      projectId,
    });

    res.json({
      success: true,
      message: action === "confirm" ? "Member confirmed as ACTIVE." : "Trial extended by 7 days.",
      team,
      activityCount: activitySummary,
    });
  } catch (error) {
    next(error);
  }
};

// DELETE /api/teams/:projectId/members/:userId - Atomically remove a member from the team
const removeTeamMember = async (req, res, next) => {
  const session = await mongoose.startSession();
  try {
    const { projectId, userId } = req.params;
    const project = await Project.findById(projectId);
    if (!project) {
      const error = new Error("Project not found");
      error.statusCode = 404;
      return next(error);
    }

    let orgMembership = null;
    if (project.organization) {
      orgMembership = await OrgMembership.findOne({
        organization: project.organization,
        user: req.user._id,
      });
    }
    if (!can(req.user, "manage_members", { project, orgMembership })) {
      const error = new Error("Not authorized to remove members from this team");
      error.statusCode = 403;
      return next(error);
    }

    if (userId === project.creator.toString()) {
      const error = new Error("Cannot remove the project creator from the team");
      error.statusCode = 400;
      return next(error);
    }

    let updatedTeam = null;
    let remainingIds = [];

    await session.withTransaction(async () => {
      const team = await Team.findOne({ project: projectId }).session(session);
      if (!team) {
        const error = new Error("Team not found");
        error.statusCode = 404;
        throw error;
      }

      const beforeLen = team.members.length;
      team.members = team.members.filter((m) => m.user.toString() !== userId);
      if (team.members.length === beforeLen) {
        const error = new Error("User is not a member of this team");
        error.statusCode = 404;
        throw error;
      }
      await team.save({ session });

      await Application.deleteMany(
        { project: projectId, applicant: userId, status: "accepted" },
        { session }
      );

      const newCount = Math.max(1, team.members.length);
      const nextStatus =
        newCount < project.maxTeamSize && project.status === "in-progress" ? "open" : project.status;

      await Project.updateOne(
        { _id: projectId },
        { $set: { memberCount: newCount, status: nextStatus } },
        { session }
      );

      if (project.organization) {
        await AuditLog.create(
          [
            {
              organization: project.organization,
              actor: req.user._id,
              action: "MEMBER_REMOVED",
              target: userId,
              details: `Removed member from ${project.title}`,
            },
          ],
          { session }
        );
      }

      updatedTeam = team;
      remainingIds = team.members.map((m) => m.user);
    });

    evictUserFromProject(req, projectId, userId, "You were removed from this team.");

    emitPublic(req, "projects", { action: "member-removed", projectId });
    emitToUsers(req, [userId, project.creator, ...remainingIds], "teams", {
      action: "member-removed",
      projectId,
    });
    emitToUsers(req, [userId], "applications", { action: "member-removed", projectId });
    emitToAdmin(req, "teams", { action: "member-removed", projectId });

    res.json({
      success: true,
      message: "Member removed from team",
      team: updatedTeam,
    });
  } catch (error) {
    next(error);
  } finally {
    await session.endSession();
  }
};

module.exports = {
  getTeamByProject,
  getMyTeams,
  manageTrialMember,
  removeTeamMember,
};
