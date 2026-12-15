const express = require("express");
const router = express.Router();
const { authMiddleware } = require("../middleware/auth.middleware");
const { sensitiveResetLimiter, sensitiveWriteLimiter } = require("../middleware/rateLimit.middleware");
const { validateObjectIdParams, validateBody } = require("../middleware/validate.middleware");
const {
  getMyProfile,
  updateMyProfile,
  changeMyPassword,
  getUserById,
  getMyNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} = require("../controllers/user.controller");

const updateProfileSchema = validateBody(
  {
    name: { type: "string", trim: true, minLength: 2, maxLength: 80 },
    college: { type: "string", trim: true, maxLength: 120 },
    bio: { type: "string", trim: true, maxLength: 1000 },
    skills: { type: "stringArray", maxItems: 30, itemMaxLength: 50 },
  },
  { rejectUnknown: true }
);

const changePasswordSchema = validateBody(
  {
    currentPassword: { type: "string", required: true, minLength: 1, maxLength: 200 },
    newPassword: { type: "string", required: true, minLength: 8, maxLength: 200 },
  },
  { rejectUnknown: true }
);

router.get("/me", authMiddleware, getMyProfile);
router.put("/me", authMiddleware, sensitiveWriteLimiter, updateProfileSchema, updateMyProfile);
router.put("/me/password", authMiddleware, sensitiveResetLimiter, changePasswordSchema, changeMyPassword);
router.get("/me/notifications", authMiddleware, getMyNotifications);
router.put("/me/notifications/read-all", authMiddleware, markAllNotificationsRead);
router.put(
  "/me/notifications/:id/read",
  authMiddleware,
  validateObjectIdParams("id"),
  markNotificationRead
);
router.get("/:id", validateObjectIdParams("id"), getUserById);

module.exports = router;
