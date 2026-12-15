const express = require("express");
const router = express.Router();
const { authMiddleware } = require("../middleware/auth.middleware");
const { sensitiveWriteLimiter } = require("../middleware/rateLimit.middleware");
const { validateObjectIdParams, validateBody } = require("../middleware/validate.middleware");
const {
  getProjectMessages,
  sendProjectMessage,
} = require("../controllers/message.controller");

const sendMessageSchema = validateBody({
  text: { type: "string", required: true, trim: true, minLength: 1, maxLength: 2000 },
  clientMsgId: { type: "string", trim: true, maxLength: 120 },
});

router.use(authMiddleware);

router.get("/project/:projectId", validateObjectIdParams("projectId"), getProjectMessages);
router.post(
  "/project/:projectId",
  sensitiveWriteLimiter,
  validateObjectIdParams("projectId"),
  sendMessageSchema,
  sendProjectMessage
);

module.exports = router;
