const express = require("express");
const router = express.Router();
const { authMiddleware } = require("../middleware/auth.middleware");
const { sensitiveWriteLimiter } = require("../middleware/rateLimit.middleware");
const { validateObjectIdParams, validateBody } = require("../middleware/validate.middleware");
const {
  getTeamByProject,
  getMyTeams,
  manageTrialMember,
  removeTeamMember,
} = require("../controllers/team.controller");

const trialActionSchema = validateBody({
  action: { type: "string", required: true, trim: true, maxLength: 40 },
  notes: { type: "string", trim: true, maxLength: 500 },
});

router.get("/my", authMiddleware, getMyTeams);
router.get("/project/:projectId", validateObjectIdParams("projectId"), getTeamByProject);
router.put(
  "/:projectId/members/:userId/trial",
  authMiddleware,
  sensitiveWriteLimiter,
  validateObjectIdParams("projectId", "userId"),
  trialActionSchema,
  manageTrialMember
);
router.delete(
  "/:projectId/members/:userId",
  authMiddleware,
  sensitiveWriteLimiter,
  validateObjectIdParams("projectId", "userId"),
  removeTeamMember
);

module.exports = router;
