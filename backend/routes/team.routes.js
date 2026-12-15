const express = require("express");
const router = express.Router();
const { authMiddleware } = require("../middleware/auth.middleware");
const { validateObjectIdParams } = require("../middleware/validate.middleware");
const {
  getTeamByProject,
  getMyTeams,
  removeTeamMember,
} = require("../controllers/team.controller");

router.get("/my", authMiddleware, getMyTeams);
router.get("/project/:projectId", validateObjectIdParams("projectId"), getTeamByProject);
router.delete(
  "/:projectId/members/:userId",
  authMiddleware,
  validateObjectIdParams("projectId", "userId"),
  removeTeamMember
);

module.exports = router;
