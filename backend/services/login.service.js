const User = require("../models/user.model");
const { verifyPassword } = require("../utils/password");
const { buildSessionPayload } = require("./auth.service");

const loginUser = async (email, password) => {
  if (typeof email !== "string" || typeof password !== "string" || !email.trim() || !password) {
    const error = new Error("Enter your email and password.");
    error.statusCode = 400;
    throw error;
  }

  const user = await User.findOne({ email: email.trim().toLowerCase() }).select("+password");
  const passwordMatches = await verifyPassword(password, user?.password);
  if (!user || !passwordMatches) {
    const error = new Error("Email or password is incorrect.");
    error.statusCode = 401;
    throw error;
  }

  return buildSessionPayload(user);
};

module.exports = loginUser;
