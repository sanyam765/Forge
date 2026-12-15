const express = require("express");
const router = express.Router();
const { authMiddleware, adminMiddleware } = require("../middleware/auth.middleware");
const { sensitiveWriteLimiter } = require("../middleware/rateLimit.middleware");
const { validateObjectIdParams, validateBody } = require("../middleware/validate.middleware");
const {
  getAdminStats,
  getAllUsers,
  getAllProjects,
  getAllReports,
  updateReportStatus,
  deleteUserByAdmin,
  deleteProjectByAdmin,
} = require("../controllers/admin.controller");

const updateReportSchema = validateBody({
  status: { type: "string", required: true, enum: ["pending", "reviewed", "dismissed"] },
});

router.use(authMiddleware, adminMiddleware);

router.get("/stats", getAdminStats);
router.get("/users", getAllUsers);
router.get("/projects", getAllProjects);
router.get("/reports", getAllReports);
router.put("/reports/:id", sensitiveWriteLimiter, validateObjectIdParams("id"), updateReportSchema, updateReportStatus);
router.delete("/users/:id", sensitiveWriteLimiter, validateObjectIdParams("id"), deleteUserByAdmin);
router.delete("/projects/:id", sensitiveWriteLimiter, validateObjectIdParams("id"), deleteProjectByAdmin);

module.exports = router;
