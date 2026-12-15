function createRateLimiter({ windowMs = 15 * 60 * 1000, max = 25, message } = {}) {
  const hits = new Map();

  // Periodically prune expired keys so Map memory stays bounded
  const cleanupTimer = setInterval(() => {
    const now = Date.now();
    for (const [k, rec] of hits.entries()) {
      if (rec.resetAt <= now) hits.delete(k);
    }
  }, Math.min(windowMs, 5 * 60 * 1000));
  if (cleanupTimer.unref) cleanupTimer.unref();

  return (req, res, next) => {
    const identity = req.user?._id ? `u:${req.user._id}` : `ip:${req.ip || "unknown"}`;
    const key = `${identity}:${req.baseUrl}${req.path}`;
    const now = Date.now();
    const record = hits.get(key);

    if (!record || record.resetAt <= now) {
      hits.set(key, { count: 1, resetAt: now + windowMs });
      return next();
    }

    record.count += 1;
    if (record.count > max) {
      const retrySeconds = Math.ceil((record.resetAt - now) / 1000);
      res.set("Retry-After", String(retrySeconds));
      const error = new Error(
        message || "Too many attempts. Please wait a few minutes and try again."
      );
      error.statusCode = 429;
      return next(error);
    }

    return next();
  };
}

const authStrictLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 30,
  message: "Too many authentication attempts. Please wait before trying again.",
});

const sensitiveResetLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 10,
  message: "Too many password or verification attempts. Please try again later.",
});

const sensitiveWriteLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 40,
  message: "Too many write requests. Please slow down.",
});

const workspaceWriteLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 180,
  message: "Workspace action rate limit reached. Please wait a moment.",
});

const seedLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 10,
  message: "Too many seed attempts.",
});

module.exports = {
  createRateLimiter,
  authStrictLimiter,
  sensitiveResetLimiter,
  sensitiveWriteLimiter,
  workspaceWriteLimiter,
  seedLimiter,
};
