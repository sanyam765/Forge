const express = require("express");
const router = express.Router();
const { authMiddleware } = require("../middleware/auth.middleware");
const { getLeaderOverview } = require("../controllers/leader.controller");

router.use(authMiddleware);

router.get("/overview", getLeaderOverview);

module.exports = router;
