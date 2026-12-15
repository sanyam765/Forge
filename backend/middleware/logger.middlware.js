const crypto = require("crypto");

const logger = (req, res, next) => {
  const startNs = process.hrtime.bigint();
  const requestId =
    typeof req.headers["x-request-id"] === "string" && req.headers["x-request-id"].trim()
      ? req.headers["x-request-id"].trim().slice(0, 64)
      : crypto.randomUUID();

  req.requestId = requestId;
  res.setHeader("X-Request-Id", requestId);

  res.on("finish", () => {
    const durationMs = Number(process.hrtime.bigint() - startNs) / 1e6;
    const logRecord = {
      level: res.statusCode >= 500 ? "error" : res.statusCode >= 400 ? "warn" : "info",
      ts: new Date().toISOString(),
      requestId,
      method: req.method,
      path: req.originalUrl || req.url,
      statusCode: res.statusCode,
      durationMs: Math.round(durationMs * 100) / 100,
      userId: req.user?._id ? String(req.user._id) : null,
    };

    if (process.env.LOG_REQUESTS === "true" || process.env.LOG_FORMAT === "json") {
      console.log(JSON.stringify(logRecord));
    }
  });

  next();
};

module.exports = logger;
