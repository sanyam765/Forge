const http = require("http");
const express = require("express");
const cors = require("cors");
const mongoose = require("mongoose");

const logger = require("./middleware/logger.middlware.js");
const errorHandler = require("./middleware/error.middleware");
const initChatSocket = require("./socket/chat");
const { processOutboxBatch } = require("./utils/outbox");

const authRoute = require("./routes/auth.routes.js");
const userRoute = require("./routes/user.routes");
const projectRoute = require("./routes/project.routes");
const applicationRoute = require("./routes/application.routes");
const teamRoute = require("./routes/team.routes");
const messageRoute = require("./routes/message.routes");
const adminRoute = require("./routes/admin.routes");
const reportRoute = require("./routes/report.routes");
const seedRoute = require("./routes/seed.routes");
const workspaceRoute = require("./routes/workspace.routes");
const startupRoute = require("./routes/startup.routes");
const citizenRoute = require("./routes/citizen.routes");
const leaderRoute = require("./routes/leader.routes");
const proofRoute = require("./routes/proof.routes");
const githubRoute = require("./routes/github.routes");
const challengeRoute = require("./routes/challenge.routes");

function createApp() {
  const app = express();
  const server = http.createServer(app);
  const io = initChatSocket(server);
  app.set("io", io);

  app.use(
    cors({
      origin: [
        process.env.CLIENT_URL,
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:5174",
        "http://127.0.0.1:5174",
        "http://localhost:5175",
        "http://127.0.0.1:5175",
        "http://localhost:4173",
      ].filter(Boolean),
      credentials: true,
    })
  );
  app.use(
    express.json({
      limit: "1mb",
      verify: (req, _res, buf) => {
        req.rawBody = buf;
      },
    })
  );
  app.use(logger);

  app.get("/", (req, res) => {
    res.json({ message: "Forge Server is Running", status: "ok" });
  });

  app.get("/healthz", (req, res) => {
    res.json({ status: "up", uptimeSec: Math.round(process.uptime()) });
  });

  app.get("/readyz", (req, res) => {
    const dbReady = mongoose.connection.readyState === 1;
    res.status(dbReady ? 200 : 503).json({
      status: dbReady ? "ready" : "degraded",
      db: dbReady ? "connected" : "disconnected",
    });
  });

  app.use("/api/auth", authRoute);
  app.use("/api/users", userRoute);
  app.use("/api/projects", projectRoute);
  app.use("/api/applications", applicationRoute);
  app.use("/api/teams", teamRoute);
  app.use("/api/messages", messageRoute);
  app.use("/api/admin", adminRoute);
  app.use("/api/reports", reportRoute);
  if (process.env.NODE_ENV !== "production" && process.env.DISABLE_SEED !== "true") {
    app.use("/api/seed", seedRoute);
  }
  app.use("/api/workspace", workspaceRoute);
  app.use("/api/startup", startupRoute);
  app.use("/api/citizen", citizenRoute);
  app.use("/api/leader", leaderRoute);
  app.use("/api/proof", proofRoute);
  app.use("/api/github", githubRoute);
  app.use("/api/challenges", challengeRoute);

  app.use(errorHandler);

  const outboxTimer = setInterval(() => {
    if (mongoose.connection.readyState === 1) {
      processOutboxBatch().catch(() => {});
    }
  }, 5000);
  if (outboxTimer.unref) outboxTimer.unref();

  return { app, server, io, outboxTimer };
}

module.exports = { createApp };
