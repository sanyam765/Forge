const mongoose = require("mongoose");
const Application = require("../models/application.model");
const Project = require("../models/project.model");
const Team = require("../models/team.model");
const { OrgMembership } = require("../models/organization.model");
const { emitPublic, emitToUsers, emitToAdmin } = require("../utils/realtime");
const { can, computeSkillMatch } = require("../utils/rbac");
const { computeCandidateReadiness } = require("../utils/hiringBlueprints");
const { loadCitizenProofSnapshot } = require("./citizen.controller");
const { enqueueOutbox, processOutboxBatch } = require("../utils/outbox");
const { createAndEmitNotifications } = require("../utils/notifications");

// POST /api/applications - Apply to join a project
const applyToProject = async (req, res, next) => {
  try {
    const {
      projectId,
      message,
      requestedRole,
      experienceLevel,
      availability,
      relevantSkills,
      portfolioUrl,
      screeningAnswers,
    } = req.body;

    if (!projectId) {
      const error = new Error("Project ID is required");
      error.statusCode = 400;
      return next(error);
    }

    const cleanPortfolioUrl = typeof portfolioUrl === "string" ? portfolioUrl.trim() : "";
    if (cleanPortfolioUrl && !/^https?:\/\/\S+$/i.test(cleanPortfolioUrl)) {
      const error = new Error("Portfolio / GitHub link must start with http:// or https://");
      error.statusCode = 400;
      return next(error);
    }

    const validLevels = ["Beginner", "Intermediate", "Advanced"];
    const cleanExperience = validLevels.includes(experienceLevel) ? experienceLevel : "Intermediate";
    const cleanAvailability =
      typeof availability === "string" && availability.trim()
        ? availability.trim()
        : "10-15 hrs/week";
    const cleanSkills = Array.isArray(relevantSkills)
      ? relevantSkills.map((s) => String(s).trim()).filter(Boolean)
      : [];

    const project = await Project.findById(projectId);
    if (!project) {
      const error = new Error("Project not found");
      error.statusCode = 404;
      return next(error);
    }

    // Rule: Cannot apply to own project
    if (project.creator.toString() === req.user._id.toString()) {
      const error = new Error("You are the creator of this project and already lead it.");
      error.statusCode = 400;
      return next(error);
    }

    // Rule: Cannot apply if project is not open
    if (project.status !== "open") {
      const error = new Error(`This project is ${project.status} and not accepting new applications.`);
      error.statusCode = 400;
      return next(error);
    }

    // Rule: Check if team is already full
    const team = await Team.findOne({ project: projectId });
    if (team && team.members.length >= project.maxTeamSize) {
      const error = new Error("This team has reached its maximum capacity.");
      error.statusCode = 400;
      return next(error);
    }

    // Rule: Check if user is already a team member
    if (team && team.members.some((m) => m.user.toString() === req.user._id.toString())) {
      const error = new Error("You are already a member of this project's team.");
      error.statusCode = 400;
      return next(error);
    }

    // Rule: Check if existing application exists
    const existingApp = await Application.findOne({
      project: projectId,
      applicant: req.user._id,
    });

    const skillMatch = computeSkillMatch(
      [...(req.user.skills || []), ...cleanSkills],
      project.requiredSkills || []
    );

    const allowedLevels =
      Array.isArray(project.hiringGate?.allowedProofLevels) &&
      project.hiringGate.allowedProofLevels.length > 0
        ? project.hiringGate.allowedProofLevels
        : null;
    const proofSnapshot = await loadCitizenProofSnapshot(req.user, allowedLevels);
    const cleanAnswers = Array.isArray(screeningAnswers)
      ? screeningAnswers
          .map((item) => ({
            question: typeof item?.question === "string" ? item.question.trim().slice(0, 300) : "",
            answer: typeof item?.answer === "string" ? item.answer.trim().slice(0, 1000) : "",
          }))
          .filter((a) => a.question || a.answer)
      : [];

    const readiness = computeCandidateReadiness({
      project,
      skillMatchScore: skillMatch.score,
      proofSnapshot,
      experienceLevel: cleanExperience,
      portfolioUrl: cleanPortfolioUrl,
      screeningAnswers: cleanAnswers,
    });

    if (project.hiringGate?.strictMode && readiness.qualificationStatus === "BELOW_GATE") {
      const unmet = readiness.gateChecks
        .filter((g) => !g.passed)
        .map((g) => g.label)
        .join(", ");
      const error = new Error(
        `Qualification gate not met for this role: ${unmet}.`
      );
      error.statusCode = 403;
      error.failedReasons = readiness.failedReasons;
      error.gateChecks = readiness.gateChecks;
      return next(error);
    }

    if (existingApp) {
      if (existingApp.status === "pending") {
        const error = new Error("You already have a pending application for this project.");
        error.statusCode = 409;
        return next(error);
      }
      if (existingApp.status === "accepted") {
        const error = new Error("Your application to this project was already accepted.");
        error.statusCode = 409;
        return next(error);
      }
      if (existingApp.status === "trial_offered") {
        const error = new Error("You have an active trial offer awaiting your response on this project.");
        error.statusCode = 409;
        return next(error);
      }
      // If previously rejected, allow re-applying by updating the status to pending
      existingApp.status = "pending";
      existingApp.version = (existingApp.version || 1) + 1;
      existingApp.message = message ? message.trim() : "";
      existingApp.requestedRole = requestedRole ? requestedRole.trim() : "Contributor";
      existingApp.experienceLevel = cleanExperience;
      existingApp.availability = cleanAvailability;
      existingApp.relevantSkills = cleanSkills;
      existingApp.portfolioUrl = cleanPortfolioUrl;
      existingApp.skillMatchScore = skillMatch.score;
      existingApp.skillBreakdown = { matched: skillMatch.matched, missing: skillMatch.missing };
      existingApp.screeningAnswers = cleanAnswers;
      existingApp.proofSnapshot = proofSnapshot;
      existingApp.readinessScore = readiness.readinessScore;
      existingApp.qualificationStatus = readiness.qualificationStatus;
      existingApp.gateChecks = readiness.gateChecks;
      existingApp.qualificationReasons = readiness.passedReasons;
      existingApp.failedReasons = readiness.failedReasons;
      existingApp.trialTerms = project.trialTerms || {};
      await existingApp.save();

      emitToUsers(req, [project.creator, req.user._id], "applications", {
        action: "re-submitted",
        projectId,
      });
      emitToAdmin(req, "applications", { action: "re-submitted", projectId });

      return res.status(200).json({
        success: true,
        message: "Application re-submitted successfully",
        application: existingApp,
      });
    }

    const application = await Application.create({
      project: projectId,
      applicant: req.user._id,
      message: message ? message.trim() : "",
      requestedRole: requestedRole ? requestedRole.trim() : "Contributor",
      experienceLevel: cleanExperience,
      availability: cleanAvailability,
      relevantSkills: cleanSkills,
      portfolioUrl: cleanPortfolioUrl,
      skillMatchScore: skillMatch.score,
      skillBreakdown: { matched: skillMatch.matched, missing: skillMatch.missing },
      screeningAnswers: cleanAnswers,
      proofSnapshot,
      readinessScore: readiness.readinessScore,
      qualificationStatus: readiness.qualificationStatus,
      gateChecks: readiness.gateChecks,
      qualificationReasons: readiness.passedReasons,
      failedReasons: readiness.failedReasons,
      trialTerms: project.trialTerms || {},
      status: "pending",
      version: 1,
    });

    emitToUsers(req, [project.creator, req.user._id], "applications", {
      action: "created",
      projectId,
    });
    emitToAdmin(req, "applications", { action: "created", projectId });
    await createAndEmitNotifications(req, [project.creator], {
      projectId,
      type: "APPLICATION",
      title: `New applicant for ${project.title}`,
      message: `${req.user.name} applied (${skillMatch.score}% skill match).`,
      link: `/projects/${projectId}/applicants`,
    });

    res.status(201).json({
      success: true,
      message: "Application submitted successfully",
      application,
    });
  } catch (error) {
    if (error.code === 11000) {
      const duplicateError = new Error("You have already applied to this project.");
      duplicateError.statusCode = 409;
      return next(duplicateError);
    }
    next(error);
  }
};

