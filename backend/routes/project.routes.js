const express = require("express");
const router = express.Router();
const { authMiddleware } = require("../middleware/auth.middleware");
const { sensitiveWriteLimiter } = require("../middleware/rateLimit.middleware");
const { validateObjectIdParams, validateBody } = require("../middleware/validate.middleware");
const {
  createProject,
  getProjects,
  getProjectById,
  getMyProjects,
  updateProject,
  deleteProject,
} = require("../controllers/project.controller");

const projectCreateSchema = validateBody({
  title: { type: "string", required: true, trim: true, minLength: 3, maxLength: 140 },
  description: { type: "string", required: true, trim: true, minLength: 10, maxLength: 4000 },
  category: { type: "string", trim: true, maxLength: 60 },
  requiredSkills: { type: "stringArray", maxItems: 25, itemMaxLength: 50 },
  requiredRoles: { type: "stringArray", maxItems: 20, itemMaxLength: 60 },
  maxTeamSize: { type: "number", integer: true, min: 2, max: 400 },
  projectType: { type: "string", trim: true, maxLength: 40 },
  deadline: { type: "date" },
  githubRepoUrl: { type: "string", trim: true, maxLength: 300 },
  organizationId: { type: "objectId" },
  department: { type: "string", trim: true, maxLength: 80 },
  scope: { type: "string", enum: ["public", "internal", "external"] },
  hiringGateMinPoints: { type: "number", integer: true, min: 0, max: 100000 },
});

const projectUpdateSchema = validateBody({
  title: { type: "string", trim: true, minLength: 3, maxLength: 140 },
  description: { type: "string", trim: true, minLength: 10, maxLength: 4000 },
  category: { type: "string", trim: true, maxLength: 60 },
  requiredSkills: { type: "stringArray", maxItems: 25, itemMaxLength: 50 },
  requiredRoles: { type: "stringArray", maxItems: 20, itemMaxLength: 60 },
  maxTeamSize: { type: "number", integer: true, min: 2, max: 400 },
  projectType: { type: "string", trim: true, maxLength: 40 },
  deadline: { type: "date" },
  status: { type: "string", enum: ["open", "in-progress", "completed"] },
});

router.get("/", getProjects);
router.get("/user/my", authMiddleware, getMyProjects);
router.get("/:id", validateObjectIdParams("id"), getProjectById);
router.post("/", authMiddleware, sensitiveWriteLimiter, projectCreateSchema, createProject);
router.put("/:id", authMiddleware, sensitiveWriteLimiter, validateObjectIdParams("id"), projectUpdateSchema, updateProject);
router.delete("/:id", authMiddleware, sensitiveWriteLimiter, validateObjectIdParams("id"), deleteProject);

module.exports = router;
