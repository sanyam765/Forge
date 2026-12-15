const express = require("express");
const router = express.Router();
const { authMiddleware } = require("../middleware/auth.middleware");
const idempotencyMiddleware = require("../middleware/idempotency.middleware");
const { sensitiveWriteLimiter } = require("../middleware/rateLimit.middleware");
const { validateObjectIdParams, validateBody } = require("../middleware/validate.middleware");
const {
  applyToProject,
  getMyApplications,
  getProjectApplications,
  acceptApplication,
  respondToTrialOffer,
  rejectApplication,
  withdrawApplication,
} = require("../controllers/application.controller");

const applySchema = validateBody({
  projectId: { type: "objectId", required: true },
  message: { type: "string", trim: true, maxLength: 1000 },
  preferredRole: { type: "string", trim: true, maxLength: 80 },
  role: { type: "string", trim: true, maxLength: 80 },
  portfolioLink: { type: "string", trim: true, maxLength: 300 },
  proofNote: { type: "string", trim: true, maxLength: 1000 },
  experienceSummary: { type: "string", trim: true, maxLength: 1000 },
});

router.post("/", authMiddleware, sensitiveWriteLimiter, applySchema, idempotencyMiddleware(), applyToProject);
router.get("/my", authMiddleware, getMyApplications);
router.get("/project/:projectId", authMiddleware, validateObjectIdParams("projectId"), getProjectApplications);
router.put("/:id/accept", authMiddleware, sensitiveWriteLimiter, validateObjectIdParams("id"), idempotencyMiddleware(), acceptApplication);
router.put("/:id/respond-trial", authMiddleware, sensitiveWriteLimiter, validateObjectIdParams("id"), respondToTrialOffer);
router.put("/:id/reject", authMiddleware, sensitiveWriteLimiter, validateObjectIdParams("id"), idempotencyMiddleware(), rejectApplication);
router.delete("/:id", authMiddleware, sensitiveWriteLimiter, validateObjectIdParams("id"), withdrawApplication);

module.exports = router;
