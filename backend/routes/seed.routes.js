const express = require("express");
const router = express.Router();
const seedDatabase = require("../controllers/seed.controller");

router.post("/", seedDatabase);

module.exports = router;
