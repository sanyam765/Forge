const Application = require("../models/application.model");
const Project = require("../models/project.model");
const Team = require("../models/team.model");
const { ActivityEvent } = require("../models/ledger.model");
const { emitPublic, emitToUsers, emitToAdmin } = require("../utils/realtime");
const { can, computeSkillMatch } = require("../utils/rbac");
const { createAndEmitNotifications } = require("../utils/notifications");

// POST /api/applications - Apply to join a project
const applyToProject = async (req, res, next) => {
  try {
    const {
      projectId,
      message,
      requestedRole,
      preferredRole,
      role,
      experienceLevel,
      availability,
      relevantSkills,
      portfolioUrl,
      portfolioLink,
    } = req.body;

    const project = await Project.findById(projectId);
    if (!project) {
      const error = new Error("Project not found");
      error.statusCode = 404;
      return next(error);
    }

    if (project.status === "completed") {
      const error = new Error("This project is already completed");
      error.statusCode = 400;
      return next(error);
    }

    if (project.creator.toString() === req.user._id.toString()) {
      const error = new Error("You cannot apply to your own project");
      error.statusCode = 400;
      return next(error);
    }

    const existingTeam = await Team.findOne({
      project: projectId,
      "members.user": req.user._id,
    });
    if (existingTeam) {
      const error = new Error("You are already a member of this project team");
      error.statusCode = 400;
      return next(error);
    }

    const team = await Team.findOne({ project: projectId });
    const currentSize = team ? team.members.length : project.memberCount || 1;
    if (currentSize >= project.maxTeamSize) {
      const error = new Error("This project team is already full");
      error.statusCode = 400;
      return next(error);
    }

    const existingApp = await Application.findOne({
      project: projectId,
      applicant: req.user._id,
    });
    if (existingApp) {
      const error = new Error("You have already applied to this project");
      error.statusCode = 400;
      return next(error);
    }

    const combinedSkills = Array.from(
      new Set([
        ...(Array.isArray(req.user.skills) ? req.user.skills : []),
        ...(Array.isArray(relevantSkills) ? relevantSkills : []),
      ])
    );
    const skillMatch = computeSkillMatch(project.requiredSkills || [], combinedSkills);

    const application = await Application.create({
      project: projectId,
      applicant: req.user._id,
      message: message ? message.trim() : "",
      requestedRole: (requestedRole || preferredRole || role || "Contributor").trim(),
      experienceLevel: experienceLevel || "Intermediate",
      availability: availability ? availability.trim() : "10-15 hrs/week",
      relevantSkills: combinedSkills,
      portfolioUrl: (portfolioUrl || portfolioLink || "").trim(),
      skillMatchScore: skillMatch.score,
      skillBreakdown: {
        matched: skillMatch.matched,
        missing: skillMatch.missing,
      },
      status: "pending",
    });

    const populatedApp = await Application.findById(application._id)
      .populate("project", "title category status maxTeamSize memberCount")
      .populate("applicant", "name email college skills bio");

    await createAndEmitNotifications(req, [project.creator], {
      projectId: project._id,
      type: "APPLICATION",
      title: `New application on ${project.title}`,
      message: `${req.user.name} applied as ${application.requestedRole}.`,
      link: `/projects/${project._id}/applications`,
    });

    emitToUsers(req, [req.user._id, project.creator], "applications", {
      action: "created",
      projectId,
      applicationId: application._id,
    });
    emitToAdmin(req, "applications", { action: "created", projectId });

    res.status(201).json({
      success: true,
      application: populatedApp,
    });
  } catch (error) {
    if (error && error.code === 11000) {
      const dupErr = new Error("You have already applied to this project");
      dupErr.statusCode = 400;
      return next(dupErr);
    }
    next(error);
  }
};

// GET /api/applications/my - Current user's submitted applications
const getMyApplications = async (req, res, next) => {
  try {
    const applications = await Application.find({ applicant: req.user._id })
      .populate({
        path: "project",
        select: "title description category status maxTeamSize memberCount creator requiredSkills",
        populate: { path: "creator", select: "name college" },
      })
      .sort({ createdAt: -1 });

    res.json({
      success: true,
      applications,
    });
  } catch (error) {
    next(error);
  }
};

// GET /api/applications/project/:projectId - Applications for a specific project (lead/admin only)
const getProjectApplications = async (req, res, next) => {
  try {
    const project = await Project.findById(req.params.projectId);
    if (!project) {
      const error = new Error("Project not found");
      error.statusCode = 404;
      return next(error);
    }

    if (!can(req.user, "review_application", { project })) {
      const error = new Error("Not authorized to view applications for this project");
      error.statusCode = 403;
      return next(error);
    }

    const applications = await Application.find({ project: req.params.projectId })
      .populate("applicant", "name college skills bio createdAt reputation")
      .sort({ createdAt: -1 });

    res.json({
      success: true,
      applications,
    });
  } catch (error) {
    next(error);
  }
};

