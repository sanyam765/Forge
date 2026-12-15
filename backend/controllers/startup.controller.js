const User = require("../models/user.model");
const Project = require("../models/project.model");
const Application = require("../models/application.model");
const Task = require("../models/task.model");
const { Organization, OrgMembership } = require("../models/organization.model");
const { AuditLog } = require("../models/ledger.model");
const { can, isLeadOrAdmin } = require("../utils/rbac");
const { HIRING_BLUEPRINTS } = require("../utils/hiringBlueprints");
const { acceptApplication, rejectApplication } = require("./application.controller");

// POST /api/startup/organizations - Create an organization and assign caller as OWNER via membership
const createOrganization = async (req, res, next) => {
  try {
    const rawName = req.body?.name;
    const name = typeof rawName === "string" ? rawName.trim() : "";
    if (name.length < 2 || name.length > 120) {
      const error = new Error("Organization name must be between 2 and 120 characters.");
      error.statusCode = 400;
      return next(error);
    }

    const existingMembership = await OrgMembership.findOne({ user: req.user._id, role: "OWNER" });
    if (existingMembership) {
      const existingOrg = await Organization.findById(existingMembership.organization);
      if (existingOrg) {
        return res.status(200).json({
          success: true,
          organization: existingOrg,
          membership: existingMembership,
        });
      }
    }

    const org = await Organization.create({ name, owner: req.user._id });
    const membership = await OrgMembership.create({
      organization: org._id,
      user: req.user._id,
      role: "OWNER",
      department:
        typeof req.body?.department === "string" && req.body.department.trim()
          ? req.body.department.trim()
          : "Engineering",
    });

    await User.updateOne(
      { _id: req.user._id },
      { $set: { organization: org._id, organizationName: org.name } }
    );

    await AuditLog.create({
      organization: org._id,
      actor: req.user._id,
      action: "ORGANIZATION_CREATED",
      target: String(org._id),
      details: `${req.user.name} created organization ${org.name}`,
    });

    res.status(201).json({ success: true, organization: org, membership });
  } catch (error) {
    next(error);
  }
};

// GET /api/startup/dashboard - Org-wide Startup Console
const getStartupDashboard = async (req, res, next) => {
  try {
    const membership = await OrgMembership.findOne({ user: req.user._id }).populate("organization");
    if (!membership || !membership.organization) {
      return res.json({
        success: true,
        hasOrganization: false,
      });
    }

    const org = membership.organization;
    const [members, projects, auditLogs] = await Promise.all([
      OrgMembership.find({ organization: org._id })
        .populate("user", "name email college reputation skills")
        .sort({ createdAt: 1 }),
      Project.find({ organization: org._id }).sort({ createdAt: -1 }),
      can(req.user, "view_audit", { orgMembership: membership })
        ? AuditLog.find({ organization: org._id })
            .populate("actor", "name")
            .sort({ createdAt: -1 })
            .limit(30)
        : Promise.resolve([]),
    ]);

    const projectIds = projects.map((p) => p._id);
    const pendingAppsCount = await Application.countDocuments({
      project: { $in: projectIds },
      status: "pending",
    });

    res.json({
      success: true,
      hasOrganization: true,
      organization: org,
      myRole: membership.role,
      stats: {
        memberCount: members.length,
        projectCount: projects.length,
        pendingApplications: pendingAppsCount,
        totalSeatsAllocated: projects.reduce((sum, p) => sum + (p.memberCount || 1), 0),
      },
      members,
      projects,
      auditLogs,
    });
  } catch (error) {
    next(error);
  }
};

