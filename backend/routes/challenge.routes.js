const express = require("express");
const router = express.Router();
const { authMiddleware } = require("../middleware/auth.middleware");
const { sensitiveWriteLimiter } = require("../middleware/rateLimit.middleware");
const {
  listStarterChallenges,
  submitStarterChallenge,
} = require("../controllers/challenge.controller");

router.use(authMiddleware);

router.get("/", listStarterChallenges);
router.post("/:key/submit", sensitiveWriteLimiter, submitStarterChallenge);

module.exports = router;
