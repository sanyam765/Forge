const Project = require("../models/project.model");
const Task = require("../models/task.model");
const Application = require("../models/application.model");
const Team = require("../models/team.model");
const { computeSkillMatch } = require("../utils/rbac");

// GET /api/citizen/overview - Unified developer home summary
const getCitizenOverview = async (req, res, next) => {
  try {
    const [assignedTasks, myApplications, myTeams, openProjects] = await Promise.all([
      Task.find({ assignee: req.user._id, column: { $ne: "DONE" } })
        .populate("project", "title category")
        .sort({ updatedAt: -1 })
        .limit(12),
      Application.find({ applicant: req.user._id })
        .populate("project", "title category status")
        .sort({ createdAt: -1 })
        .limit(12),
      Team.find({ "members.user": req.user._id })
        .populate("project", "title category status maxTeamSize memberCount creator")
        .sort({ updatedAt: -1 }),
      Project.find({ status: "open" })
        .populate("creator", "name college")
        .sort({ createdAt: -1 })
        .limit(12),
    ]);

    const appliedIds = new Set(myApplications.map((a) => String(a.project?._id || a.project)));
    const recommendedRoles = openProjects
      .filter(
        (p) =>
          String(p.creator?._id || p.creator) !== String(req.user._id) &&
          !appliedIds.has(String(p._id))
      )
      .map((p) => {
        const match = computeSkillMatch(req.user.skills || [], p.requiredSkills || []);
        return {
          ...p.toObject(),
          skillMatchScore: match.score,
        };
      })
      .sort((a, b) => b.skillMatchScore - a.skillMatchScore)
      .slice(0, 6);

    res.json({
      success: true,
      citizen: {
        reputation: Number(req.user.reputation) || 0,
        activeTasksCount: assignedTasks.length,
        applicationsCount: myApplications.length,
        teamsCount: myTeams.length,
      },
      assignedTasks,
      myApplications,
      myTeams,
      recommendedRoles,
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  getCitizenOverview,
};
