const crypto = require("crypto");

// Production deployments must provide a durable secret through the environment.
// A process-local key keeps local development usable without a checked-in secret.
const developmentSecret = crypto.randomBytes(32).toString("hex");

const getJwtSecret = () => {
  if (process.env.JWT_SECRET) return process.env.JWT_SECRET;
  if (process.env.NODE_ENV === "production") return null;
  return developmentSecret;
};

module.exports = getJwtSecret;
