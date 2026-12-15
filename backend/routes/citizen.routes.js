const express = require("express");
const router = express.Router();
const { authMiddleware } = require("../middleware/auth.middleware");
const { getCitizenOverview } = require("../controllers/citizen.controller");

router.use(authMiddleware);
router.get("/overview", getCitizenOverview);

module.exports = router;
