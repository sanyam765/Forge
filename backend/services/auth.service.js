const jwt = require("jsonwebtoken");
const User = require("../models/user.model");
const getJwtSecret = require("../config/jwt");
const { validatePasswordStrength, hashPassword } = require("../utils/password");
const { getUserIdentityCapabilities } = require("../utils/rbac");

function makeError(message, statusCode = 400, code = null) {
  const err = new Error(message);
  err.statusCode = statusCode;
  if (code) err.code = code;
  return err;
}

async function buildSessionPayload(user) {
  const secret = getJwtSecret();
  if (!secret) {
    throw makeError("Sign-in is not configured on this server yet.", 503);
  }
  const caps = await getUserIdentityCapabilities(user);
  const token = jwt.sign(
    { sub: user._id.toString(), role: user.role, tv: user.tokenVersion ?? 0 },
    secret,
    { expiresIn: "7d" }
  );
  return {
    token,
    user: {
      _id: user._id,
      name: user.name,
      email: user.email,
      role: user.role,
      emailVerified: true,
      college: user.college,
      skills: user.skills,
      bio: user.bio,
      reputation: user.reputation || 0,
      ledProjectsCount: caps.ledProjectsCount,
      teamProjectsCount: caps.teamProjectsCount,
      isLeadOrAdmin: caps.isLeadOrAdmin,
    },
  };
}

const registerUser = async (name, email, password, college = "") => {
  if (typeof name !== "string" || typeof email !== "string" || typeof password !== "string") {
    throw makeError("Name, email and password are required.", 400);
  }

  name = name.trim();
  email = email.trim().toLowerCase();
  college = typeof college === "string" ? college.trim() : "";

  if (name.length < 2 || name.length > 80) {
    throw makeError("Name must be between 2 and 80 characters.", 400);
  }
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw makeError("Enter a valid email address.", 400);
  }

  validatePasswordStrength(password, email);

  const existingUser = await User.findOne({ email });
  if (existingUser) {
    throw makeError("An account with this email already exists.", 409);
  }

  const hashedPassword = await hashPassword(password);

  try {
    const user = await User.create({
      name,
      email,
      password: hashedPassword,
      role: "student",
      emailVerified: true,
      reputation: 0,
      tokenVersion: 0,
      college,
    });
    return user;
  } catch (err) {
    if (err && err.code === 11000) {
      throw makeError("An account with this email already exists.", 409);
    }
    throw err;
  }
};

registerUser.buildSessionPayload = buildSessionPayload;
module.exports = registerUser;
