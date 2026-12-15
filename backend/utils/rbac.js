const Project = require("../models/project.model");
const Team = require("../models/team.model");

const MAX_TEAM_SIZE_LIMIT = 400;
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
 * Clean Project/Team RBAC check used across HTTP routes and Socket.IO events.
 */
function can(user, action, context = {}) {
  if (!user) return false;
  if (user.role === "admin") return true;

  const userId = String(user._id);
  const { project, team } = context;

  const isCreator = Boolean(
    project && String(project.creator?._id || project.creator) === userId
  );
  const teamMember = team?.members?.find(
    (m) => String(m.user?._id || m.user) === userId
  );
  const isTeamMember = Boolean(teamMember);
  const isTeamLead = Boolean(teamMember && LEAD_TEAM_ROLES.has(teamMember.role));
  const isProjectLead = isCreator || isTeamLead;

  switch (action) {
    case "create_project":
      return true;
    case "delete_project":
      return isCreator;
    case "manage_members":
    case "edit_project":
    case "triage_applications":
    case "review_application":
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
    default:
      return false;
  }
}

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

async function isLeadOrAdmin(user) {
  if (!user) return false;
  if (user.role === "admin") return true;

  const [createdProj, teamLead] = await Promise.all([
    Project.exists({ creator: user._id }),
    Team.exists({
      members: { $elemMatch: { user: user._id, role: { $in: ["LEAD", "Project Lead"] } } },
    }),
  ]);

  return Boolean(createdProj || teamLead);
}

async function getUserIdentityCapabilities(user) {
  if (!user) {
    return {
      isLeadOrAdmin: false,
      ledProjectsCount: 0,
      teamProjectsCount: 0,
    };
  }
  const [ledProjectsCount, teamProjectsCount] = await Promise.all([
    Project.countDocuments({ creator: user._id }),
    Team.countDocuments({ "members.user": user._id }),
  ]);

  return {
    isLeadOrAdmin: user.role === "admin" || ledProjectsCount > 0,
    ledProjectsCount,
    teamProjectsCount,
  };
}

module.exports = {
  validateTeamSize,
  can,
  computeSkillMatch,
  isLeadOrAdmin,
  getUserIdentityCapabilities,
};
