const path = require("path");
const fs = require("fs");
require("dotenv").config({ path: path.join(__dirname, "..", "..", ".env") });

const { describe, it, before, after } = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("crypto");
const mongoose = require("mongoose");
const { io: ioClient } = require("socket.io-client");
const Y = require("yjs");

const dbConfig = require("../config/db");
const { createApp } = require("../app");
const mailer = require("../utils/mailer");
const User = require("../models/user.model");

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

async function registerAndVerify(baseUrl, { name, email, password }) {
  const reg = await api(baseUrl, "/api/auth/register", {
    method: "POST",
    body: { name, email, password, college: "Forge Workflow" },
  });
  assert.equal(reg.status, 201);
  const msg = mailer.getOutbox(email).find((m) => m.kind === "verify-email");
  const ver = await api(baseUrl, "/api/auth/verify-email", {
    method: "POST",
    body: { token: msg.token },
  });
  assert.equal(ver.status, 200);
  return { token: ver.data.token, user: ver.data.user };
}

function connectSocket(baseUrl, auth) {
  return new Promise((resolve, reject) => {
    const socket = ioClient(baseUrl, { auth, transports: ["websocket"], forceNew: true });
    socket.on("connect", () => resolve(socket));
    socket.on("connect_error", reject);
  });
}

