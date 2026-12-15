const mongoose = require("mongoose");
const Project = require("../models/project.model");
const Team = require("../models/team.model");
const Application = require("../models/application.model");
const Report = require("../models/report.model");
const Message = require("../models/message.model");
const Task = require("../models/task.model");
const FileNode = require("../models/fileNode.model");
const { FileSnapshot } = require("../models/fileNode.model");
const { OrgMembership } = require("../models/organization.model");
const { ScoreEvent, ActivityEvent, Notification } = require("../models/ledger.model");
const { emitPublic, emitToUsers, emitToAdmin, evictProject } = require("../utils/realtime");
const { tombstoneProofForDeletedProject } = require("../services/proof.service");
const { validateTeamSize, can } = require("../utils/rbac");

const escapeRegex = (str) => String(str).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// POST /api/projects - Create a new project and initialize its team & workspace
const createProject = async (req, res, next) => {
  const session = await mongoose.startSession();
  try {
    const {
      title,
      description,
      category,
      requiredSkills,
      requiredRoles,
      maxTeamSize,
      projectType,
      deadline,
      department,
      hiringGate,
      organizationId,
    } = req.body;

    if (!title || !description) {
      const error = new Error("Title and description are required.");
      error.statusCode = 400;
      return next(error);
    }

    const targetOrgId = organizationId || req.user.organization || null;
    let orgMembership = null;
    if (targetOrgId) {
      orgMembership = await OrgMembership.findOne({
        organization: targetOrgId,
        user: req.user._id,
      });
      if (!orgMembership && req.user.role !== "admin") {
        const error = new Error("You do not belong to that organization.");
        error.statusCode = 403;
        return next(error);
      }
    }
    if (!can(req.user, "create_project", { orgMembership })) {
      const error = new Error("Your organization role does not permit creating projects.");
      error.statusCode = 403;
      return next(error);
    }

    const defaultSize = targetOrgId ? 10 : 4;
    const capCheck = validateTeamSize(maxTeamSize ?? defaultSize, 1);
    if (!capCheck.valid) {
      const error = new Error(capCheck.message);
      error.statusCode = 400;
      return next(error);
    }

    const rawGate = hiringGate && typeof hiringGate === "object" ? hiringGate : {};
    const normalizedGate = {
      presetKey: typeof rawGate.presetKey === "string" ? rawGate.presetKey.trim() : "custom",
      minProofScore: Math.max(0, Number(rawGate.minProofScore) || 0),
      minApprovedTasks: Math.max(0, Number(rawGate.minApprovedTasks) || 0),
      minExperienceLevel: ["Any", "Beginner", "Intermediate", "Advanced"].includes(
        rawGate.minExperienceLevel
      )
        ? rawGate.minExperienceLevel
        : "Any",
      requirePortfolio: Boolean(rawGate.requirePortfolio),
      strictMode: Boolean(rawGate.strictMode),
      allowedProofLevels: Array.isArray(rawGate.allowedProofLevels)
        ? rawGate.allowedProofLevels.filter((lvl) =>
            ["PEER_REVIEWED", "MACHINE_CHECKED", "INDEPENDENTLY_VERIFIED"].includes(lvl)
          )
        : ["PEER_REVIEWED", "MACHINE_CHECKED", "INDEPENDENTLY_VERIFIED"],
      screeningQuestions: Array.isArray(rawGate.screeningQuestions)
        ? rawGate.screeningQuestions.map((q) => String(q).trim()).filter(Boolean).slice(0, 4)
        : [],
      evaluationRubric: Array.isArray(rawGate.evaluationRubric)
        ? rawGate.evaluationRubric.map((r) => String(r).trim()).filter(Boolean).slice(0, 6)
        : [],
    };

    const rawTrial = req.body?.trialTerms && typeof req.body.trialTerms === "object"
      ? req.body.trialTerms
      : {};
    const normalizedTrial = {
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

    let createdProjectId = null;
    await session.withTransaction(async () => {
      const [project] = await Project.create(
        [
          {
            title: title.trim(),
            description: description.trim(),
            category: category ? category.trim() : "Web Development",
            requiredSkills: Array.isArray(requiredSkills)
              ? requiredSkills.map((s) => String(s).trim()).filter(Boolean)
              : [],
            requiredRoles: Array.isArray(requiredRoles)
              ? requiredRoles.map((r) => String(r).trim()).filter(Boolean)
              : [],
            maxTeamSize: capCheck.value,
            memberCount: 1,
            accountType: targetOrgId ? "startup" : "individual",
            hiringGate: normalizedGate,
            trialTerms: normalizedTrial,
            organization: targetOrgId,
            department: department ? String(department).trim() : "General",
            projectType: projectType || "college",
            deadline: deadline ? new Date(deadline) : undefined,
            creator: req.user._id,
          },
        ],
        { session }
      );

      await Team.create(
        [
          {
            project: project._id,
            members: [
              {
                user: req.user._id,
                role: "Project Lead",
                joinedAt: new Date(),
                membershipStatus: "ACTIVE",
              },
            ],
          },
        ],
        { session }
      );

      await FileNode.create(
        [
          {
            project: project._id,
            path: "README.md",
            language: "markdown",
            content: `# ${project.title}\n\n${project.description}\n`,
            lastEditedBy: req.user._id,
          },
          {
            project: project._id,
            path: "src/index.js",
            language: "javascript",
            content: `// Shared workspace for ${project.title}\nexport function start() {\n  return "Building with Forge";\n}\n`,
            lastEditedBy: req.user._id,
          },
        ],
        { session, ordered: true }
      );

      createdProjectId = project._id;
    });

    const populatedProject = await Project.findById(createdProjectId).populate(
      "creator",
      "name college skills accountType organizationName"
    );

    emitPublic(req, "projects", { action: "created", projectId: createdProjectId });
    emitToUsers(req, [req.user._id], "teams", { action: "created", projectId: createdProjectId });
    emitToAdmin(req, "projects", { action: "created", projectId: createdProjectId });

    res.status(201).json({
      success: true,
      project: populatedProject,
    });
  } catch (error) {
    next(error);
  } finally {
    await session.endSession();
  }
};

// GET /api/projects - List all projects with search, filter, and current team size
const getProjects = async (req, res, next) => {
  try {
    const { search, category, skill, status, projectType } = req.query;
    const filter = {};

    if (search && search.trim()) {
      const searchRegex = new RegExp(escapeRegex(search.trim()), "i");
      filter.$or = [
        { title: searchRegex },
        { description: searchRegex },
        { category: searchRegex },
        { requiredSkills: { $in: [searchRegex] } },
      ];
    }

    if (category && category !== "All") {
      filter.category = category;
    }

    if (skill && skill !== "Any") {
      filter.requiredSkills = { $in: [new RegExp(`^${escapeRegex(skill.trim())}$`, "i")] };
    }

    if (status && status !== "all") {
      filter.status = status;
    }

    if (projectType && projectType !== "all") {
      filter.projectType = projectType;
    }

    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 24));
    const skip = (page - 1) * limit;

    const [total, projects] = await Promise.all([
      Project.countDocuments(filter),
      Project.find(filter)
        .populate("creator", "name college skills accountType organizationName")
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit),
    ]);

    const formattedProjects = projects.map((p) => {
      const pObj = p.toObject();
      const currentTeamSize = pObj.memberCount || 1;
      return {
        ...pObj,
        currentTeamSize,
        spotsAvailable: Math.max(0, p.maxTeamSize - currentTeamSize),
      };
    });

    res.json({
      success: true,
      count: formattedProjects.length,
      total,
      page,
      totalPages: Math.max(1, Math.ceil(total / limit)),
      projects: formattedProjects,
    });
  } catch (error) {
    next(error);
  }
};

