const {
  verifyUserEmail,
  resendVerificationEmail,
  requestPasswordReset,
  resetUserPassword,
  setupAdminMfa,
  verifyAdminMfa,
} = require("../services/auth.service");
const registerUser = require("../services/auth.service");
const { emitToAdmin, evictUserSessions } = require("../utils/realtime");
const { getOutbox } = require("../utils/mailer");

const register = async (req, res, next) => {
  try {
    const { name, email, password, college } = req.body;
    const user = await registerUser(name, email, password, college);

    emitToAdmin(req, "users", { action: "created", userId: user._id });

    res.status(201).json({
      success: true,
      emailVerificationRequired: true,
      message: "Account created. Verify your email address before signing in.",
      token: null,
      user: {
        _id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
        emailVerified: Boolean(user.emailVerified),
        college: user.college,
        skills: user.skills,
        bio: user.bio,
        organizations: [],
        ledProjectsCount: 0,
        teamProjectsCount: 0,
        isLeadOrAdmin: false,
      },
    });
  } catch (error) {
    next(error);
  }
};

const verifyEmail = async (req, res, next) => {
  try {
    const result = await verifyUserEmail(req.body?.token);
    res.json({ success: true, ...result });
  } catch (error) {
    next(error);
  }
};

const resendVerification = async (req, res, next) => {
  try {
    await resendVerificationEmail(req.body?.email);
    res.json({
      success: true,
      message: "If that email exists and is unverified, a new verification message has been sent.",
    });
  } catch (error) {
    next(error);
  }
};

const forgotPassword = async (req, res, next) => {
  try {
    await requestPasswordReset(req.body?.email);
    res.json({
      success: true,
      message: "If an account exists for that email, password reset instructions have been sent.",
    });
  } catch (error) {
    next(error);
  }
};

const resetPassword = async (req, res, next) => {
  try {
    const user = await resetUserPassword(req.body?.token, req.body?.newPassword);
    evictUserSessions(req, user._id, "Password was reset. Please sign in again.");
    res.json({
      success: true,
      message: "Password reset successful. Sign in with your new password.",
    });
  } catch (error) {
    next(error);
  }
};

const adminMfaSetup = async (req, res, next) => {
  try {
    const data = await setupAdminMfa(req.body?.mfaChallengeToken);
    res.json({ success: true, ...data });
  } catch (error) {
    next(error);
  }
};

const adminMfaVerify = async (req, res, next) => {
  try {
    const data = await verifyAdminMfa(req.body?.mfaChallengeToken, req.body?.code);
    res.json({ success: true, ...data });
  } catch (error) {
    next(error);
  }
};

const getDevOutbox = (req, res) => {
  if (process.env.NODE_ENV === "production") {
    return res.status(404).json({ success: false, message: "Not found" });
  }
  const email = typeof req.query.email === "string" ? req.query.email : null;
  const messages = getOutbox(email).slice(0, 10);
  res.json({ success: true, messages });
};

register.verifyEmail = verifyEmail;
register.resendVerification = resendVerification;
register.forgotPassword = forgotPassword;
register.resetPassword = resetPassword;
register.adminMfaSetup = adminMfaSetup;
register.adminMfaVerify = adminMfaVerify;
register.getDevOutbox = getDevOutbox;

module.exports = register;
