const express = require("express");
const register = require("../controllers/auth.controller");
const login = require("../controllers/login.controller");
const { authStrictLimiter, sensitiveResetLimiter } = require("../middleware/rateLimit.middleware");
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

const verifyEmailSchema = validateBody({
  token: { type: "string", required: true, trim: true, minLength: 10, maxLength: 256 },
});

const emailOnlySchema = validateBody({
  email: { type: "email", required: true },
});

const resetPasswordSchema = validateBody({
  token: { type: "string", required: true, trim: true, minLength: 10, maxLength: 256 },
  newPassword: { type: "string", required: true, minLength: 8, maxLength: 200 },
});

const mfaSetupSchema = validateBody({
  mfaChallengeToken: { type: "string", required: true, trim: true, minLength: 10, maxLength: 1024 },
});

const mfaVerifySchema = validateBody({
  mfaChallengeToken: { type: "string", required: true, trim: true, minLength: 10, maxLength: 1024 },
  code: { type: "string", required: true, trim: true, pattern: /^\d{6}$/, patternMessage: "MFA code must be 6 digits." },
});

router.post("/register", authStrictLimiter, registerSchema, register);
router.post("/login", authStrictLimiter, loginSchema, login);

router.post("/verify-email", sensitiveResetLimiter, verifyEmailSchema, register.verifyEmail);
router.post("/resend-verification", sensitiveResetLimiter, emailOnlySchema, register.resendVerification);
router.post("/forgot-password", sensitiveResetLimiter, emailOnlySchema, register.forgotPassword);
router.post("/reset-password", sensitiveResetLimiter, resetPasswordSchema, register.resetPassword);
router.post("/admin/mfa/setup", sensitiveResetLimiter, mfaSetupSchema, register.adminMfaSetup);
router.post("/admin/mfa/verify", sensitiveResetLimiter, mfaVerifySchema, register.adminMfaVerify);

if (process.env.NODE_ENV !== "production") {
  router.get("/dev-outbox", register.getDevOutbox);
}

module.exports = router;
