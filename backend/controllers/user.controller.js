const mongoose = require("mongoose");
const jwt = require("jsonwebtoken");
const User = require("../models/user.model");
const Project = require("../models/project.model");
const Team = require("../models/team.model");
const { Organization, OrgMembership } = require("../models/organization.model");
const { ScoreEvent, AuditLog, Notification } = require("../models/ledger.model");
const getJwtSecret = require("../config/jwt");
const {
  validatePasswordStrength,
  hashPassword,
  verifyPassword,
} = require("../utils/password");
const { emitToUsers, emitToAdmin } = require("../utils/realtime");
const { isLeadOrAdmin, getUserIdentityCapabilities } = require("../utils/rbac");

// GET /api/users/me - Current user profile
const getMyProfile = async (req, res, next) => {
  try {
    const user = await User.findById(req.user._id).select("-password");
    if (!user) {
      const error = new Error("User not found");
      error.statusCode = 404;
      return next(error);
    }
    const caps = await getUserIdentityCapabilities(user);
    const userObj = user.toObject();
    if (!caps.isLeadOrAdmin) {
      delete userObj.reputation;
    }
    res.json({
      success: true,
      user: {
        ...userObj,
        organizations: caps.organizations,
        ledProjectsCount: caps.ledProjectsCount,
        teamProjectsCount: caps.teamProjectsCount,
        isLeadOrAdmin: caps.isLeadOrAdmin,
      },
      isLeadOrAdmin: caps.isLeadOrAdmin,
    });
  } catch (error) {
    next(error);
  }
};

// PUT /api/users/me - Update current user profile
const updateMyProfile = async (req, res, next) => {
  try {
    const { name, college, skills, bio } = req.body;
    const updates = {};

    if (name && typeof name === "string") updates.name = name.trim();
    if (college !== undefined && typeof college === "string") updates.college = college.trim();
    if (bio !== undefined && typeof bio === "string") updates.bio = bio.trim();
    if (skills !== undefined && Array.isArray(skills)) {
      updates.skills = skills.map((s) => String(s).trim()).filter(Boolean);
    }

    const updatedUser = await User.findByIdAndUpdate(
      req.user._id,
      { $set: updates },
      { returnDocument: "after", runValidators: true }
    ).select("-password");

    const adminAccess = await isLeadOrAdmin(updatedUser);
    const safeUser = updatedUser.toObject();
    if (!adminAccess) delete safeUser.reputation;
    safeUser.isLeadOrAdmin = adminAccess;

    emitToUsers(req, [req.user._id], "profile", {
      action: "updated",
      user: safeUser,
    });
    emitToAdmin(req, "users", { action: "updated", userId: req.user._id });

    res.json({ success: true, user: safeUser, isLeadOrAdmin: adminAccess });
  } catch (error) {
    next(error);
  }
};

// PUT /api/users/me/password - Change current user's password
const changeMyPassword = async (req, res, next) => {
  try {
    const { currentPassword, newPassword } = req.body || {};
    if (typeof currentPassword !== "string" || !currentPassword) {
      const error = new Error("Current password is required.");
      error.statusCode = 400;
      return next(error);
    }

    const user = await User.findById(req.user._id).select("+password");
    if (!user) {
      const error = new Error("User not found");
      error.statusCode = 404;
      return next(error);
    }

    const matches = await verifyPassword(currentPassword, user.password);
    if (!matches) {
      const error = new Error("Current password is incorrect.");
      error.statusCode = 401;
      return next(error);
    }

    validatePasswordStrength(newPassword, user.email);

    if (currentPassword === newPassword) {
      const error = new Error("New password must be different from your current password.");
      error.statusCode = 400;
      return next(error);
    }

    user.password = await hashPassword(newPassword);
    user.tokenVersion = (user.tokenVersion ?? 0) + 1;
    await user.save();

    const secret = getJwtSecret();
    const token = secret
      ? jwt.sign(
          { sub: user._id.toString(), role: user.role, tv: user.tokenVersion },
          secret,
          { expiresIn: "7d" }
        )
      : null;

    emitToUsers(req, [user._id], "security", {
      action: "password-changed",
      token,
    });

    res.json({
      success: true,
      message: "Password updated successfully.",
      token,
    });
  } catch (error) {
    next(error);
  }
};

// GET /api/users/:id - Public user profile (Proof-of-Work points restricted to Admins/Leads)
const getUserById = async (req, res, next) => {
  try {
    const user = await User.findById(req.params.id).select(
      "name college skills bio createdAt role accountType organizationName reputation"
    );
    if (!user) {
      const error = new Error("User not found");
      error.statusCode = 404;
      return next(error);
    }

    let canSeePoints = false;
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith("Bearer ")) {
      try {
        const secret = getJwtSecret();
        const decoded = secret ? jwt.verify(authHeader.split(" ")[1], secret) : null;
        if (decoded) {
          const viewer = await User.findById(decoded.sub || decoded.id).select("-password");
          canSeePoints = await isLeadOrAdmin(viewer);
        }
      } catch {
        canSeePoints = false;
      }
    }

    const userObj = user.toObject();
    if (!canSeePoints) {
      delete userObj.reputation;
      return res.json({ success: true, user: userObj });
    }

    const [scoreEvents, teams] = await Promise.all([
      ScoreEvent.find({ user: user._id })
        .populate("project", "title category")
        .sort({ createdAt: -1 })
        .limit(12),
      Team.find({ "members.user": user._id }).populate("project", "title category status"),
    ]);

    const categoryTotals = scoreEvents.reduce((acc, ev) => {
      acc[ev.category] = (acc[ev.category] || 0) + ev.points;
      return acc;
    }, {});

    res.json({
      success: true,
      user: userObj,
      proofOfWork: {
        reputation: user.reputation || 0,
        projectsCount: teams.length,
        projects: teams.map((t) => t.project).filter(Boolean),
        categoryTotals,
        recentContributions: scoreEvents,
      },
    });
  } catch (error) {
    next(error);
  }
};

// GET /api/users/me/notifications
const getMyNotifications = async (req, res, next) => {
  try {
    const [notifications, unreadCount] = await Promise.all([
      Notification.find({ user: req.user._id }).sort({ createdAt: -1 }).limit(30),
      Notification.countDocuments({ user: req.user._id, read: false }),
    ]);
    res.json({ success: true, unreadCount, notifications });
  } catch (error) {
    next(error);
  }
};

// PUT /api/users/me/notifications/read-all
const markAllNotificationsRead = async (req, res, next) => {
  try {
    await Notification.updateMany({ user: req.user._id, read: false }, { $set: { read: true } });
    res.json({ success: true });
  } catch (error) {
    next(error);
  }
};

// PUT /api/users/me/notifications/:id/read
const markNotificationRead = async (req, res, next) => {
  try {
    await Notification.updateOne(
      { _id: req.params.id, user: req.user._id },
      { $set: { read: true } }
    );
    res.json({ success: true });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  getMyProfile,
  updateMyProfile,
  changeMyPassword,
  getUserById,
  getMyNotifications,
  markAllNotificationsRead,
  markNotificationRead,
};
