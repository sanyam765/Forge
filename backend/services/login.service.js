const jwt = require("jsonwebtoken");
const User = require("../models/user.model");
const getJwtSecret = require("../config/jwt");
const { verifyPassword } = require("../utils/password");
const { buildSessionPayload } = require("./auth.service");

const loginUser = async (email, password) => {
  if (typeof email !== "string" || typeof password !== "string" || !email.trim() || !password) {
    const error = new Error("Enter your email and password.");
    error.statusCode = 400;
    throw error;
  }

  const secret = getJwtSecret();
  if (!secret) {
    const error = new Error("Sign-in is not configured on this server yet.");
    error.statusCode = 503;
    throw error;
  }

  const user = await User.findOne({ email: email.trim().toLowerCase() }).select("+password +mfaSecret");
  const passwordMatches = await verifyPassword(password, user?.password);
  if (!user || !passwordMatches) {
    const error = new Error("Email or password is incorrect.");
    error.statusCode = 401;
    throw error;
  }

  if (!user.emailVerified) {
    const error = new Error("Verify your email address before signing in.");
    error.statusCode = 403;
    error.code = "EMAIL_NOT_VERIFIED";
    throw error;
  }

  // Enforce Admin MFA challenge before issuing an active session JWT
  if (user.role === "admin") {
    const mfaChallengeToken = jwt.sign(
      { sub: user._id.toString(), purpose: "admin-mfa", tv: user.tokenVersion ?? 0 },
      secret,
      { expiresIn: "10m" }
    );
    return {
      mfaRequired: true,
      mfaSetupRequired: !user.mfaEnabled || !user.mfaSecret,
      mfaChallengeToken,
      token: null,
    };
  }

  return buildSessionPayload(user);
};

module.exports = loginUser;
