const User = require("../models/user.model");
const Project = require("../models/project.model");
const Application = require("../models/application.model");
const Team = require("../models/team.model");
const Report = require("../models/report.model");
const Message = require("../models/message.model");
const Task = require("../models/task.model");
const FileNode = require("../models/fileNode.model");
const { FileSnapshot } = require("../models/fileNode.model");
const { OrgMembership } = require("../models/organization.model");
const { ScoreEvent, ActivityEvent, Notification } = require("../models/ledger.model");
const { emitPublic, emitToUsers, emitToAdmin, evictProject, evictUserSessions } = require("../utils/realtime");
const {
  tombstoneProofForDeletedUser,
  tombstoneProofForDeletedProject,
} = require("../services/proof.service");

// GET /api/admin/stats
const getAdminStats = async (req, res, next) => {
  try {
    const [totalUsers, totalProjects, totalApplications, totalTeams, pendingReports] =
      await Promise.all([
        User.countDocuments(),
        Project.countDocuments(),
        Application.countDocuments(),
        Team.countDocuments(),
        Report.countDocuments({ status: "pending" }),
      ]);

    const recentUsers = await User.find()
      .select("-password")
      .sort({ createdAt: -1 })
      .limit(5);

    const recentProjects = await Project.find()
      .populate("creator", "name email college")
      .sort({ createdAt: -1 })
      .limit(5);

    res.json({
      success: true,
      stats: {
        totalUsers,
        totalProjects,
        totalApplications,
        totalTeams,
        pendingReports,
      },
      recentUsers,
      recentProjects,
    });
  } catch (error) {
    next(error);
  }
};

// GET /api/admin/users
const getAllUsers = async (req, res, next) => {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 50));
    const skip = (page - 1) * limit;
    const [total, users] = await Promise.all([
      User.countDocuments(),
      User.find().select("-password").sort({ createdAt: -1 }).skip(skip).limit(limit),
    ]);
    res.json({
      success: true,
      count: users.length,
      total,
      page,
      totalPages: Math.max(1, Math.ceil(total / limit)),
      users,
    });
  } catch (error) {
    next(error);
  }
};

// GET /api/admin/projects
const getAllProjects = async (req, res, next) => {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 50));
    const skip = (page - 1) * limit;
    const [total, projects] = await Promise.all([
      Project.countDocuments(),
      Project.find()
        .populate("creator", "name email college")
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit),
    ]);
    res.json({
      success: true,
      count: projects.length,
      total,
      page,
      totalPages: Math.max(1, Math.ceil(total / limit)),
      projects,
    });
  } catch (error) {
    next(error);
  }
};

// GET /api/admin/reports
const getAllReports = async (req, res, next) => {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 50));
    const skip = (page - 1) * limit;
    const [total, reports] = await Promise.all([
      Report.countDocuments(),
      Report.find()
        .populate({
          path: "project",
          select: "title category status creator",
          populate: { path: "creator", select: "name email" },
        })
        .populate("reporter", "name email college")
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit),
    ]);

    res.json({
      success: true,
      count: reports.length,
      total,
      page,
      totalPages: Math.max(1, Math.ceil(total / limit)),
      reports,
    });
  } catch (error) {
    next(error);
  }
};

// PUT /api/admin/reports/:id
const updateReportStatus = async (req, res, next) => {
  try {
    const { status } = req.body;
    if (!["pending", "reviewed", "dismissed"].includes(status)) {
      const error = new Error("Invalid report status.");
      error.statusCode = 400;
      return next(error);
    }

    const report = await Report.findByIdAndUpdate(
      req.params.id,
      { status },
      { returnDocument: "after" }
    );

    if (!report) {
      const error = new Error("Report not found.");
      error.statusCode = 404;
      return next(error);
    }

    emitToAdmin(req, "reports", { action: "updated", reportId: report._id });

    res.json({ success: true, report });
  } catch (error) {
    next(error);
  }
};

