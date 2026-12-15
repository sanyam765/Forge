const path = require("path");
require("dotenv").config({ path: path.join(__dirname, "..", "..", ".env") });

const { describe, it, before, after } = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("crypto");
const mongoose = require("mongoose");
const { io: ioClient } = require("socket.io-client");

const dbConfig = require("../config/db");
const { createApp } = require("../app");
const User = require("../models/user.model");
const Project = require("../models/project.model");
const Team = require("../models/team.model");
const Application = require("../models/application.model");

function generateTotp(secretBase32, counterOffset = 0) {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = 0;
  let value = 0;
  const bytes = [];
  for (const ch of String(secretBase32).toUpperCase().replace(/[^A-Z2-7]/g, "")) {
    const idx = alphabet.indexOf(ch);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  const key = Buffer.from(bytes);
  const step = Math.floor(Date.now() / 1000 / 30) + counterOffset;
  const buf = Buffer.alloc(8);
  buf.writeUInt32BE(Math.floor(step / 0x100000000), 0);
  buf.writeUInt32BE(step >>> 0, 4);
  const hmac = crypto.createHmac("sha1", key).update(buf).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const code =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);
  return String(code % 1000000).padStart(6, "0");
}

async function api(baseUrl, pathUrl, { method = "GET", body, token, headers = {} } = {}) {
  const res = await fetch(`${baseUrl}${pathUrl}`, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  let data = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }
  return { status: res.status, data };
}

function connectSocket(baseUrl, auth) {
  return new Promise((resolve, reject) => {
    const socket = ioClient(baseUrl, {
      auth,
      transports: ["websocket"],
      forceNew: true,
    });
    const timer = setTimeout(() => {
      socket.disconnect();
      reject(new Error("Socket connect timeout"));
    }, 4000);
    socket.on("connect", () => {
      clearTimeout(timer);
      resolve(socket);
    });
    socket.on("connect_error", (err) => {
      clearTimeout(timer);
      reject(err);
    });
  });
}

