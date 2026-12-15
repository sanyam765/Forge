const crypto = require("crypto");
const jwt = require("jsonwebtoken");
const User = require("../models/user.model");
const getJwtSecret = require("../config/jwt");
const { validatePasswordStrength, hashPassword } = require("../utils/password");
const { dispatchEmail } = require("../utils/mailer");
const { getUserIdentityCapabilities } = require("../utils/rbac");
const { generateBase32Secret, verifyTotpCode, buildOtpAuthUrl } = require("../utils/totp");

function hashToken(raw) {
  return crypto.createHash("sha256").update(String(raw)).digest("hex");
}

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
      emailVerified: Boolean(user.emailVerified),
      mfaEnabled: Boolean(user.mfaEnabled),
      college: user.college,
      skills: user.skills,
      bio: user.bio,
      organization: user.organization || caps.organizations[0]?._id || null,
      organizationName: user.organizationName || caps.organizations[0]?.name || "",
      organizations: caps.organizations,
      ledProjectsCount: caps.ledProjectsCount,
      teamProjectsCount: caps.teamProjectsCount,
      isLeadOrAdmin: caps.isLeadOrAdmin,
      ...(caps.isLeadOrAdmin ? { reputation: user.reputation || 0 } : {}),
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
  const rawVerifyToken = crypto.randomBytes(32).toString("hex");
  const verifyTokenHash = hashToken(rawVerifyToken);
  const verifyExpiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);

  try {
    // Strictly server-controlled privilege defaults; one unified account model
    const user = await User.create({
      name,
      email,
      password: hashedPassword,
      role: "student",
      accountType: "individual",
      emailVerified: false,
      emailVerifyTokenHash: verifyTokenHash,
      emailVerifyExpiresAt: verifyExpiresAt,
      reputation: 0,
      tokenVersion: 0,
      mfaEnabled: false,
      mfaSecret: null,
      college,
    });

    await dispatchEmail({
      to: user.email,
      kind: "verify-email",
      subject: "Verify your Forge email",
      token: rawVerifyToken,
      text: `Verify your Forge account with token: ${rawVerifyToken}`,
    });

    return user;
  } catch (error) {
    if (error.code === 11000) {
      throw makeError("An account with this email already exists.", 409);
    }
    throw error;
  }
};

async function verifyUserEmail(rawToken) {
  if (typeof rawToken !== "string" || !rawToken.trim()) {
    throw makeError("Verification token is required.", 400);
  }
  const tokenHash = hashToken(rawToken.trim());
  const user = await User.findOne({
    emailVerifyTokenHash: tokenHash,
    emailVerifyExpiresAt: { $gt: new Date() },
  });
  if (!user) {
    throw makeError("Invalid or expired verification token.", 400);
  }

  user.emailVerified = true;
  user.emailVerifyTokenHash = null;
  user.emailVerifyExpiresAt = null;
  await user.save();

  if (user.role === "admin") {
    const secret = getJwtSecret();
    const challengeToken = secret
      ? jwt.sign(
          { sub: user._id.toString(), purpose: "admin-mfa", tv: user.tokenVersion ?? 0 },
          secret,
          { expiresIn: "10m" }
        )
      : null;
    return {
      verified: true,
      mfaRequired: true,
      mfaSetupRequired: !user.mfaEnabled,
      mfaChallengeToken: challengeToken,
      token: null,
    };
  }

  const sessionPayload = await buildSessionPayload(user);
  return { verified: true, ...sessionPayload };
}

async function resendVerificationEmail(rawEmail) {
  if (typeof rawEmail !== "string" || !rawEmail.trim()) {
    throw makeError("Email is required.", 400);
  }
  const email = rawEmail.trim().toLowerCase();
  const user = await User.findOne({ email });
  if (!user || user.emailVerified) {
    return { sent: true };
  }

  const rawToken = crypto.randomBytes(32).toString("hex");
  user.emailVerifyTokenHash = hashToken(rawToken);
  user.emailVerifyExpiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
  await user.save();

  await dispatchEmail({
    to: user.email,
    kind: "verify-email",
    subject: "Verify your Forge email",
    token: rawToken,
    text: `Verify your Forge account with token: ${rawToken}`,
  });

  return { sent: true };
}