// DELETE /api/admin/users/:id
const deleteUserByAdmin = async (req, res, next) => {
  try {
    const user = await User.findById(req.params.id);
    if (!user) {
      const error = new Error("User not found");
      error.statusCode = 404;
      return next(error);
    }

    if (user.role === "admin") {
      const error = new Error("Admin accounts cannot be deleted directly");
      error.statusCode = 400;
      return next(error);
    }

    const userProjects = await Project.find({ creator: req.params.id }).select("_id");
    const projectIds = userProjects.map((p) => p._id);

    // Clean up projects, teams, applications, reports, and team memberships
    await Promise.all([
      User.findByIdAndDelete(req.params.id),
      Project.deleteMany({ creator: req.params.id }),
      Team.deleteMany({ project: { $in: projectIds } }),
      Application.deleteMany({
        $or: [{ applicant: req.params.id }, { project: { $in: projectIds } }],
      }),
      Report.deleteMany({
        $or: [{ reporter: req.params.id }, { project: { $in: projectIds } }],
      }),
      Message.deleteMany({
        $or: [{ sender: req.params.id }, { project: { $in: projectIds } }],
      }),
      Task.deleteMany({ project: { $in: projectIds } }),
      FileNode.deleteMany({ project: { $in: projectIds } }),
      FileSnapshot.deleteMany({ project: { $in: projectIds } }),
      tombstoneProofForDeletedUser(req.params.id),
      ...projectIds.map((pid) => tombstoneProofForDeletedProject(pid)),
      ActivityEvent.deleteMany({
        $or: [{ user: req.params.id }, { project: { $in: projectIds } }],
      }),
      Notification.deleteMany({
        $or: [{ user: req.params.id }, { project: { $in: projectIds } }],
      }),
      OrgMembership.deleteMany({ user: req.params.id }),
      Team.updateMany({}, { $pull: { members: { user: req.params.id } } }),
    ]);

    evictUserSessions(req, req.params.id, "Your account was removed by an administrator.");
    for (const pid of projectIds) {
      evictProject(req, pid, "Project deleted with owner account.");
    }
    emitToUsers(req, [req.params.id], "users", { action: "deleted", userId: req.params.id });
    emitPublic(req, "projects", { action: "user-deleted", userId: req.params.id });
    emitToAdmin(req, "users", { action: "deleted", userId: req.params.id });

    res.json({ success: true, message: "User deleted successfully" });
  } catch (error) {
    next(error);
  }
};

// DELETE /api/admin/projects/:id
const deleteProjectByAdmin = async (req, res, next) => {
  try {
    const project = await Project.findById(req.params.id);
    if (!project) {
      const error = new Error("Project not found");
      error.statusCode = 404;
      return next(error);
    }

    await Promise.all([
      Project.findByIdAndDelete(req.params.id),
      Team.findOneAndDelete({ project: req.params.id }),
      Application.deleteMany({ project: req.params.id }),
      Report.deleteMany({ project: req.params.id }),
      Message.deleteMany({ project: req.params.id }),
      Task.deleteMany({ project: req.params.id }),
      FileNode.deleteMany({ project: req.params.id }),
      FileSnapshot.deleteMany({ project: req.params.id }),
      tombstoneProofForDeletedProject(req.params.id),
      ActivityEvent.deleteMany({ project: req.params.id }),
      Notification.deleteMany({ project: req.params.id }),
    ]);

    evictProject(req, req.params.id, "Project deleted by an administrator.");
    emitPublic(req, "projects", { action: "deleted", projectId: req.params.id });
    emitToAdmin(req, "projects", { action: "deleted", projectId: req.params.id });

    res.json({ success: true, message: "Project deleted by admin" });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  getAdminStats,
  getAllUsers,
  getAllProjects,
  getAllReports,
  updateReportStatus,
  deleteUserByAdmin,
  deleteProjectByAdmin,
};