// GET /api/projects/:id - Get project detail with team info
const getProjectById = async (req, res, next) => {
  try {
    const project = await Project.findById(req.params.id).populate(
      "creator",
      "name college skills bio"
    );

    if (!project) {
      const error = new Error("Project not found");
      error.statusCode = 404;
      return next(error);
    }

    const team = await Team.findOne({ project: project._id }).populate(
      "members.user",
      "name college skills bio"
    );

    const currentTeamSize = team ? team.members.length : 1;

    res.json({
      success: true,
      project: {
        ...project.toObject(),
        team: team || null,
        currentTeamSize,
        spotsAvailable: Math.max(0, project.maxTeamSize - currentTeamSize),
      },
    });
  } catch (error) {
    next(error);
  }
};

// GET /api/projects/user/my - Projects created by logged-in user
const getMyProjects = async (req, res, next) => {
  try {
    const projects = await Project.find({ creator: req.user._id })
      .populate("creator", "name email college")
      .sort({ createdAt: -1 });

    const projectIds = projects.map((p) => p._id);
    const [teams, applications] = await Promise.all([
      Team.find({ project: { $in: projectIds } }),
      Application.find({ project: { $in: projectIds } }),
    ]);

    const teamSizeMap = {};
    teams.forEach((t) => {
      teamSizeMap[t.project.toString()] = t.members.length;
    });

    const pendingAppsMap = {};
    applications.forEach((a) => {
      if (a.status === "pending") {
        const pId = a.project.toString();
        pendingAppsMap[pId] = (pendingAppsMap[pId] || 0) + 1;
      }
    });

    const formatted = projects.map((p) => {
      const pId = p._id.toString();
      return {
        ...p.toObject(),
        currentTeamSize: teamSizeMap[pId] || 1,
        pendingApplicationsCount: pendingAppsMap[pId] || 0,
      };
    });

    res.json({
      success: true,
      projects: formatted,
    });
  } catch (error) {
    next(error);
  }
};