// GET /api/applications/my - Get all applications submitted by current user
const getMyApplications = async (req, res, next) => {
  try {
    const applications = await Application.find({ applicant: req.user._id })
      .populate({
        path: "project",
        populate: { path: "creator", select: "name email college" },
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

// GET /api/applications/project/:projectId - Project creator reviews applications
const getProjectApplications = async (req, res, next) => {
  try {
    const project = await Project.findById(req.params.projectId);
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
      const error = new Error("Not authorized to review applications for this project");
      error.statusCode = 403;
      return next(error);
    }

    const applications = await Application.find({ project: req.params.projectId })
      .populate("applicant", "name email college skills bio reputation createdAt")
      .sort({ readinessScore: -1, skillMatchScore: -1, createdAt: -1 });

    res.json({
      success: true,
      applications,
    });
  } catch (error) {
    next(error);
  }
};

// PUT /api/applications/:id/accept - Atomically accept an application inside a transaction
const acceptApplication = async (req, res, next) => {
  const session = await mongoose.startSession();
  try {
    const initialApp = await Application.findById(req.params.id).populate("project");
    if (!initialApp || !initialApp.project) {
      const error = new Error("Application not found");
      error.statusCode = 404;
      return next(error);
    }

    const project = initialApp.project;
    let orgMembership = null;
    if (project.organization) {
      orgMembership = await OrgMembership.findOne({
        organization: project.organization,
        user: req.user._id,
      });
    }
    if (!can(req.user, "manage_members", { project, orgMembership })) {
      const error = new Error("Not authorized to manage applications for this project");
      error.statusCode = 403;
      return next(error);
    }

    const expectedVersion =
      req.body?.version !== undefined ? Number(req.body.version) : initialApp.version;

    const rawTrial = req.body?.trialTerms && typeof req.body.trialTerms === "object"
      ? req.body.trialTerms
      : project.trialTerms || {};
    const trialTerms = {
      scope:
        typeof rawTrial.scope === "string" && rawTrial.scope.trim()
          ? rawTrial.scope.trim().slice(0, 400)
          : "7-day sprint milestone & reviewed code submission",
      durationDays: Math.min(60, Math.max(1, Number(rawTrial.durationDays) || 7)),
      compensationType: rawTrial.compensationType === "PAID" ? "PAID" : "UNPAID",
      compensationAmount:
        typeof rawTrial.compensationAmount === "string"
          ? rawTrial.compensationAmount.trim().slice(0, 80)
          : "",
    };

    if (req.body?.requireTrialConfirmation === true) {
      const offeredApp = await Application.findOneAndUpdate(
        {
          _id: initialApp._id,
          status: "pending",
          version: expectedVersion,
        },
        {
          $set: { status: "trial_offered", trialTerms },
          $inc: { version: 1 },
        },
        { returnDocument: "after" }
      );
      if (!offeredApp) {
        const err = new Error("Application was already decided or updated concurrently.");
        err.statusCode = 409;
        return next(err);
      }

      emitToUsers(req, [project.creator, offeredApp.applicant], "applications", {
        action: "trial-offered",
        projectId: project._id,
      });
      await createAndEmitNotifications(req, [offeredApp.applicant], {
        projectId: project._id,
        type: "TRIAL",
        title: `Trial Offer for ${project.title}`,
        message: `${trialTerms.durationDays}-day ${trialTerms.compensationType} trial (${trialTerms.scope}). Review & accept in Applications.`,
        link: `/app/applications`,
      });

      return res.json({
        success: true,
        message: "Trial offer sent to applicant for confirmation.",
        application: offeredApp,
      });
    }

    let updatedApplication = null;
    let updatedMemberIds = [];

    await session.withTransaction(async () => {
      // 1. Ensure team exists & sync memberCount baseline if legacy doc lacked it
      let team = await Team.findOne({ project: project._id }).session(session);
      if (!team) {
        const [createdTeam] = await Team.create(
          [
            {
              project: project._id,
              members: [
                {
                  user: project.creator,
                  role: "Project Lead",
                  joinedAt: new Date(),
                  membershipStatus: "ACTIVE",
                },
              ],
            },
          ],
          { session }
        );
        team = createdTeam;
      }

      // 2. Atomically reserve 1 slot only if memberCount < maxTeamSize
      const reservedProject = await Project.findOneAndUpdate(
        {
          _id: project._id,
          $expr: { $lt: ["$memberCount", "$maxTeamSize"] },
        },
        { $inc: { memberCount: 1 } },
        { session, returnDocument: "after" }
      );
      if (!reservedProject) {
        const err = new Error("Team is already at maximum capacity");
        err.statusCode = 409;
        throw err;
      }

      // 3. Optimistically transition Application only from PENDING at expected version
      const app = await Application.findOneAndUpdate(
        {
          _id: initialApp._id,
          status: "pending",
          version: expectedVersion,
        },
        {
          $set: { status: "accepted" },
          $inc: { version: 1 },
        },
        { session, returnDocument: "after" }
      );
      if (!app) {
        const err = new Error("Application was already decided or updated concurrently.");
        err.statusCode = 409;
        throw err;
      }

      // 4. Add applicant on a 7-day trial
      const alreadyMember = team.members.some(
        (m) => m.user.toString() === app.applicant.toString()
      );
      if (alreadyMember) {
        const err = new Error("Applicant is already a team member.");
        err.statusCode = 409;
        throw err;
      }

      const trialEndsAt = new Date(Date.now() + trialTerms.durationDays * 24 * 60 * 60 * 1000);
      team.members.push({
        user: app.applicant,
        role: app.requestedRole || "Member",
        joinedAt: new Date(),
        membershipStatus: "TRIAL",
        trialEndsAt,
        trialTerms,
      });
      await team.save({ session });

      if (reservedProject.memberCount >= reservedProject.maxTeamSize) {
        await Project.updateOne(
          { _id: project._id },
          { $set: { status: "in-progress" } },
          { session }
        );
      }

      // 5. Record Outbox event inside the SAME transaction
      await enqueueOutbox(
        "MEMBER_ACCEPTED",
        {
          projectId: project._id,
          organizationId: project.organization || null,
          applicantId: app.applicant,
          actorId: req.user._id,
          summary: `Joined ${project.title} on 7-day trial`,
        },
        session
      );

      updatedApplication = app;
      updatedMemberIds = team.members.map((m) => m.user);
    });

    setImmediate(() => {
      processOutboxBatch().catch(() => {});
    });

    emitPublic(req, "projects", { action: "team-updated", projectId: project._id });
    emitToUsers(req, [project.creator, updatedApplication.applicant], "applications", {
      action: "accepted",
      projectId: project._id,
    });
    emitToUsers(req, [...updatedMemberIds, project.creator, updatedApplication.applicant], "teams", {
      action: "member-added",
      projectId: project._id,
    });
    emitToAdmin(req, "applications", { action: "accepted", projectId: project._id });
    await createAndEmitNotifications(req, [updatedApplication.applicant], {
      projectId: project._id,
      type: "APPLICATION",
      title: `Accepted into ${project.title}!`,
      message: `Your 7-day trial started. Open the Team Workspace to start collaborating.`,
      link: `/projects/${project._id}/board`,
    });

    res.json({
      success: true,
      message: "Application accepted and member added on a 7-day trial",
      application: updatedApplication,
    });
  } catch (error) {
    next(error);
  } finally {
    await session.endSession();
  }
};

// PUT /api/applications/:id/reject - Reject an application atomically
const rejectApplication = async (req, res, next) => {
  try {
    const application = await Application.findById(req.params.id).populate("project");
    if (!application) {
      const error = new Error("Application not found");
      error.statusCode = 404;
      return next(error);
    }

    const project = application.project;
    let orgMembership = null;
    if (project.organization) {
      orgMembership = await OrgMembership.findOne({
        organization: project.organization,
        user: req.user._id,
      });
    }
    if (!can(req.user, "manage_members", { project, orgMembership })) {
      const error = new Error("Not authorized to manage applications for this project");
      error.statusCode = 403;
      return next(error);
    }

    const expectedVersion =
      req.body?.version !== undefined ? Number(req.body.version) : application.version;

    const updated = await Application.findOneAndUpdate(
      { _id: application._id, status: "pending", version: expectedVersion },
      { $set: { status: "rejected" }, $inc: { version: 1 } },
      { returnDocument: "after" }
    );
    if (!updated) {
      const error = new Error("Application has already been decided or modified concurrently.");
      error.statusCode = 409;
      return next(error);
    }

    emitToUsers(req, [project.creator, updated.applicant], "applications", {
      action: "rejected",
      projectId: project._id,
    });
    emitToAdmin(req, "applications", { action: "rejected", projectId: project._id });

    res.json({
      success: true,
      message: "Application rejected",
      application: updated,
    });
  } catch (error) {
    next(error);
  }
};

// DELETE /api/applications/:id - Withdraw / delete application (applicant or admin only)
const withdrawApplication = async (req, res, next) => {
  try {
    const application = await Application.findById(req.params.id).populate("project", "creator");
    if (!application) {
      const error = new Error("Application not found");
      error.statusCode = 404;
      return next(error);
    }

    // Must be applicant or admin
    if (application.applicant.toString() !== req.user._id.toString() && req.user.role !== "admin") {
      const error = new Error("Not authorized to withdraw this application");
      error.statusCode = 403;
      return next(error);
    }

    const projectId = application.project?._id || application.project;
    const creatorId = application.project?.creator;

    await Application.findByIdAndDelete(req.params.id);

    emitToUsers(req, [creatorId, application.applicant], "applications", {
      action: "withdrawn",
      projectId,
    });
    emitToAdmin(req, "applications", { action: "withdrawn", projectId });

    res.json({
      success: true,
      message: "Application withdrawn successfully",
    });
  } catch (error) {
    next(error);
  }
};

const respondToTrialOffer = async (req, res, next) => {
  const session = await mongoose.startSession();
  try {
    const initialApp = await Application.findById(req.params.id).populate("project");
    if (!initialApp || !initialApp.project) {
      const error = new Error("Application not found");
      error.statusCode = 404;
      return next(error);
    }
    if (String(initialApp.applicant) !== String(req.user._id)) {
      const error = new Error("Only the applicant can accept or decline this trial offer.");
      error.statusCode = 403;
      return next(error);
    }
    if (initialApp.status !== "trial_offered") {
      const error = new Error("No active trial offer awaits confirmation on this application.");
      error.statusCode = 409;
      return next(error);
    }

    const project = initialApp.project;
    if (req.body?.accept === false) {
      const declined = await Application.findOneAndUpdate(
        { _id: initialApp._id, status: "trial_offered" },
        { $set: { status: "trial_declined" }, $inc: { version: 1 } },
        { returnDocument: "after" }
      );
      emitToUsers(req, [project.creator, req.user._id], "applications", {
        action: "trial-declined",
        projectId: project._id,
      });
      return res.json({ success: true, application: declined });
    }

    let acceptedApp = null;
    let updatedMemberIds = [];
    const terms = initialApp.trialTerms || project.trialTerms || {
      scope: "Sprint trial",
      durationDays: 7,
      compensationType: "UNPAID",
      compensationAmount: "",
    };

    await session.withTransaction(async () => {
      let team = await Team.findOne({ project: project._id }).session(session);
      if (!team) {
        const [createdTeam] = await Team.create(
          [
            {
              project: project._id,
              members: [
                {
                  user: project.creator,
                  role: "Project Lead",
                  joinedAt: new Date(),
                  membershipStatus: "ACTIVE",
                },
              ],
            },
          ],
          { session }
        );
        team = createdTeam;
      }

      const reservedProject = await Project.findOneAndUpdate(
        { _id: project._id, $expr: { $lt: ["$memberCount", "$maxTeamSize"] } },
        { $inc: { memberCount: 1 } },
        { session, returnDocument: "after" }
      );
      if (!reservedProject) {
        const err = new Error("Team is already at maximum capacity");
        err.statusCode = 409;
        throw err;
      }

      acceptedApp = await Application.findOneAndUpdate(
        { _id: initialApp._id, status: "trial_offered" },
        { $set: { status: "accepted" }, $inc: { version: 1 } },
        { session, returnDocument: "after" }
      );
      if (!acceptedApp) {
        const err = new Error("Trial offer was modified concurrently.");
        err.statusCode = 409;
        throw err;
      }

      const trialEndsAt = new Date(
        Date.now() + Math.max(1, Number(terms.durationDays) || 7) * 24 * 60 * 60 * 1000
      );
      team.members.push({
        user: acceptedApp.applicant,
        role: acceptedApp.requestedRole || "Member",
        joinedAt: new Date(),
        membershipStatus: "TRIAL",
        trialEndsAt,
        trialTerms: terms,
      });
      await team.save({ session });

      await enqueueOutbox(
        "MEMBER_ACCEPTED",
        {
          projectId: project._id,
          organizationId: project.organization || null,
          applicantId: acceptedApp.applicant,
          actorId: project.creator,
          summary: `Accepted ${terms.durationDays}-day ${terms.compensationType} trial on ${project.title}`,
        },
        session
      );

      updatedMemberIds = team.members.map((m) => m.user);
    });

    setImmediate(() => processOutboxBatch().catch(() => {}));
    emitPublic(req, "projects", { action: "team-updated", projectId: project._id });
    emitToUsers(req, [...updatedMemberIds, project.creator, req.user._id], "teams", {
      action: "member-added",
      projectId: project._id,
    });

    res.json({
      success: true,
      message: "Trial terms accepted and added to project team.",
      application: acceptedApp,
    });
  } catch (error) {
    next(error);
  } finally {
    await session.endSession();
  }
};

module.exports = {
  applyToProject,
  getMyApplications,
  getProjectApplications,
  acceptApplication,
  respondToTrialOffer,
  rejectApplication,
  withdrawApplication,
};