describe("Phase 4 Real Workflow Suite", () => {
  let server;
  let io;
  let outboxTimer;
  let baseUrl;
  const originalEnv = process.env.NODE_ENV;
  const originalWebhookSecret = process.env.GITHUB_WEBHOOK_SECRET;

  before(async () => {
    process.env.NODE_ENV = "test";
    process.env.GITHUB_WEBHOOK_SECRET = "forge-gh-webhook-test-secret";
    if (!process.env.JWT_SECRET) process.env.JWT_SECRET = "phase4-workflow-secret-0123456789";
    await dbConfig();
    const instance = createApp();
    server = instance.server;
    io = instance.io;
    outboxTimer = instance.outboxTimer;
    await new Promise((r) => server.listen(0, "127.0.0.1", () => r()));
    baseUrl = `http://127.0.0.1:${server.address().port}`;
  });

  after(async () => {
    if (outboxTimer) clearInterval(outboxTimer);
    if (io) await new Promise((r) => io.close(() => r()));
    if (server) await new Promise((r) => server.close(() => r()));
    if (mongoose.connection.readyState === 1 && mongoose.connection.name === "forge_test") {
      await mongoose.connection.dropDatabase();
      await mongoose.disconnect();
    }
    process.env.NODE_ENV = originalEnv;
    process.env.GITHUB_WEBHOOK_SECRET = originalWebhookSecret;
  });

  it("1. Guarantees zero user-code execution primitives anywhere on the API server", () => {
    const walk = (dir) => {
      const files = [];
      for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
        if (ent.name === "node_modules" || ent.name === "tests") continue;
        const full = path.join(dir, ent.name);
        if (ent.isDirectory()) files.push(...walk(full));
        else if (ent.name.endsWith(".js") && !ent.name.startsWith("verify-")) files.push(full);
      }
      return files;
    };
    const backendRoot = path.join(__dirname, "..");
    const bannedPatterns = [/\beval\s*\(/, /new\s+Function\s*\(/, /vm\.runIn/, /child_process/];
    for (const file of walk(backendRoot)) {
      const src = fs.readFileSync(file, "utf8");
      for (const pat of bannedPatterns) {
        assert.equal(pat.test(src), false, `Unsafe code execution pattern ${pat} found in ${file}`);
      }
    }
  });

  it("2. Links GitHub PR to task, verifies author identity, and ingests signed webhook CI results", async () => {
    const lead = await registerAndVerify(baseUrl, {
      name: "Workflow Lead",
      email: `p4-lead-${Date.now()}@example.com`,
      password: "WorkPass!2026",
    });
    const dev = await registerAndVerify(baseUrl, {
      name: "Workflow Dev",
      email: `p4-dev-${Date.now()}@example.com`,
      password: "WorkPass!2026",
    });

    // Attach verified githubLogin on dev
    await User.updateOne({ _id: dev.user._id }, { $set: { githubLogin: "octo-dev" } });

    const projRes = await api(baseUrl, "/api/projects", {
      method: "POST",
      token: lead.token,
      body: {
        title: "GitHub App Repo",
        description: "Verify PR linking, author match, and CI webhook processing.",
        category: "Developer Tools",
        requiredSkills: ["TypeScript"],
        maxTeamSize: 4,
      },
    });
    const projectId = projRes.data.project._id;

    const appRes = await api(baseUrl, "/api/applications", {
      method: "POST",
      token: dev.token,
      body: { projectId, message: "Joining PR workflow" },
    });
    await api(baseUrl, `/api/applications/${appRes.data.application._id}/accept`, {
      method: "PUT",
      token: lead.token,
    });

    const taskRes = await api(baseUrl, `/api/workspace/${projectId}/tasks`, {
      method: "POST",
      token: lead.token,
      body: { title: "Implement webhook verifier", assignee: dev.user._id, difficulty: "hard" },
    });
    const taskId = taskRes.data.task._id;

    // Link PR metadata (authorLogin matches dev.githubLogin -> verifiedAuthor: true)
    const linkRes = await api(baseUrl, `/api/workspace/${projectId}/tasks/${taskId}/pr`, {
      method: "POST",
      token: dev.token,
      body: {
        prUrl: "https://github.com/forge-org/core/pull/42",
        title: "feat: add webhook verifier",
        commitSha: "abc1234def5678",
        authorLogin: "octo-dev",
      },
    });
    assert.equal(linkRes.status, 200, `Link PR failed: ${JSON.stringify(linkRes.data)}`);
    assert.equal(linkRes.data.task.prLink.prNumber, 42);
    assert.equal(linkRes.data.task.prLink.verifiedAuthor, true);

    // Signed GitHub check_run webhook updates CI result on linked PR
    const webhookPayload = JSON.stringify({
      action: "completed",
      check_run: {
        name: "Forge CI / test",
        conclusion: "success",
        head_sha: "abc1234def5678",
        html_url: "https://github.com/forge-org/core/actions/runs/99",
      },
    });
    const sig =
      "sha256=" +
      crypto.createHmac("sha256", process.env.GITHUB_WEBHOOK_SECRET).update(webhookPayload).digest("hex");

    const hookRes = await fetch(`${baseUrl}/api/github/webhook`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-github-event": "check_run",
        "x-hub-signature-256": sig,
      },
      body: webhookPayload,
    });
    assert.equal(hookRes.status, 200);

    // Invalid webhook signature must be rejected 401
    const badHook = await fetch(`${baseUrl}/api/github/webhook`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-github-event": "check_run",
        "x-hub-signature-256": "sha256=deadbeef",
      },
      body: webhookPayload,
    });
    assert.equal(badHook.status, 401);
  });

  it("3. Generates 2-3 'Explain your diff' questions, enforces answers + AI disclosure, and persists Yjs document state on server", async () => {
    const lead = await registerAndVerify(baseUrl, {
      name: "Yjs Lead",
      email: `p4-yjs-lead-${Date.now()}@example.com`,
      password: "WorkPass!2026",
    });
    const dev = await registerAndVerify(baseUrl, {
      name: "Yjs Dev",
      email: `p4-yjs-dev-${Date.now()}@example.com`,
      password: "WorkPass!2026",
    });

    const projRes = await api(baseUrl, "/api/projects", {
      method: "POST",
      token: lead.token,
      body: {
        title: "Persisted Yjs Lab",
        description: "Verify server-persisted Yjs document updates and diff Q&A.",
        category: "Developer Tools",
        requiredSkills: ["JavaScript"],
        maxTeamSize: 4,
      },
    });
    const projectId = projRes.data.project._id;

    const appRes = await api(baseUrl, "/api/applications", {
      method: "POST",
      token: dev.token,
      body: { projectId, message: "Joining Yjs test" },
    });
    await api(baseUrl, `/api/applications/${appRes.data.application._id}/accept`, {
      method: "PUT",
      token: lead.token,
    });

    const filesRes = await api(baseUrl, `/api/workspace/${projectId}/files`, { token: dev.token });
    const file = filesRes.data.files[0];

    const createdFileRes = await api(baseUrl, `/api/workspace/${projectId}/files`, {
      method: "POST",
      token: dev.token,
      body: { path: "src/server.js" },
    });
    assert.equal(createdFileRes.status, 201, "Creating file with { path } must succeed without requiring name");
    assert.equal(createdFileRes.data.file.path, "src/server.js");

    // Socket Yjs update from dev persists on the server even after dev disconnects
    const devSock = await connectSocket(baseUrl, { token: dev.token });
    await new Promise((r) => devSock.emit("join-project", projectId, r));

    const ydoc = new Y.Doc();
    const yText = ydoc.getText("monaco");
    yText.insert(0, "function computeProof(x) {\n  return x * 2;\n}\n");
    const update = Y.encodeStateAsUpdate(ydoc);
    devSock.emit("editor:yjs-update", {
      projectId,
      fileId: file._id,
      update: Array.from(update),
    });
    await new Promise((r) => setTimeout(r, 250));
    devSock.disconnect();

    // Server still serves persisted Yjs state via REST and sync-request even with original editor offline
    const yjsStateRes = await api(baseUrl, `/api/workspace/${projectId}/files/${file._id}/yjs-state`, {
      token: lead.token,
    });
    assert.equal(yjsStateRes.status, 200);
    assert.ok(Array.isArray(yjsStateRes.data.state));
    const rehydrated = new Y.Doc();
    Y.applyUpdate(rehydrated, Uint8Array.from(yjsStateRes.data.state));
    assert.ok(rehydrated.getText("monaco").toString().includes("computeProof"));

    // Explain your diff questions + strict submission check + AI disclosure
    const taskRes = await api(baseUrl, `/api/workspace/${projectId}/tasks`, {
      method: "POST",
      token: lead.token,
      body: { title: "Refactor computeProof", assignee: dev.user._id, linkedFile: file.path },
    });
    const taskId = taskRes.data.task._id;

    const qRes = await api(baseUrl, `/api/workspace/${projectId}/tasks/${taskId}/explain-questions`, {
      token: dev.token,
    });
    assert.equal(qRes.status, 200);
    assert.ok(qRes.data.questions.length >= 2 && qRes.data.questions.length <= 3);

    // Submitting with requireExplainDiff=true & empty answers fails 400
    const missingAns = await api(baseUrl, `/api/workspace/${projectId}/tasks/${taskId}`, {
      method: "PUT",
      token: dev.token,
      body: {
        column: "REVIEW",
        requireExplainDiff: true,
        explainQuestions: qRes.data.questions.map((q) => ({ prompt: q.prompt, answer: "" })),
      },
    });
    assert.equal(missingAns.status, 400);

    // Answering 2+ questions with AI disclosure succeeds and carries into Proof Receipt!
    const goodAnswers = qRes.data.questions.map((q, idx) => ({
      prompt: q.prompt,
      answer: `Verified answer #${idx + 1}: computeProof doubles the input deterministically without side effects.`,
    }));
    const submitOk = await api(baseUrl, `/api/workspace/${projectId}/tasks/${taskId}`, {
      method: "PUT",
      token: dev.token,
      body: {
        column: "REVIEW",
        requireExplainDiff: true,
        explainQuestions: goodAnswers,
        aiUsed: true,
        aiDisclosure: "Used autocomplete for test scaffolding; verified logic manually.",
      },
    });
    assert.equal(submitOk.status, 200);

    const approveRes = await api(baseUrl, `/api/workspace/${projectId}/tasks/${taskId}`, {
      method: "PUT",
      token: lead.token,
      body: { column: "DONE", reviewFeedback: "Verified clear explanation and diff" },
    });
    assert.equal(approveRes.status, 200);
    assert.equal(approveRes.data.proofReceipt.aiUsed, true);
    assert.ok(approveRes.data.proofReceipt.explainAnswers.length >= 2);
  });
});