// POST /api/startup/members - Add or update org member role & department
const upsertOrgMember = async (req, res, next) => {
  try {
    const requesterMembership = await OrgMembership.findOne({ user: req.user._id });
    if (!requesterMembership || !can(req.user, "manage_org", { orgMembership: requesterMembership })) {
      const error = new Error("Only organization Owners can manage organization roles.");
      error.statusCode = 403;
      return next(error);
    }

    const { email, role, department } = req.body;
    if (!email || !["OWNER", "MANAGER", "MEMBER", "VIEWER"].includes(role)) {
      const error = new Error("Provide a valid member email and role (OWNER, MANAGER, MEMBER, VIEWER).");
      error.statusCode = 400;
      return next(error);
    }

    const targetUser = await User.findOne({ email: String(email).trim().toLowerCase() });
    if (!targetUser) {
      const error = new Error("No Forge user found with that email address.");
      error.statusCode = 404;
      return next(error);
    }

    const org = await Organization.findById(requesterMembership.organization);
    const updated = await OrgMembership.findOneAndUpdate(
      { organization: org._id, user: targetUser._id },
      {
        $set: {
          role,
          department: department ? String(department).trim() : "Engineering",
        },
      },
      { upsert: true, returnDocument: "after" }
    ).populate("user", "name email college reputation");

    await User.updateOne(
      { _id: targetUser._id },
      { $set: { organization: org._id, organizationName: org.name } }
    );

    await AuditLog.create({
      organization: org._id,
      actor: req.user._id,
      action: "ORG_ROLE_UPDATED",
      target: targetUser.email,
      details: `Set ${targetUser.name} as ${role} in ${updated.department}`,
    });

    res.json({ success: true, member: updated });
  } catch (error) {
    next(error);
  }
};

// POST /api/startup/departments - Add a department to the Startup org
const addDepartment = async (req, res, next) => {
  try {
    const requesterMembership = await OrgMembership.findOne({ user: req.user._id });
    if (!requesterMembership || !can(req.user, "manage_org", { orgMembership: requesterMembership })) {
      const error = new Error("Only organization Owners can add departments.");
      error.statusCode = 403;
      return next(error);
    }

    const name = typeof req.body?.name === "string" ? req.body.name.trim() : "";
    if (name.length < 2 || name.length > 60) {
      const error = new Error("Department name must be 2–60 characters.");
      error.statusCode = 400;
      return next(error);
    }

    const org = await Organization.findByIdAndUpdate(
      requesterMembership.organization,
      { $addToSet: { departments: name } },
      { returnDocument: "after" }
    );

    await AuditLog.create({
      organization: org._id,
      actor: req.user._id,
      action: "DEPARTMENT_ADDED",
      target: name,
      details: `Added department "${name}"`,
    });

    res.json({ success: true, organization: org });
  } catch (error) {
    next(error);
  }
};

// GET /api/startup/hiring-templates - Curated role blueprints ("What to ask applicants")
const getHiringTemplates = async (_req, res) => {
  res.json({ success: true, templates: HIRING_BLUEPRINTS });
};

