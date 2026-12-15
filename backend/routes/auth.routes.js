const express = require("express");
const register = require("../controllers/auth.controller");
const login = require("../controllers/login.controller");
const { validateBody } = require("../middleware/validate.middleware");

const router = express.Router();

const registerSchema = validateBody({
  name: { type: "string", required: true, trim: true, minLength: 2, maxLength: 80 },
  email: { type: "email", required: true },
  password: { type: "string", required: true, minLength: 8, maxLength: 200 },
  college: { type: "string", trim: true, maxLength: 120 },
});

const loginSchema = validateBody({
  email: { type: "email", required: true },
  password: { type: "string", required: true, minLength: 1, maxLength: 200 },
});

router.post("/register", registerSchema, register);
router.post("/login", loginSchema, login);

module.exports = router;
