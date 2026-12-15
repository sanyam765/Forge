const express = require("express");
const router = express.Router();
const { authMiddleware } = require("../middleware/auth.middleware");
const { sensitiveWriteLimiter } = require("../middleware/rateLimit.middleware");
const { validateObjectIdParams, validateBody } = require("../middleware/validate.middleware");
const {
  createOrganization,
  getStartupDashboard,
  upsertOrgMember,
  addDepartment,
  getHiringTemplates,
  updateProjectHiringGate,
  getTalentPool,
  fastTrackApplication,
} = require("../controllers/startup.controller");

const createOrgSchema = validateBody({
  name: { type: "string", required: true, trim: true, minLength: 2, maxLength: 120 },
  department: { type: "string", trim: true, maxLength: 80 },
});

const upsertMemberSchema = validateBody({
  email: { type: "email", required: true },
  role: { type: "string", trim: true, maxLength: 40 },
  department: { type: "string", trim: true, maxLength: 80 },
});

const addDeptSchema = validateBody({
  name: { type: "string", required: true, trim: true, minLength: 2, maxLength: 80 },
});

router.get("/dashboard", authMiddleware, getStartupDashboard);
router.post("/organizations", authMiddleware, sensitiveWriteLimiter, createOrgSchema, createOrganization);
router.post("/members", authMiddleware, sensitiveWriteLimiter, upsertMemberSchema, upsertOrgMember);
router.post("/departments", authMiddleware, sensitiveWriteLimiter, addDeptSchema, addDepartment);

router.get("/hiring-templates", authMiddleware, getHiringTemplates);
router.get("/talent-pool", authMiddleware, getTalentPool);
router.put(
  "/projects/:projectId/hiring-gate",
  authMiddleware,
  sensitiveWriteLimiter,
  validateObjectIdParams("projectId"),
  updateProjectHiringGate
);
router.put(
  "/applications/:id/fast-track",
  authMiddleware,
  sensitiveWriteLimiter,
  validateObjectIdParams("id"),
  fastTrackApplication
);

module.exports = router;