// PUT /api/projects/:id - Update project (creator only)
const updateProject = async (req, res, next) => {
  try {
    const project = await Project.findById(req.params.id);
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
    if (!can(req.user, "edit_project", { project, orgMembership })) {
      const error = new Error("Not authorized to edit this project");
      error.statusCode = 403;
      return next(error);
    }

    const {
      title,
      description,
      category,
      requiredSkills,
      requiredRoles,
      maxTeamSize,
      projectType,
      deadline,
      status,
    } = req.body;

    if (title) project.title = title.trim();
    if (description) project.description = description.trim();
    if (category) project.category = category.trim();
    if (requiredSkills && Array.isArray(requiredSkills)) {
      project.requiredSkills = requiredSkills.map((s) => String(s).trim()).filter(Boolean);
    }
    if (requiredRoles && Array.isArray(requiredRoles)) {
      project.requiredRoles = requiredRoles.map((r) => String(r).trim()).filter(Boolean);
    }
    if (maxTeamSize !== undefined) {
      const team = await Team.findOne({ project: project._id });
      const currentMembers = team ? team.members.length : project.memberCount || 1;
      const capCheck = validateTeamSize(maxTeamSize, currentMembers);
      if (!capCheck.valid) {
        const error = new Error(capCheck.message);
        error.statusCode = 400;
        return next(error);
      }
      project.maxTeamSize = capCheck.value;
    }
    if (projectType) project.projectType = projectType;
    if (deadline !== undefined) project.deadline = deadline ? new Date(deadline) : null;
    if (status) project.status = status;

    await project.save();

    const team = await Team.findOne({ project: project._id }).select("members.user");
    const memberIds = team ? team.members.map((m) => m.user) : [project.creator];
    emitPublic(req, "projects", { action: "updated", projectId: project._id });
    emitToUsers(req, memberIds, "teams", { action: "updated", projectId: project._id });
    emitToAdmin(req, "projects", { action: "updated", projectId: project._id });

    res.json({ success: true, project });
  } catch (error) {
    next(error);
  }
};

// DELETE /api/projects/:id - Delete project (creator or admin only)
const deleteProject = async (req, res, next) => {
  try {
    const project = await Project.findById(req.params.id);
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
    if (!can(req.user, "delete_project", { project, orgMembership })) {
      const error = new Error("Not authorized to delete this project");
      error.statusCode = 403;
      return next(error);
    }

    const [team, apps] = await Promise.all([
      Team.findOne({ project: req.params.id }).select("members.user"),
      Application.find({ project: req.params.id }).select("applicant"),
    ]);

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

    const affectedUsers = [
      project.creator,
      ...(team ? team.members.map((m) => m.user) : []),
      ...apps.map((a) => a.applicant),
    ];
    evictProject(req, req.params.id, "This project was deleted.");
    emitPublic(req, "projects", { action: "deleted", projectId: req.params.id });
    emitToUsers(req, affectedUsers, "applications", { action: "deleted", projectId: req.params.id });
    emitToUsers(req, affectedUsers, "teams", { action: "deleted", projectId: req.params.id });
    emitToAdmin(req, "projects", { action: "deleted", projectId: req.params.id });

    res.json({ success: true, message: "Project and related records deleted successfully" });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  createProject,
  getProjects,
  getProjectById,
  getMyProjects,
  updateProject,
  deleteProject,
};
