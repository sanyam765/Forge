const Team = require("../models/team.model");
const Project = require("../models/project.model");
const Application = require("../models/application.model");
const { emitPublic, emitToUsers, emitToAdmin, evictUserFromProject } = require("../utils/realtime");
const { can } = require("../utils/rbac");

// GET /api/teams/project/:projectId - Get team for a project
const getTeamByProject = async (req, res, next) => {
  try {
    const team = await Team.findOne({ project: req.params.projectId })
      .populate("members.user", "name college skills bio")
      .populate("project", "title category status maxTeamSize memberCount creator");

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
      .populate("members.user", "name college skills bio")
      .populate("project", "title description category status maxTeamSize memberCount projectType creator")
      .sort({ updatedAt: -1 });

    res.json({ success: true, teams });
  } catch (error) {
    next(error);
  }
};

// DELETE /api/teams/:projectId/members/:userId - Remove a member from the team & evict socket
const removeTeamMember = async (req, res, next) => {
  try {
    const { projectId, userId } = req.params;
    const project = await Project.findById(projectId);
    if (!project) {
      const error = new Error("Project not found");
      error.statusCode = 404;
      return next(error);
    }

    if (!can(req.user, "manage_members", { project })) {
      const error = new Error("Not authorized to remove members from this team");
      error.statusCode = 403;
      return next(error);
    }

    if (userId === project.creator.toString()) {
      const error = new Error("Cannot remove the project creator from the team");
      error.statusCode = 400;
      return next(error);
    }

    const team = await Team.findOne({ project: projectId });
    if (!team) {
      const error = new Error("Team not found");
      error.statusCode = 404;
      return next(error);
    }

    const beforeLen = team.members.length;
    team.members = team.members.filter((m) => m.user.toString() !== userId);
    if (team.members.length === beforeLen) {
      const error = new Error("User is not a member of this team");
      error.statusCode = 404;
      return next(error);
    }
    await team.save();

    await Application.deleteMany({ project: projectId, applicant: userId, status: "accepted" });

    const newCount = Math.max(1, team.members.length);
    const nextStatus =
      newCount < project.maxTeamSize && project.status === "in-progress" ? "open" : project.status;

    await Project.updateOne({ _id: projectId }, { $set: { memberCount: newCount, status: nextStatus } });

    const remainingIds = team.members.map((m) => m.user);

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
      team,
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  getTeamByProject,
  getMyTeams,
  removeTeamMember,
};