// PUT /api/startup/projects/:projectId/hiring-gate - Configure proof gates & screening questions
const updateProjectHiringGate = async (req, res, next) => {
  try {
    const project = await Project.findById(req.params.projectId);
    if (!project) {
      const error = new Error("Project not found.");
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
    if (!can(req.user, "manage_hiring_gate", { project, orgMembership })) {
      const error = new Error("Only Project Leads or Organization Owners/Managers can configure hiring gates.");
      error.statusCode = 403;
      return next(error);
    }

    const raw = req.body?.hiringGate || req.body || {};
    project.hiringGate = {
      presetKey: typeof raw.presetKey === "string" ? raw.presetKey.trim() : "custom",
      minProofScore: Math.max(0, Number(raw.minProofScore) || 0),
      minApprovedTasks: Math.max(0, Number(raw.minApprovedTasks) || 0),
      minExperienceLevel: ["Any", "Beginner", "Intermediate", "Advanced"].includes(
        raw.minExperienceLevel
      )
        ? raw.minExperienceLevel
        : "Any",
      requirePortfolio: Boolean(raw.requirePortfolio),
      strictMode: Boolean(raw.strictMode),
      screeningQuestions: Array.isArray(raw.screeningQuestions)
        ? raw.screeningQuestions.map((q) => String(q).trim()).filter(Boolean).slice(0, 4)
        : [],
      evaluationRubric: Array.isArray(raw.evaluationRubric)
        ? raw.evaluationRubric.map((r) => String(r).trim()).filter(Boolean).slice(0, 6)
        : [],
    };
    await project.save();
    res.json({ success: true, hiringGate: project.hiringGate, project });
  } catch (error) {
    next(error);
  }
};

// GET /api/startup/talent-pool - Vetted contributors ranked by Proof Score, Approved Tasks & Edits
const getTalentPool = async (req, res, next) => {
  try {
    const allowed = await isLeadOrAdmin(req.user);
    if (!allowed) {
      const error = new Error("Only Project Leads, Org Owners/Managers, and Admins can query the Talent Pool.");
      error.statusCode = 403;
      return next(error);
    }

    const minPoints = Math.max(0, Number(req.query.minPoints) || 0);
    const skillFilter = typeof req.query.skill === "string" ? req.query.skill.trim().toLowerCase() : "";

    const candidates = await User.find({ role: { $ne: "admin" }, _id: { $ne: req.user._id } })
      .select("name email college skills bio reputation createdAt")
      .sort({ reputation: -1, createdAt: -1 })
      .limit(50);

    const ids = candidates.map((c) => c._id);
    const [taskAgg, editAgg, scoreAgg] = await Promise.all([
      Task.aggregate([
        { $match: { assignee: { $in: ids }, column: "DONE" } },
        { $group: { _id: "$assignee", approvedTasks: { $sum: 1 } } },
      ]),
      ActivityEvent.aggregate([
        { $match: { user: { $in: ids }, type: "CODE_EDIT" } },
        { $group: { _id: "$user", codeEdits: { $sum: 1 } } },
      ]),
      ScoreEvent.aggregate([
        { $match: { user: { $in: ids } } },
        { $group: { _id: "$user", ledgerPoints: { $sum: "$points" } } },
      ]),
    ]);

    const taskMap = new Map(taskAgg.map((t) => [String(t._id), t.approvedTasks]));
    const editMap = new Map(editAgg.map((e) => [String(e._id), e.codeEdits]));
    const scoreMap = new Map(scoreAgg.map((s) => [String(s._id), s.ledgerPoints]));

    const talent = candidates
      .map((u) => {
        const uid = String(u._id);
        const proofScore = Math.max(Number(u.reputation) || 0, scoreMap.get(uid) || 0);
        const approvedTasks = taskMap.get(uid) || 0;
        const codeEdits = editMap.get(uid) || 0;
        return {
          _id: u._id,
          name: u.name,
          college: u.college,
          skills: u.skills || [],
          bio: u.bio || "",
          proofScore,
          approvedTasks,
          codeEdits,
          verifiedBuilder: approvedTasks > 0 || proofScore >= 15,
        };
      })
      .filter((t) => {
        if (t.proofScore < minPoints) return false;
        if (skillFilter && !t.skills.some((s) => s.toLowerCase().includes(skillFilter))) {
          return false;
        }
        return true;
      })
      .sort((a, b) => b.proofScore - a.proofScore || b.approvedTasks - a.approvedTasks);

    res.json({ success: true, talent });
  } catch (error) {
    next(error);
  }
};

// PUT /api/startup/applications/:id/fast-track - Save triage note or 1-click accept/reject
const fastTrackApplication = async (req, res, next) => {
  try {
    const appDoc = await Application.findById(req.params.id).populate("project");
    if (!appDoc || !appDoc.project) {
      const error = new Error("Application not found.");
      error.statusCode = 404;
      return next(error);
    }

    let orgMembership = null;
    if (appDoc.project.organization) {
      orgMembership = await OrgMembership.findOne({
        organization: appDoc.project.organization,
        user: req.user._id,
      });
    }
    if (!can(req.user, "triage_applications", { project: appDoc.project, orgMembership })) {
      const error = new Error("Not authorized to triage applications for this project.");
      error.statusCode = 403;
      return next(error);
    }

    const action = req.body?.action;
    const startupNotes =
      typeof req.body?.startupNotes === "string" ? req.body.startupNotes.trim().slice(0, 500) : "";

    if (startupNotes) {
      await Application.updateOne({ _id: req.params.id }, { $set: { startupNotes } });
    }

    if (action === "accept") return acceptApplication(req, res, next);
    if (action === "reject") return rejectApplication(req, res, next);

    const updated = await Application.findById(req.params.id).populate(
      "applicant",
      "name email college skills bio reputation"
    );
    res.json({ success: true, application: updated });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  createOrganization,
  getStartupDashboard,
  upsertOrgMember,
  addDepartment,
  getHiringTemplates,
  updateProjectHiringGate,
  getTalentPool,
  fastTrackApplication,
};
