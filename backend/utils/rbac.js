const Project = require("../models/project.model");
const Team = require("../models/team.model");
const { OrgMembership } = require("../models/organization.model");

const MAX_TEAM_SIZE_LIMIT = 400;

const ORG_ROLE_PERMISSIONS = {
  OWNER: new Set([
    "manage_org",
    "view_audit",
    "create_project",
    "manage_members",
    "edit_project",
    "delete_project",
    "manage_hiring_gate",
    "triage_applications",
    "assign_task",
    "review_task",
    "submit_task",
    "move_task",
    "edit_code",
    "read_workspace",
    "view_analytics",
    "view_workspace",
  ]),
  MANAGER: new Set([
    "create_project",
    "manage_members",
    "edit_project",
    "manage_hiring_gate",
    "triage_applications",
    "assign_task",
    "review_task",
    "submit_task",
    "move_task",
    "edit_code",
    "read_workspace",
    "view_analytics",
    "view_workspace",
  ]),
  MEMBER: new Set([
    "submit_task",
    "move_task",
    "edit_code",
    "read_workspace",
    "view_analytics",
    "view_workspace",
  ]),
  VIEWER: new Set(["read_workspace", "view_analytics", "view_workspace"]),
};

const LEAD_TEAM_ROLES = new Set(["LEAD", "Project Lead"]);

function validateTeamSize(rawSize, currentMembers = 1) {
  const parsed = Number(rawSize);
  if (!Number.isInteger(parsed)) {
    return { valid: false, message: "Team size must be a whole number." };
  }

  if (parsed < currentMembers) {
    return {
      valid: false,
      message: `Team size cannot be below the current team count (${currentMembers}).`,
    };
  }

  if (parsed < 2 || parsed > MAX_TEAM_SIZE_LIMIT) {
    return {
      valid: false,
      message: `Projects support between 2 and ${MAX_TEAM_SIZE_LIMIT} members.`,
    };
  }
  return { valid: true, value: parsed };
}

/**
 * Central RBAC policy function used across all HTTP routes and Socket.IO events.
 * Permissions derive solely from platform role ("admin"), Project/Team membership,
 * and Organization membership — never from accountType portals.
 */
function can(user, action, context = {}) {
  if (!user) return false;
  if (user.role === "admin") return true;

  const userId = String(user._id);
  const { project, team, orgMembership } = context;

  const isCreator = Boolean(
    project && String(project.creator?._id || project.creator) === userId
  );
  const teamMember = team?.members?.find(
    (m) => String(m.user?._id || m.user) === userId
  );
  const isTeamMember = Boolean(teamMember);
  const isTeamLead = Boolean(teamMember && LEAD_TEAM_ROLES.has(teamMember.role));

  // Project-level lead & creator privileges
  const isProjectLead = isCreator || isTeamLead;

  if (orgMembership && orgMembership.role) {
    const allowedByOrg = ORG_ROLE_PERMISSIONS[orgMembership.role];
    if (allowedByOrg && allowedByOrg.has(action)) {
      return true;
    }
  }

  switch (action) {
    case "create_project":
      // Without an org context, any verified user can create a standalone project;
      // inside an org context only OWNER/MANAGER (handled above) may attach projects.
      return !orgMembership;
    case "delete_project":
      return isCreator;
    case "manage_members":
    case "edit_project":
    case "manage_hiring_gate":
    case "triage_applications":
    case "assign_task":
    case "review_task":
      return isProjectLead;
    case "submit_task":
    case "move_task":
    case "edit_code":
    case "read_workspace":
    case "view_analytics":
    case "view_workspace":
      return isCreator || isTeamMember;
    case "manage_org":
    case "view_audit":
      return false;
    default:
      return false;
  }
}

/**
 * Deterministic 0-100 skill match score with transparent matched/missing breakdown.
 */
function computeSkillMatch(candidateSkills = [], requiredSkills = []) {
  const reqList = Array.isArray(requiredSkills)
    ? requiredSkills.map((s) => String(s).trim()).filter(Boolean)
    : [];

  if (reqList.length === 0) {
    return { score: 100, matched: [], missing: [] };
  }

  const candSet = new Set(
    (Array.isArray(candidateSkills) ? candidateSkills : [])
      .map((s) => String(s).trim().toLowerCase())
      .filter(Boolean)
  );

  const matched = [];
  const missing = [];
  for (const reqSkill of reqList) {
    if (candSet.has(reqSkill.toLowerCase())) {
      matched.push(reqSkill);
    } else {
      missing.push(reqSkill);
    }
  }

  const score = Math.round((matched.length / reqList.length) * 100);
  return { score, matched, missing };
}

/**
 * Determines whether a user holds Admin, Org Owner/Manager, or Project Lead capabilities
 * purely from project/team/org memberships.
 */
async function isLeadOrAdmin(user) {
  if (!user) return false;
  if (user.role === "admin") return true;

  const [orgMem, createdProj, teamLead] = await Promise.all([
    OrgMembership.exists({ user: user._id, role: { $in: ["OWNER", "MANAGER"] } }),
    Project.exists({ creator: user._id }),
    Team.exists({
      members: { $elemMatch: { user: user._id, role: { $in: ["LEAD", "Project Lead"] } } },
    }),
  ]);

  return Boolean(orgMem || createdProj || teamLead);
}

async function getUserIdentityCapabilities(user) {
  if (!user) {
    return {
      isLeadOrAdmin: false,
      organizations: [],
      ledProjectsCount: 0,
      teamProjectsCount: 0,
    };
  }
  const [orgMemberships, ledProjectsCount, teamProjectsCount] = await Promise.all([
    OrgMembership.find({ user: user._id }).populate("organization", "name departments"),
    Project.countDocuments({ creator: user._id }),
    Team.countDocuments({ "members.user": user._id }),
  ]);

  const hasOrgLead = orgMemberships.some((m) => ["OWNER", "MANAGER"].includes(m.role));
  const isLead = user.role === "admin" || hasOrgLead || ledProjectsCount > 0;

  return {
    isLeadOrAdmin: isLead,
    organizations: orgMemberships
      .filter((m) => m.organization)
      .map((m) => ({
        _id: m.organization._id,
        name: m.organization.name,
        role: m.role,
        department: m.department,
      })),
    ledProjectsCount,
    teamProjectsCount,
  };
}

module.exports = {
  ORG_ROLE_PERMISSIONS,
  validateTeamSize,
  can,
  computeSkillMatch,
  isLeadOrAdmin,
  getUserIdentityCapabilities,
};
