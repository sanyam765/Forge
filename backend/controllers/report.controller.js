const Report = require("../models/report.model");
const Project = require("../models/project.model");
const { emitToAdmin } = require("../utils/realtime");

// POST /api/reports - Submit a report on a project
const createReport = async (req, res, next) => {
  try {
    const { projectId, reason, details } = req.body;

    if (!projectId || !reason || !reason.trim()) {
      const error = new Error("Project ID and reason are required.");
      error.statusCode = 400;
      return next(error);
    }

    const project = await Project.findById(projectId);
    if (!project) {
      const error = new Error("Project not found.");
      error.statusCode = 404;
      return next(error);
    }

    const existingPending = await Report.findOne({
      project: projectId,
      reporter: req.user._id,
      status: "pending",
    });

    if (existingPending) {
      const error = new Error("You already have a pending report for this project.");
      error.statusCode = 409;
      return next(error);
    }

    const report = await Report.create({
      project: projectId,
      reporter: req.user._id,
      reason: reason.trim(),
      details: details ? details.trim() : "",
    });

    emitToAdmin(req, "reports", { action: "created", reportId: report._id });

    res.status(201).json({
      success: true,
      message: "Report submitted to platform administrators.",
      report,
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  createReport,
};
