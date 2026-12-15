const express = require("express");
const router = express.Router();
const { authMiddleware } = require("../middleware/auth.middleware");
const { sensitiveWriteLimiter } = require("../middleware/rateLimit.middleware");
const { validateBody } = require("../middleware/validate.middleware");
const { createReport } = require("../controllers/report.controller");

const createReportSchema = validateBody({
  projectId: { type: "objectId", required: true },
  reason: { type: "string", required: true, trim: true, minLength: 5, maxLength: 1000 },
});

router.post("/", authMiddleware, sensitiveWriteLimiter, createReportSchema, createReport);

module.exports = router;
