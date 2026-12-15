const bcrypt = require("bcrypt");

// Pre-computed dummy hash for constant-time login failure when user does not exist
const DUMMY_HASH = "$2b$10$CwTycUXWue0Thq9StjUM0uJ8l1J6rC0mY2y3eG7l8rQ0gW1M8Q1yK";

function validatePasswordStrength(password, email = "") {
  const invalid = (message) => {
    const error = new Error(message);
    error.statusCode = 400;
    return error;
  };

  if (typeof password !== "string" || !password) {
    throw invalid("Password is required.");
  }
  if (password.length < 8 || password.length > 72) {
    throw invalid("Password must be between 8 and 72 characters.");
  }
  if (Buffer.byteLength(password, "utf8") > 72) {
    throw invalid("Password exceeds the maximum 72-byte length.");
  }
  if (/\s/.test(password)) {
    throw invalid("Password must not contain spaces or other whitespace.");
  }
  if (!/[a-z]/.test(password) || !/[A-Z]/.test(password) || !/[0-9]/.test(password)) {
    throw invalid("Password must include an uppercase letter, a lowercase letter, and a number.");
  }

  const localPart = typeof email === "string" ? email.split("@")[0]?.trim().toLowerCase() : "";
  if (localPart && localPart.length >= 4 && password.toLowerCase().includes(localPart)) {
    throw invalid("Password must not contain your email username.");
  }
}

async function hashPassword(password) {
  return bcrypt.hash(password, 10);
}

async function verifyPassword(plain, hash) {
  if (typeof plain !== "string" || Buffer.byteLength(plain, "utf8") > 72) {
    return false;
  }
  if (!hash) {
    await bcrypt.compare(plain, DUMMY_HASH);
    return false;
  }
  return bcrypt.compare(plain, hash);
}

module.exports = {
  validatePasswordStrength,
  hashPassword,
  verifyPassword,
};
