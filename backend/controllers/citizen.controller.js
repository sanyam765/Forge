const Project = require("../models/project.model");
const Task = require("../models/task.model");
const Application = require("../models/application.model");
const Team = require("../models/team.model");
const { ActivityEvent, ScoreEvent, ProofReceipt } = require("../models/ledger.model");
const { computeSkillMatch } = require("../utils/rbac");
const { computeCandidateReadiness } = require("../utils/hiringBlueprints");

async function loadCitizenProofSnapshot(user, allowedProofLevels = null) {
  const hasLevelFilter = Array.isArray(allowedProofLevels) && allowedProofLevels.length > 0;
  const levelFilter = hasLevelFilter ? { proofLevel: { $in: allowedProofLevels } } : {};

  const [scoreDocs, matchingReceipts, codeEditsCount, reviewsCount] = await Promise.all([
    ScoreEvent.find({ user: user._id, ...levelFilter }).select("points entryType proofLevel"),
    ProofReceipt.find({ contributor: user._id, status: { $ne: "REVERSED" }, ...levelFilter }).select(
      "netPoints proofLevel"
    ),
    ActivityEvent.countDocuments({ user: user._id, type: "CODE_EDIT" }),
    ActivityEvent.countDocuments({ user: user._id, type: "REVIEW_COMMENT" }),
  ]);

  const pointsFromLedger = scoreDocs.reduce((sum, s) => sum + (s.points || 0), 0);
  const reputationScore = hasLevelFilter
    ? Math.max(0, pointsFromLedger)
    : Math.max(Number(user.reputation) || 0, pointsFromLedger);

  const approvedTasksCount = hasLevelFilter
    ? matchingReceipts.length
    : Math.max(
        matchingReceipts.length,
        await Task.countDocuments({ assignee: user._id, column: "DONE" })
      );

  return {
    reputationScore,
    approvedTasksCount,
    codeEditsCount,
    reviewsCount,
    allowedProofLevels: hasLevelFilter ? allowedProofLevels : null,
  };
}

// GET /api/citizen/overview
const getCitizenOverview = async (req, res, next) => {
  try {
    const [proofSnapshot, assignedTasks, myApplications, myTeams, openProjects] = await Promise.all([
      loadCitizenProofSnapshot(req.user),
      Task.find({ assignee: req.user._id, column: { $ne: "DONE" } })
        .populate("project", "title category")
        .sort({ updatedAt: -1 })
        .limit(12),
      Application.find({ applicant: req.user._id })
        .populate("project", "title category status accountType")
        .sort({ createdAt: -1 })
        .limit(12),
      Team.find({ "members.user": req.user._id })
        .populate("project", "title category status maxTeamSize memberCount accountType creator")
        .sort({ updatedAt: -1 }),
      Project.find({ status: "open" })
        .populate("creator", "name organizationName accountType")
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
        const readiness = computeCandidateReadiness({
          project: p,
          skillMatchScore: match.score,
          proofSnapshot,
          experienceLevel: "Intermediate",
          portfolioUrl: "",
        });
        return {
          ...p.toObject(),
          skillMatchScore: match.score,
          qualification: readiness,
        };
      })
      .sort((a, b) => b.qualification.readinessScore - a.qualification.readinessScore)
      .slice(0, 6);

    res.json({
      success: true,
      citizen: {
        proofSnapshot,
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

// GET /api/citizen/qualification/:projectId - Pre-check Citizen readiness vs Project Hiring Gate
const checkCitizenQualification = async (req, res, next) => {
  try {
    const project = await Project.findById(req.params.projectId).select(
      "title requiredSkills hiringGate trialTerms accountType creator"
    );
    if (!project) {
      const error = new Error("Project not found.");
      error.statusCode = 404;
      return next(error);
    }

    const allowedLevels =
      Array.isArray(project.hiringGate?.allowedProofLevels) &&
      project.hiringGate.allowedProofLevels.length > 0
        ? project.hiringGate.allowedProofLevels
        : null;
    const proofSnapshot = await loadCitizenProofSnapshot(req.user, allowedLevels);
    const match = computeSkillMatch(req.user.skills || [], project.requiredSkills || []);
    const readiness = computeCandidateReadiness({
      project,
      skillMatchScore: match.score,
      proofSnapshot,
      experienceLevel: req.query.experienceLevel || "Intermediate",
      portfolioUrl: req.query.portfolioUrl || "",
    });

    res.json({
      success: true,
      projectTitle: project.title,
      hiringGate: project.hiringGate || {},
      trialTerms: project.trialTerms || {},
      skillMatch: match,
      proofSnapshot,
      ...readiness,
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  loadCitizenProofSnapshot,
  getCitizenOverview,
  checkCitizenQualification,
};