async function requestPasswordReset(rawEmail) {
  if (typeof rawEmail !== "string" || !rawEmail.trim()) {
    throw makeError("Email is required.", 400);
  }
  const email = rawEmail.trim().toLowerCase();
  const user = await User.findOne({ email });
  if (!user) {
    return { sent: true };
  }

  const rawToken = crypto.randomBytes(32).toString("hex");
  user.passwordResetTokenHash = hashToken(rawToken);
  user.passwordResetExpiresAt = new Date(Date.now() + 30 * 60 * 1000);
  await user.save();

  await dispatchEmail({
    to: user.email,
    kind: "password-reset",
    subject: "Reset your Forge password",
    token: rawToken,
    text: `Use this token within 30 minutes to reset your Forge password: ${rawToken}`,
  });

  return { sent: true };
}

async function resetUserPassword(rawToken, newPassword) {
  if (typeof rawToken !== "string" || !rawToken.trim() || typeof newPassword !== "string") {
    throw makeError("Reset token and new password are required.", 400);
  }
  const tokenHash = hashToken(rawToken.trim());
  const user = await User.findOne({
    passwordResetTokenHash: tokenHash,
    passwordResetExpiresAt: { $gt: new Date() },
  }).select("+password");

  if (!user) {
    throw makeError("Invalid or expired password reset token.", 400);
  }

  validatePasswordStrength(newPassword, user.email);
  user.password = await hashPassword(newPassword);
  user.passwordResetTokenHash = null;
  user.passwordResetExpiresAt = null;
  user.tokenVersion = (user.tokenVersion ?? 0) + 1;
  await user.save();

  return user;
}

function decodeMfaChallenge(mfaChallengeToken) {
  const secret = getJwtSecret();
  if (!secret || typeof mfaChallengeToken !== "string" || !mfaChallengeToken.trim()) {
    throw makeError("Valid MFA challenge token is required.", 401);
  }
  let decoded;
  try {
    decoded = jwt.verify(mfaChallengeToken, secret);
  } catch {
    throw makeError("MFA challenge expired. Please sign in again.", 401);
  }
  if (decoded.purpose !== "admin-mfa" || !decoded.sub) {
    throw makeError("Invalid MFA challenge token.", 401);
  }
  return decoded;
}

async function setupAdminMfa(mfaChallengeToken) {
  const decoded = decodeMfaChallenge(mfaChallengeToken);
  const user = await User.findById(decoded.sub).select("+mfaSecret");
  if (!user || user.role !== "admin") {
    throw makeError("Admin account not found.", 403);
  }
  if ((user.tokenVersion ?? 0) !== (decoded.tv ?? 0)) {
    throw makeError("Session invalidated. Sign in again.", 401);
  }
  if (user.mfaEnabled && user.mfaSecret) {
    throw makeError("MFA is already enabled on this admin account.", 409);
  }

  const secret = generateBase32Secret();
  user.mfaSecret = secret;
  user.mfaEnabled = false;
  await user.save();

  return {
    secret,
    otpauthUrl: buildOtpAuthUrl({ issuer: "Forge", label: user.email, secret }),
  };
}

async function verifyAdminMfa(mfaChallengeToken, code) {
  const decoded = decodeMfaChallenge(mfaChallengeToken);
  const user = await User.findById(decoded.sub).select("+mfaSecret");
  if (!user || user.role !== "admin") {
    throw makeError("Admin account not found.", 403);
  }
  if ((user.tokenVersion ?? 0) !== (decoded.tv ?? 0)) {
    throw makeError("Session invalidated. Sign in again.", 401);
  }
  if (!user.mfaSecret) {
    throw makeError("Admin MFA is not configured yet. Complete MFA setup first.", 400);
  }

  const valid = verifyTotpCode(user.mfaSecret, code, 1);
  if (!valid) {
    throw makeError("Invalid 6-digit authentication code.", 401);
  }

  if (!user.mfaEnabled) {
    user.mfaEnabled = true;
    await user.save();
  }

  return buildSessionPayload(user);
}

registerUser.verifyUserEmail = verifyUserEmail;
registerUser.resendVerificationEmail = resendVerificationEmail;
registerUser.requestPasswordReset = requestPasswordReset;
registerUser.resetUserPassword = resetUserPassword;
registerUser.setupAdminMfa = setupAdminMfa;
registerUser.verifyAdminMfa = verifyAdminMfa;
registerUser.buildSessionPayload = buildSessionPayload;

module.exports = registerUser;
