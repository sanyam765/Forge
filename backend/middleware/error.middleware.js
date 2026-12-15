const { captureException } = require("../utils/errorTracker");

const errorHandler = (err, req, res, _next) => {
  let statusCode = err.statusCode || 500;
  let message = err.message || "Internal server error";

  if (err.name === "CastError") {
    statusCode = 400;
    message = "Invalid resource ID format.";
  } else if (err.name === "ValidationError") {
    statusCode = 400;
    message = Object.values(err.errors)
      .map((e) => e.message)
      .join(" ");
  } else if (err.code === 11000) {
    statusCode = 409;
    message = "Duplicate value violates a unique constraint.";
  }

  captureException({ ...err, statusCode, message }, {
    requestId: req?.requestId,
    method: req?.method,
    path: req?.originalUrl || req?.url,
    userId: req?.user?._id,
  }).catch(() => {});

  res.status(statusCode).json({
    success: false,
    message,
    ...(req?.requestId ? { requestId: req.requestId } : {}),
    ...(typeof err.code === "string" ? { code: err.code } : {}),
    ...(Array.isArray(err.failedReasons) ? { failedReasons: err.failedReasons } : {}),
    ...(Array.isArray(err.gateChecks) ? { gateChecks: err.gateChecks } : {}),
  });
};

module.exports = errorHandler;
