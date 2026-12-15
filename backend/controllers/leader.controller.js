const Project = require("../models/project.model");
const Task = require("../models/task.model");
const Application = require("../models/application.model");
const { isLeadOrAdmin } = require("../utils/rbac");

// GET /api/leader/overview - Team Leader sprint & review console (individual teams up to 10)
const getLeaderOverview = async (req, res, next) => {
  try {
    const allowed = await isLeadOrAdmin(req.user);
    if (!allowed) {
      const error = new Error("Team Leader portal is restricted to Project Leaders, Startups, and Admins.");
      error.statusCode = 403;
      return next(error);
    }

    const ledProjects = await Project.find({ creator: req.user._id }).sort({ createdAt: -1 });
    const projectIds = ledProjects.map((p) => p._id);

    const [reviewTasks, allOpenTasks, pendingAppsCount] = await Promise.all([
      Task.find({ project: { $in: projectIds }, column: "REVIEW" })
        .populate("project", "title")
        .populate("assignee", "name college")
        .sort({ submittedAt: -1, updatedAt: -1 })
        .limit(15),
      Task.find({ project: { $in: projectIds }, column: { $ne: "DONE" } })
        .populate("project", "title")
        .populate("assignee", "name")
        .sort({ updatedAt: -1 })
        .limit(20),
      Application.countDocuments({ project: { $in: projectIds }, status: "pending" }),
    ]);

    res.json({
      success: true,
      stats: {
        ledProjectsCount: ledProjects.length,
        pendingReviewCount: reviewTasks.length,
        activeTasksCount: allOpenTasks.length,
        pendingApplicantsCount: pendingAppsCount,
      },
      ledProjects,
      reviewTasks,
      activeTasks: allOpenTasks,
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  getLeaderOverview,
};
