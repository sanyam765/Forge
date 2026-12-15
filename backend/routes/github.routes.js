const express = require("express");
const router = express.Router();
const {
  verifyGithubWebhookSignature,
  processGithubWebhookEvent,
} = require("../services/github.service");

// POST /api/github/webhook - Signed GitHub App webhook (check_run / pull_request)
router.post("/webhook", async (req, res, next) => {
  try {
    const signature = req.headers["x-hub-signature-256"];
    const eventName = String(req.headers["x-github-event"] || "");
    const rawBuf = req.rawBody || Buffer.from(JSON.stringify(req.body || {}));

    if (!verifyGithubWebhookSignature(rawBuf, signature)) {
      return res.status(401).json({ success: false, message: "Invalid GitHub webhook signature." });
    }

    const result = await processGithubWebhookEvent(eventName, req.body);
    res.json({ success: true, event: eventName, ...result });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