describe("Phase 1 Security Suite", () => {
  let server;
  let io;
  let outboxTimer;
  let baseUrl;
  const originalNodeEnv = process.env.NODE_ENV;
  const createdUserEmails = [];

  before(async () => {
    process.env.NODE_ENV = "test";
    if (!process.env.JWT_SECRET) {
      process.env.JWT_SECRET = "phase1-test-secret-0123456789abcdef";
    }
    await dbConfig();
    const instance = createApp();
    server = instance.server;
    io = instance.io;
    outboxTimer = instance.outboxTimer;

    await new Promise((resolve) => {
      server.listen(0, "127.0.0.1", () => resolve());
    });
    const addr = server.address();
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  after(async () => {
    if (outboxTimer) clearInterval(outboxTimer);
    if (io) await new Promise((r) => io.close(() => r()));
    if (server) await new Promise((r) => server.close(() => r()));

    // Clean only test users/artifacts or drop isolated forge_test DB
    if (mongoose.connection.readyState === 1) {
      if (mongoose.connection.name === "forge_test") {
        await mongoose.connection.dropDatabase();
      } else if (createdUserEmails.length > 0) {
        const testUsers = await User.find({ email: { $in: createdUserEmails } }).select("_id");
        const ids = testUsers.map((u) => u._id);
        await Promise.all([
          User.deleteMany({ _id: { $in: ids } }),
          Project.deleteMany({ creator: { $in: ids } }),
          Team.deleteMany({ leader: { $in: ids } }),
          Application.deleteMany({ applicant: { $in: ids } }),
        ]);
      }
      await mongoose.disconnect();
    }
    process.env.NODE_ENV = originalNodeEnv;
  });

  it("1. Separates dev/test/prod databases via config/db.js", () => {
    assert.equal(typeof dbConfig.resolveDatabaseConfig, "function", "resolveDatabaseConfig must be exported");
    const testCfg = dbConfig.resolveDatabaseConfig("test");
    const devCfg = dbConfig.resolveDatabaseConfig("development");
    const prodCfg = dbConfig.resolveDatabaseConfig("production");

    assert.notEqual(testCfg.dbName, devCfg.dbName, "test and dev DB names must differ");
    assert.notEqual(testCfg.dbName, prodCfg.dbName, "test and prod DB names must differ");
    assert.notEqual(devCfg.dbName, prodCfg.dbName, "dev and prod DB names must differ");
    assert.equal(mongoose.connection.name, testCfg.dbName);
  });

  it("2. Disables /api/seed in production and blocks unauthenticated seed even when DB is empty", async () => {
    // Unauthenticated seed in non-prod on empty DB must be denied (no open unauth reset/seed)
    const unauthSeed = await api(baseUrl, "/api/seed", { method: "POST" });
    assert.ok(
      unauthSeed.status === 401 || unauthSeed.status === 403,
      `Expected 401/403 for unauthenticated /api/seed, got ${unauthSeed.status}`
    );

    // Production app must NOT mount /api/seed (must return 404)
    const prevEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = "production";
    const prodApp = createApp();
    await new Promise((r) => prodApp.server.listen(0, "127.0.0.1", () => r()));
    const prodUrl = `http://127.0.0.1:${prodApp.server.address().port}`;
    try {
      const prodRes = await api(prodUrl, "/api/seed", { method: "POST" });
      assert.equal(prodRes.status, 404, "POST /api/seed must not be mounted in production (404)");
      const devMailRes = await api(prodUrl, "/api/auth/dev-outbox");
      assert.equal(devMailRes.status, 404, "GET /api/auth/dev-outbox must return 404 in production");
    } finally {
      clearInterval(prodApp.outboxTimer);
      await new Promise((r) => prodApp.io.close(() => r()));
      await new Promise((r) => prodApp.server.close(() => r()));
      process.env.NODE_ENV = prevEnv;
    }
  });

  it("3. Rejects/ignores client-controlled role, reputation, emailVerified, and tokenVersion fields", async () => {
    const email = `sec-role-${Date.now()}@example.com`;
    createdUserEmails.push(email);

    const reg = await api(baseUrl, "/api/auth/register", {
      method: "POST",
      body: {
        name: "Privilege Tester",
        email,
        password: "StrongPass!2026",
        role: "admin",
        reputation: 99999,
        emailVerified: true,
        tokenVersion: 42,
      },
    });
    assert.equal(reg.status, 201, `Register failed: ${JSON.stringify(reg.data)}`);

    const dbUser = await User.findOne({ email });
    assert.equal(dbUser.role, "student", "Client must never set role=admin on signup");
    assert.equal(dbUser.reputation, 0, "Client must never set reputation on signup");
    assert.equal(dbUser.emailVerified, false, "Client must never pre-verify email on signup");
    assert.equal(dbUser.tokenVersion, 0, "Client must never set tokenVersion on signup");

    // Verify email cleanly so we can test PUT /api/users/me privilege checks
    const mailModule = require("../utils/mailer");
    const sent = mailModule.getOutbox().find((m) => m.to === email && m.kind === "verify-email");
    assert.ok(sent?.token, "Verification token must be dispatched to mailer outbox");
    const verifyRes = await api(baseUrl, "/api/auth/verify-email", {
      method: "POST",
      body: { token: sent.token },
    });
    assert.equal(verifyRes.status, 200);

    const loginRes = await api(baseUrl, "/api/auth/login", {
      method: "POST",
      body: { email, password: "StrongPass!2026" },
    });
    assert.equal(loginRes.status, 200);
    const token = loginRes.data.token;

    const putRes = await api(baseUrl, "/api/users/me", {
      method: "PUT",
      token,
      body: {
        name: "Privilege Tester Updated",
        role: "admin",
        reputation: 7777,
      },
    });
    assert.equal(putRes.status, 400, "Privileged fields in PUT /api/users/me must be rejected by schema");
    const refreshed = await User.findOne({ email });
    assert.equal(refreshed.role, "student");
    assert.equal(refreshed.reputation, 0);
  });

  it("4. Validates request schemas cleanly (invalid ObjectId / bad field types return 400)", async () => {
    const badProject = await api(baseUrl, "/api/projects/not-a-valid-object-id");
    assert.equal(badProject.status, 400, `Expected 400 on invalid project ID, got ${badProject.status}`);
    assert.match(badProject.data.message, /Invalid id identifier/i);

    const badReg = await api(baseUrl, "/api/auth/register", {
      method: "POST",
      body: { name: 12345, email: "bad", password: "short" },
    });
    assert.equal(badReg.status, 400);
  });

  it("5. Enforces email verification before login and password reset invalidates prior JWTs", async () => {
    const email = `sec-flow-${Date.now()}@example.com`;
    createdUserEmails.push(email);

    const reg = await api(baseUrl, "/api/auth/register", {
      method: "POST",
      body: { name: "Verify Flow User", email, password: "VerifyPass!2026" },
    });
    assert.equal(reg.status, 201);
    assert.equal(reg.data.emailVerificationRequired, true);
    assert.equal(reg.data.token || null, null, "Unverified registration must not issue full session token");

    const blockedLogin = await api(baseUrl, "/api/auth/login", {
      method: "POST",
      body: { email, password: "VerifyPass!2026" },
    });
    assert.equal(blockedLogin.status, 403, "Login must block unverified accounts with 403");
    assert.equal(blockedLogin.data.code, "EMAIL_NOT_VERIFIED");

    const mailModule = require("../utils/mailer");
    const verifyMsg = mailModule.getOutbox().find((m) => m.to === email && m.kind === "verify-email");
    assert.ok(verifyMsg?.token);

    const verifyOk = await api(baseUrl, "/api/auth/verify-email", {
      method: "POST",
      body: { token: verifyMsg.token },
    });
    assert.equal(verifyOk.status, 200);
    assert.ok(verifyOk.data.token, "Email verification returns active JWT");
    const firstToken = verifyOk.data.token;

    // Trigger password reset
    const forgotRes = await api(baseUrl, "/api/auth/forgot-password", {
      method: "POST",
      body: { email },
    });
    assert.equal(forgotRes.status, 200);

    const resetMsg = mailModule.getOutbox().find((m) => m.to === email && m.kind === "password-reset");
    assert.ok(resetMsg?.token, "Reset token must be emailed");

    const resetRes = await api(baseUrl, "/api/auth/reset-password", {
      method: "POST",
      body: { token: resetMsg.token, newPassword: "NewResetPass!2026" },
    });
    assert.equal(resetRes.status, 200);

    // Old JWT must now be rejected (tokenVersion incremented)
    const oldTokenCheck = await api(baseUrl, "/api/users/me", { token: firstToken });
    assert.equal(oldTokenCheck.status, 401, "Old JWT must fail after password reset");

    // New password logs in cleanly
    const newLogin = await api(baseUrl, "/api/auth/login", {
      method: "POST",
      body: { email, password: "NewResetPass!2026" },
    });
    assert.equal(newLogin.status, 200);
    assert.ok(newLogin.data.token);
  });

  it("6. Requires Admin MFA verification before issuing admin session access", async () => {
    const email = `sec-admin-${Date.now()}@example.com`;
    createdUserEmails.push(email);
    const { hashPassword } = require("../utils/password");
    const { generateBase32Secret } = require("../utils/totp");
    const secret = generateBase32Secret();

    await User.create({
      name: "Admin MFA Tester",
      email,
      password: await hashPassword("AdminPass!2026"),
      role: "admin",
      emailVerified: true,
      mfaEnabled: true,
      mfaSecret: secret,
    });

    const step1 = await api(baseUrl, "/api/auth/login", {
      method: "POST",
      body: { email, password: "AdminPass!2026" },
    });
    assert.equal(step1.status, 200);
    assert.equal(step1.data.mfaRequired, true, "Admin login must require MFA challenge");
    assert.equal(step1.data.token || null, null, "Must not return admin token before MFA");
    assert.ok(step1.data.mfaChallengeToken);

    // Challenge token must NOT work against /api/admin/stats
    const bypassAttempt = await api(baseUrl, "/api/admin/stats", {
      token: step1.data.mfaChallengeToken,
    });
    assert.ok(bypassAttempt.status === 401 || bypassAttempt.status === 403);

    // Wrong OTP must fail
    const badOtp = await api(baseUrl, "/api/auth/admin/mfa/verify", {
      method: "POST",
      body: { mfaChallengeToken: step1.data.mfaChallengeToken, code: "000000" },
    });
    if (generateTotp(secret) !== "000000") {
      assert.equal(badOtp.status, 401);
    }

    // Valid TOTP completes admin login
    const validOtp = await api(baseUrl, "/api/auth/admin/mfa/verify", {
      method: "POST",
      body: { mfaChallengeToken: step1.data.mfaChallengeToken, code: generateTotp(secret) },
    });
    assert.equal(validOtp.status, 200);
    assert.ok(validOtp.data.token);

    const adminStats = await api(baseUrl, "/api/admin/stats", { token: validOtp.data.token });
    assert.equal(adminStats.status, 200);
  });

  it("7. Authorizes every Socket.IO event server-side, blocks cross-room targetSocketId, and evicts removed members immediately", async () => {
    const mailModule = require("../utils/mailer");
    const createVerifiedUser = async (tag, roleOpts = {}) => {
      const email = `sec-sock-${tag}-${Date.now()}@example.com`;
      createdUserEmails.push(email);
      await api(baseUrl, "/api/auth/register", {
        method: "POST",
        body: { name: `Socket ${tag}`, email, password: "SocketPass!2026", ...roleOpts },
      });
      const vMsg = mailModule.getOutbox().find((m) => m.to === email && m.kind === "verify-email");
      const vRes = await api(baseUrl, "/api/auth/verify-email", {
        method: "POST",
        body: { token: vMsg.token },
      });
      return { token: vRes.data.token, user: vRes.data.user };
    };

    const lead = await createVerifiedUser("lead");
    const member = await createVerifiedUser("member");
    const outsider = await createVerifiedUser("outsider");

    // Lead creates a project
    const projRes = await api(baseUrl, "/api/projects", {
      method: "POST",
      token: lead.token,
      body: {
        title: "Socket Auth Project",
        description: "Verify live room eviction and per-event authorization.",
        category: "Web",
        requiredSkills: ["Node"],
        maxTeamSize: 5,
      },
    });
    assert.equal(projRes.status, 201, `Create project failed: ${JSON.stringify(projRes.data)}`);
    const projectId = projRes.data.project._id;

    // Member applies & lead accepts
    const applyRes = await api(baseUrl, "/api/applications", {
      method: "POST",
      token: member.token,
      body: { projectId, message: "Joining socket auth test" },
    });
    assert.equal(applyRes.status, 201);
    const acceptRes = await api(baseUrl, `/api/applications/${applyRes.data.application._id}/accept`, {
      method: "PUT",
      token: lead.token,
    });
    assert.equal(acceptRes.status, 200);

    const leadSock = await connectSocket(baseUrl, { token: lead.token });
    const memberSock = await connectSocket(baseUrl, { token: member.token });
    const outsiderSock = await connectSocket(baseUrl, { token: outsider.token });

    try {
      const joinAckLead = await new Promise((r) => leadSock.emit("join-project", projectId, r));
      const joinAckMember = await new Promise((r) => memberSock.emit("join-project", projectId, r));
      const joinAckOutsider = await new Promise((r) => outsiderSock.emit("join-project", projectId, r));

      assert.equal(joinAckLead.success, true);
      assert.equal(joinAckMember.success, true);
      assert.equal(joinAckOutsider.success, false, "Outsider must be rejected from join-project");

      // Outsider spoofed targetSocketId test: lead must NOT relay editor:sync-state to outsiderSock
      let outsiderReceivedSync = false;
      outsiderSock.on("editor:sync-state", () => {
        outsiderReceivedSync = true;
      });
      leadSock.emit("editor:sync-state", {
        projectId,
        fileId: "file-1",
        state: "AQID",
        targetSocketId: outsiderSock.id,
      });

      // Outsider trying unjoined editor:yjs-update must NOT arrive on leadSock
      let leadSawOutsiderEdit = false;
      leadSock.on("editor:yjs-update", (evt) => {
        if (evt?.userId === outsider.user._id) leadSawOutsiderEdit = true;
      });
      outsiderSock.emit("editor:yjs-update", {
        projectId,
        fileId: "file-1",
        update: "AQID",
      });

      await new Promise((r) => setTimeout(r, 150));
      assert.equal(outsiderReceivedSync, false, "editor:sync-state must never target sockets outside project room");
      assert.equal(leadSawOutsiderEdit, false, "Outsider must not broadcast editor:yjs-update");

      // Now remove member via REST and ensure live socket eviction + subsequent event denial
      const evictedPromise = new Promise((resolve) => {
        memberSock.once("project:evicted", (payload) => resolve(payload));
      });
      const rmRes = await api(baseUrl, `/api/teams/${projectId}/members/${member.user._id}`, {
        method: "DELETE",
        token: lead.token,
      });
      assert.equal(rmRes.status, 200);

      const evictedPayload = await Promise.race([
        evictedPromise,
        new Promise((_, rej) => setTimeout(() => rej(new Error("Missing project:evicted event")), 1500)),
      ]);
      assert.equal(evictedPayload.projectId, projectId);

      // Evicted member tries emitting editor:change and send-message without disconnecting first
      let leadSawEvictedChange = false;
      leadSock.on("editor:remote-change", (evt) => {
        if (evt?.userId === member.user._id) leadSawEvictedChange = true;
      });
      memberSock.emit("editor:change", {
        projectId,
        fileId: "file-1",
        content: "hacked after eviction",
      });
      const postRemoveMsg = await new Promise((r) =>
        memberSock.emit("send-message", { projectId, text: "post eviction chat" }, r)
      );
      await new Promise((r) => setTimeout(r, 150));
      assert.equal(leadSawEvictedChange, false, "Evicted member must not emit editor:change");
      assert.equal(postRemoveMsg.success, false, "Evicted member must not emit send-message");
    } finally {
      leadSock.disconnect();
      memberSock.disconnect();
      outsiderSock.disconnect();
    }
  });

  it("8. Enforces route rate limiting on sensitive password/reset routes", async () => {
    const email = `sec-rate-${Date.now()}@example.com`;
    const statuses = [];
    for (let i = 0; i < 20; i += 1) {
      const r = await api(baseUrl, "/api/auth/forgot-password", {
        method: "POST",
        body: { email },
      });
      statuses.push(r.status);
    }
    assert.ok(statuses.includes(429), `Expected 429 rate-limit response in burst, got ${statuses.join(",")}`);
  });
});
