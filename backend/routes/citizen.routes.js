const express = require("express");
const router = express.Router();
const { authMiddleware } = require("../middleware/auth.middleware");
const {
  getCitizenOverview,
  checkCitizenQualification,
} = require("../controllers/citizen.controller");

router.use(authMiddleware);

router.get("/overview", getCitizenOverview);
router.get("/qualification/:projectId", checkCitizenQualification);

module.exports = router;
