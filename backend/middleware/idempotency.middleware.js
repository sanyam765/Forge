const crypto = require("crypto");
const { IdempotencyKey } = require("../models/ledger.model");

function idempotencyMiddleware() {
  return async (req, res, next) => {
    const rawKey = req.headers["idempotency-key"];
    if (!rawKey || !req.user?._id) {
      return next();
    }

    const key = String(rawKey).trim().slice(0, 128);
    if (!key) return next();

    const methodPath = `${req.method}:${req.baseUrl}${req.path}`;
    const requestHash = crypto
      .createHash("sha256")
      .update(`${methodPath}:${JSON.stringify(req.body || {})}`)
      .digest("hex");

    try {
      const existing = await IdempotencyKey.findOne({ key, user: req.user._id });
      if (existing) {
        if (existing.requestHash !== requestHash) {
          return res.status(422).json({
            success: false,
            message: "Idempotency-Key reused with a different request payload.",
          });
        }
        if (existing.state === "COMPLETED") {
          return res.status(existing.statusCode || 200).json(existing.responseBody);
        }
        return res.status(409).json({
          success: false,
          message: "A request with this Idempotency-Key is already in progress.",
        });
      }

      try {
        await IdempotencyKey.create({
          key,
          user: req.user._id,
          methodPath,
          requestHash,
          state: "IN_PROGRESS",
        });
      } catch (err) {
        if (err.code === 11000) {
          return res.status(409).json({
            success: false,
            message: "Duplicate request is already processing.",
          });
        }
        throw err;
      }

      const originalJson = res.json.bind(res);
      res.json = (body) => {
        if (res.statusCode < 500) {
          IdempotencyKey.updateOne(
            { key, user: req.user._id },
            {
              $set: {
                state: "COMPLETED",
                statusCode: res.statusCode || 200,
                responseBody: body,
              },
            }
          ).catch(() => {});
        } else {
          IdempotencyKey.deleteOne({ key, user: req.user._id }).catch(() => {});
        }
        return originalJson(body);
      };

      res.on("close", () => {
        if (!res.writableEnded) {
          IdempotencyKey.deleteOne({
            key,
            user: req.user._id,
            state: "IN_PROGRESS",
          }).catch(() => {});
        }
      });

      return next();
    } catch (err) {
      return next(err);
    }
  };
}

module.exports = idempotencyMiddleware;
