const crypto = require("crypto");

const recentErrors = [];
const MAX_ERRORS = 100;

async function captureException(err, context = {}) {
  const entry = {
    id: crypto.randomUUID(),
    ts: new Date().toISOString(),
    message: err?.message || String(err),
    statusCode: err?.statusCode || 500,
    stack: process.env.NODE_ENV === "production" ? undefined : err?.stack,
    requestId: context.requestId || null,
    method: context.method || null,
    path: context.path || null,
    userId: context.userId ? String(context.userId) : null,
  };

  recentErrors.unshift(entry);
  if (recentErrors.length > MAX_ERRORS) recentErrors.length = MAX_ERRORS;

  if (entry.statusCode >= 500) {
    console.error(JSON.stringify({ level: "error", event: "unhandled_exception", ...entry }));
  }

  if (process.env.ERROR_TRACKER_WEBHOOK_URL && entry.statusCode >= 500) {
    try {
      await fetch(process.env.ERROR_TRACKER_WEBHOOK_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(entry),
      });
    } catch {
      // Never cascade telemetry network failures
    }
  }

  return entry;
}

function getRecentErrors() {
  return [...recentErrors];
}

module.exports = {
  captureException,
  getRecentErrors,
};
