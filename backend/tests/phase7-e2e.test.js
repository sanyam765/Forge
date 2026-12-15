const path = require("path");
require("dotenv").config({ path: path.join(__dirname, "..", "..", ".env") });

const { describe, it, before, after } = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("crypto");
const mongoose = require("mongoose");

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
  return { status: res.status, headers: res.headers, data };
}

async function registerAndVerify(baseUrl, { name, email, password }) {
  const reg = await api(baseUrl, "/api/auth/register", {
    method: "POST",
    body: { name, email, password, college: "Forge E2E" },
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

describe("Phase 7 End-to-End Flow: apply -> trial -> submit -> review -> receipt", () => {
  let server;
  let io;
  let outboxTimer;
  let baseUrl;
  const originalEnv = process.env.NODE_ENV;
  const originalSecret = process.env.GITHUB_WEBHOOK_SECRET;

  before(async () => {
    process.env.NODE_ENV = "test";
    process.env.GITHUB_WEBHOOK_SECRET = "phase7-e2e-webhook-secret";
    if (!process.env.JWT_SECRET) process.env.JWT_SECRET = "phase7-e2e-secret-0123456789";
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
    process.env.GITHUB_WEBHOOK_SECRET = originalSecret;
  });

  it("Completes full apply -> trial -> submit -> review -> receipt -> verify lifecycle", async () => {
    const orgLead = await registerAndVerify(baseUrl, {
      name: "E2E Org Lead",
      email: `e2e-lead-${Date.now()}@example.com`,
      password: "E2ePass!2026",
    });
    const builder = await registerAndVerify(baseUrl, {
      name: "E2E Builder",
      email: `e2e-dev-${Date.now()}@example.com`,
      password: "E2ePass!2026",
    });
    await User.updateOne({ _id: builder.user._id }, { $set: { githubLogin: "e2e-builder" } });

    // 1. Lead creates org + project with paid trial terms
    const orgRes = await api(baseUrl, "/api/startup/organizations", {
      method: "POST",
      token: orgLead.token,
      body: { name: "E2E Systems Inc" },
    });
    assert.equal(orgRes.status, 201);
    assert.ok(orgRes.headers.get("x-request-id"), "Structured logger must emit X-Request-Id header");

    const projRes = await api(baseUrl, "/api/projects", {
      method: "POST",
      token: orgLead.token,
      body: {
        title: "E2E Core Ledger",
        description: "End-to-end hiring, trial, workflow, and proof receipt validation.",
        category: "Developer Tools",
        requiredSkills: ["Node.js", "React"],
        maxTeamSize: 6,
        organizationId: orgRes.data.organization._id,
        trialTerms: {
          scope: "Implement ledger verification endpoint & tests",
          durationDays: 7,
          compensationType: "PAID",
          compensationAmount: "$500",
        },
      },
    });
    assert.equal(projRes.status, 201);
    const projectId = projRes.data.project._id;

    // 2. Apply -> inspect readiness & trial terms
    const applyRes = await api(baseUrl, "/api/applications", {
      method: "POST",
      token: builder.token,
      body: {
        projectId,
        portfolioUrl: "https://github.com/e2e-builder",
        message: "Ready to ship the verification endpoint.",
      },
    });
    assert.equal(applyRes.status, 201);
    const appId = applyRes.data.application._id;

    // 3. Lead sends Trial Offer -> Builder explicitly confirms paid trial terms
    const offerRes = await api(baseUrl, `/api/applications/${appId}/accept`, {
      method: "PUT",
      token: orgLead.token,
      body: {
        requireTrialConfirmation: true,
        trialTerms: {
          scope: "Implement ledger verification endpoint & tests",
          durationDays: 7,
          compensationType: "PAID",
          compensationAmount: "$500",
        },
      },
    });
    assert.equal(offerRes.status, 200);
    assert.equal(offerRes.data.application.status, "trial_offered");

    const acceptTrialRes = await api(baseUrl, `/api/applications/${appId}/respond-trial`, {
      method: "PUT",
      token: builder.token,
      body: { accept: true },
    });
    assert.equal(acceptTrialRes.status, 200);
    assert.equal(acceptTrialRes.data.application.status, "accepted");

    // 4. Create task with acceptance criteria, edit workspace file, link PR + CI webhook, answer Explain Your Diff, submit
    const filesRes = await api(baseUrl, `/api/workspace/${projectId}/files`, { token: builder.token });
    const file = filesRes.data.files[0];

    await api(baseUrl, `/api/workspace/${projectId}/files/${file._id}`, {
      method: "PUT",
      token: builder.token,
      body: { content: "export function verifyReceipt(code) {\n  return typeof code === 'string' && code.startsWith('PRF-');\n}\n" },
    });

    const taskRes = await api(baseUrl, `/api/workspace/${projectId}/tasks`, {
      method: "POST",
      token: orgLead.token,
      body: {
        title: "Build verifyReceipt validator",
        acceptanceCriteria: ["Validate PRF- prefix", "Attach passing CI check"],
        assignee: builder.user._id,
        linkedFile: file.path,
        difficulty: "hard",
      },
    });
    const taskId = taskRes.data.task._id;

    await api(baseUrl, `/api/workspace/${projectId}/tasks/${taskId}/pr`, {
      method: "POST",
      token: builder.token,
      body: {
        prUrl: "https://github.com/e2e-org/ledger/pull/101",
        commitSha: "e2esha123456",
        authorLogin: "e2e-builder",
      },
    });

    const hookBody = JSON.stringify({
      action: "completed",
      check_run: {
        name: "E2E CI",
        conclusion: "success",
        head_sha: "e2esha123456",
        html_url: "https://github.com/e2e-org/ledger/actions/runs/500",
      },
    });
    const sig =
      "sha256=" +
      crypto.createHmac("sha256", process.env.GITHUB_WEBHOOK_SECRET).update(hookBody).digest("hex");
    await fetch(`${baseUrl}/api/github/webhook`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-github-event": "check_run",
        "x-hub-signature-256": sig,
      },
      body: hookBody,
    });

    const qRes = await api(baseUrl, `/api/workspace/${projectId}/tasks/${taskId}/explain-questions`, {
      token: builder.token,
    });
    const submitRes = await api(baseUrl, `/api/workspace/${projectId}/tasks/${taskId}`, {
      method: "PUT",
      token: builder.token,
      body: {
        column: "REVIEW",
        submissionNote: "Implemented PRF- prefix check and linked passing CI run.",
        requireExplainDiff: true,
        explainQuestions: qRes.data.questions.map((q) => ({
          prompt: q.prompt,
          answer: "Verifies receipt format strictly before querying immutable receipt snapshots.",
        })),
        aiUsed: false,
      },
    });
    assert.equal(submitRes.status, 200);

    // 5. Review -> Mint Proof Receipt -> Public Verification!
    const approveRes = await api(baseUrl, `/api/workspace/${projectId}/tasks/${taskId}`, {
      method: "PUT",
      token: orgLead.token,
      body: { column: "DONE", reviewFeedback: "Verified CI + explanation + diff." },
    });
    assert.equal(approveRes.status, 200);
    const receipt = approveRes.data.proofReceipt;
    assert.ok(receipt?.receiptCode);
    assert.equal(receipt.proofLevel, "MACHINE_CHECKED");
    assert.equal(receipt.awardedPoints, 20);

    const shareRes = await api(baseUrl, "/api/proof/profile/share", {
      method: "POST",
      token: builder.token,
    });
    const publicProfile = await api(baseUrl, `/api/proof/public/${shareRes.data.slug}`);
    assert.equal(publicProfile.status, 200);
    assert.equal(publicProfile.data.profile.netProofScore, 20);

    const verifyReceipt = await api(baseUrl, `/api/proof/verify/${receipt.receiptCode}`);
    assert.equal(verifyReceipt.status, 200);
    assert.equal(verifyReceipt.data.verified, true);
  });
});