// PUT /api/applications/:id/accept - Accept applicant directly into project team
const acceptApplication = async (req, res, next) => {
  try {
    const application = await Application.findById(req.params.id);
    if (!application) {
      const error = new Error("Application not found");
      error.statusCode = 404;
      return next(error);
    }

    const project = await Project.findById(application.project);
    if (!project) {
      const error = new Error("Associated project not found");
      error.statusCode = 404;
      return next(error);
    }

    if (!can(req.user, "review_application", { project })) {
      const error = new Error("Only the project lead or platform admin can accept applicants");
      error.statusCode = 403;
      return next(error);
    }

    if (application.status === "accepted") {
      const error = new Error("Application is already accepted");
      error.statusCode = 400;
      return next(error);
    }
    if (application.status === "rejected") {
      const error = new Error("Rejected application cannot be accepted");
      error.statusCode = 400;
      return next(error);
    }

    let team = await Team.findOne({ project: project._id });
    if (!team) {
      team = await Team.create({
        project: project._id,
        members: [{ user: project.creator, role: "Project Lead", joinedAt: new Date() }],
      });
    }

    const alreadyMember = team.members.some(
      (m) => m.user.toString() === application.applicant.toString()
    );
    if (alreadyMember) {
      const error = new Error("Applicant is already in the team");
      error.statusCode = 400;
      return next(error);
    }

    if (team.members.length >= project.maxTeamSize) {
      const error = new Error("Project team is already at full capacity");
      error.statusCode = 400;
      return next(error);
    }

    team.members.push({
      user: application.applicant,
      role: application.requestedRole || "Contributor",
      joinedAt: new Date(),
    });
    await team.save();

    application.status = "accepted";
    application.reviewedAt = new Date();
    application.reviewedBy = req.user._id;
    await application.save();

    const newCount = team.members.length;
    project.memberCount = newCount;
    if (newCount >= project.maxTeamSize) {
      project.status = "in-progress";
    }
    await project.save();

    await ActivityEvent.create({
      project: project._id,
      user: application.applicant,
      type: "MEMBER_JOINED",
      summary: `Joined ${project.title} as ${application.requestedRole || "Contributor"}`,
    });

    await createAndEmitNotifications(req, [application.applicant], {
      projectId: project._id,
      type: "APPLICATION",
      title: `Accepted to ${project.title}`,
      message: `You joined ${project.title} as ${application.requestedRole || "Contributor"}.`,
      link: `/projects/${project._id}/overview`,
    });

    const populatedApp = await Application.findById(application._id)
      .populate("project", "title category status maxTeamSize memberCount")
      .populate("applicant", "name college skills");

    const memberIds = team.members.map((m) => m.user);
    emitPublic(req, "projects", { action: "member-added", projectId: project._id });
    emitToUsers(req, [...memberIds, application.applicant], "teams", {
      action: "updated",
      projectId: project._id,
    });
    emitToUsers(req, [application.applicant, project.creator], "applications", {
      action: "accepted",
      projectId: project._id,
      applicationId: application._id,
    });
    emitToAdmin(req, "applications", { action: "accepted", projectId: project._id });

    res.json({
      success: true,
      message: "Applicant accepted and added to the project team.",
      application: populatedApp,
      team,
    });
  } catch (error) {
    next(error);
  }
};

// PUT /api/applications/:id/reject - Reject a pending application
const rejectApplication = async (req, res, next) => {
  try {
    const application = await Application.findById(req.params.id);
    if (!application) {
      const error = new Error("Application not found");
      error.statusCode = 404;
      return next(error);
    }

    const project = await Project.findById(application.project);
    if (!project) {
      const error = new Error("Associated project not found");
      error.statusCode = 404;
      return next(error);
    }

    if (!can(req.user, "review_application", { project })) {
      const error = new Error("Only the project lead or platform admin can reject applicants");
      error.statusCode = 403;
      return next(error);
    }

    if (application.status === "accepted") {
      const error = new Error("Cannot reject an already accepted applicant");
      error.statusCode = 400;
      return next(error);
    }
    if (application.status === "rejected") {
      const error = new Error("Application is already rejected");
      error.statusCode = 400;
      return next(error);
    }

    application.status = "rejected";
    application.reviewedAt = new Date();
    application.reviewedBy = req.user._id;
    await application.save();

    await createAndEmitNotifications(req, [application.applicant], {
      projectId: project._id,
      type: "APPLICATION",
      title: `Application update on ${project.title}`,
      message: `Your application to ${project.title} was not accepted.`,
      link: `/applications`,
    });

    emitToUsers(req, [application.applicant, project.creator], "applications", {
      action: "rejected",
      projectId: project._id,
      applicationId: application._id,
    });
    emitToAdmin(req, "applications", { action: "rejected", projectId: project._id });

    res.json({
      success: true,
      message: "Application rejected",
      application,
    });
  } catch (error) {
    next(error);
  }
};

// DELETE /api/applications/:id - Withdraw pending application (applicant only)
const withdrawApplication = async (req, res, next) => {
  try {
    const application = await Application.findById(req.params.id);
    if (!application) {
      const error = new Error("Application not found");
      error.statusCode = 404;
      return next(error);
    }

    if (application.applicant.toString() !== req.user._id.toString()) {
      const error = new Error("You can only withdraw your own applications");
      error.statusCode = 403;
      return next(error);
    }

    if (application.status !== "pending") {
      const error = new Error("Only pending applications can be withdrawn");
      error.statusCode = 400;
      return next(error);
    }

    const project = await Project.findById(application.project).select("creator");
    await Application.findByIdAndDelete(req.params.id);

    const targets = project ? [req.user._id, project.creator] : [req.user._id];
    emitToUsers(req, targets, "applications", {
      action: "withdrawn",
      projectId: application.project,
      applicationId: application._id,
    });
    emitToAdmin(req, "applications", { action: "withdrawn", projectId: application.project });

    res.json({
      success: true,
      message: "Application withdrawn",
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  applyToProject,
  getMyApplications,
  getProjectApplications,
  acceptApplication,
  rejectApplication,
  withdrawApplication,
};
