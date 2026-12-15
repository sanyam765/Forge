const express = require("express");
const router = express.Router();
const seedDatabase = require("../controllers/seed.controller");
const { seedLimiter } = require("../middleware/rateLimit.middleware");

router.post("/", seedLimiter, seedDatabase);

module.exports = router;
