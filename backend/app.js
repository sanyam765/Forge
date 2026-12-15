const http = require("http");
const express = require("express");
const cors = require("cors");
const mongoose = require("mongoose");

const logger = require("./middleware/logger.middlware.js");
const errorHandler = require("./middleware/error.middleware");
const initChatSocket = require("./socket/chat");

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
const citizenRoute = require("./routes/citizen.routes");
const leaderRoute = require("./routes/leader.routes");

function createApp() {
  const app = express();
  const server = http.createServer(app);
  const io = initChatSocket(server);
  app.set("io", io);

  const allowedOrigins = [
    ...(process.env.CLIENT_URL || "")
      .split(",")
      .map((u) => u.trim().replace(/\/$/, ""))
      .filter(Boolean),
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "http://localhost:5174",
    "http://127.0.0.1:5174",
    "http://localhost:5175",
    "http://127.0.0.1:5175",
    "http://localhost:4173",
  ];

  app.use(
    cors({
      origin: allowedOrigins,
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
  app.use("/api/citizen", citizenRoute);
  app.use("/api/leader", leaderRoute);

  app.use(errorHandler);

  return { app, server, io };
}

module.exports = { createApp };
