const jwt = require("jsonwebtoken");
const User = require("../models/user.model");
const getJwtSecret = require("../config/jwt");

const authMiddleware = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      const error = new Error("Authentication required. Please log in.");
      error.statusCode = 401;
      return next(error);
    }

    const token = authHeader.split(" ")[1];
    const secret = getJwtSecret();
    if (!secret) {
      const error = new Error("JWT secret not configured on server.");
      error.statusCode = 503;
      return next(error);
    }

    let decoded;
    try {
      decoded = jwt.verify(token, secret);
    } catch (err) {
      const error = new Error("Session expired or invalid token. Please log in again.");
      error.statusCode = 401;
      return next(error);
    }

    if (decoded.purpose) {
      const error = new Error("Incomplete authentication flow. Complete verification first.");
      error.statusCode = 401;
      return next(error);
    }

    const userId = decoded.sub || decoded.id;
    const user = await User.findById(userId).select("-password");
    if (!user) {
      const error = new Error("User associated with this token no longer exists.");
      error.statusCode = 401;
      return next(error);
    }

    if (decoded.tv !== undefined && decoded.tv !== (user.tokenVersion ?? 0)) {
      const error = new Error("Session expired after a password change. Please log in again.");
      error.statusCode = 401;
      return next(error);
    }

    req.user = user;
    next();
  } catch (err) {
    next(err);
  }
};

const adminMiddleware = (req, res, next) => {
  if (req.user && req.user.role === "admin") {
    return next();
  }
  const error = new Error("Access denied. Admin privileges required.");
  error.statusCode = 403;
  next(error);
};

module.exports = {
  authMiddleware,
  adminMiddleware,
};
