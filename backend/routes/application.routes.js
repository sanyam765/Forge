const express = require("express");
const router = express.Router();
const { authMiddleware } = require("../middleware/auth.middleware");
const { validateObjectIdParams, validateBody } = require("../middleware/validate.middleware");
const {
  applyToProject,
  getMyApplications,
  getProjectApplications,
  acceptApplication,
  rejectApplication,
  withdrawApplication,
} = require("../controllers/application.controller");

const applySchema = validateBody({
  projectId: { type: "objectId", required: true },
  message: { type: "string", trim: true, maxLength: 1000 },
  requestedRole: { type: "string", trim: true, maxLength: 80 },
  preferredRole: { type: "string", trim: true, maxLength: 80 },
  role: { type: "string", trim: true, maxLength: 80 },
  experienceLevel: { type: "string", enum: ["Beginner", "Intermediate", "Advanced"] },
  availability: { type: "string", trim: true, maxLength: 100 },
  relevantSkills: { type: "stringArray", maxItems: 25, itemMaxLength: 50 },
  portfolioUrl: { type: "string", trim: true, maxLength: 300 },
  portfolioLink: { type: "string", trim: true, maxLength: 300 },
});

router.post("/", authMiddleware, applySchema, applyToProject);
router.get("/my", authMiddleware, getMyApplications);
router.get("/project/:projectId", authMiddleware, validateObjectIdParams("projectId"), getProjectApplications);
router.put("/:id/accept", authMiddleware, validateObjectIdParams("id"), acceptApplication);
router.put("/:id/reject", authMiddleware, validateObjectIdParams("id"), rejectApplication);
router.delete("/:id", authMiddleware, validateObjectIdParams("id"), withdrawApplication);

module.exports = router;
