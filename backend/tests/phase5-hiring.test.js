const path = require("path");
require("dotenv").config({ path: path.join(__dirname, "..", "..", ".env") });

const { describe, it, before, after } = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");

const dbConfig = require("../config/db");
const { createApp } = require("../app");
const mailer = require("../utils/mailer");

async function api(baseUrl, pathUrl, { method = "GET", body, token } = {}) {
  const res = await fetch(`${baseUrl}${pathUrl}`, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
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
    body: { name, email, password, college: "Forge Hiring Lab" },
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

describe("Phase 5 Both Sides of Hiring Suite", () => {
  let server;
  let io;
  let outboxTimer;
  let baseUrl;
  const originalEnv = process.env.NODE_ENV;

  before(async () => {
    process.env.NODE_ENV = "test";
    if (!process.env.JWT_SECRET) process.env.JWT_SECRET = "phase5-hiring-secret-0123456789";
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
  });

  it("1. Lets new users earn first Proof Receipt via starter challenges idempotently", async () => {
    const dev = await registerAndVerify(baseUrl, {
      name: "Starter Builder",
      email: `p5-starter-${Date.now()}@example.com`,
      password: "HiringPass!2026",
    });

    const listRes = await api(baseUrl, "/api/challenges", { token: dev.token });
    assert.equal(listRes.status, 200);
    assert.ok(listRes.data.challenges.length >= 3);
    const target = listRes.data.challenges[0];

    const subRes = await api(baseUrl, `/api/challenges/${target.key}/submit`, {
      method: "POST",
      token: dev.token,
      body: {
        code: target.referenceSolutionHint || target.starterCode + "\n// verified solution\nexport function guard(key, seen) { if (seen.has(key)) return false; seen.add(key); return true; }",
        clientTestReport: { passed: true, total: 3, passedCount: 3, summary: "3/3 checks passed" },
        explainAnswers: [
          {
            prompt: target.explainPrompts[0],
            answer: "Tracking processed keys in a Set or unique DB index ensures retries do not duplicate side effects.",
          },
          {
            prompt: target.explainPrompts[1],
            answer: "Concurrent retries are handled safely because duplicate key insertion fails atomically.",
          },
        ],
        aiUsed: false,
      },
    });
    assert.equal(subRes.status, 201, `Starter challenge submit failed: ${JSON.stringify(subRes.data)}`);
    assert.ok(subRes.data.proofReceipt?._id);
    assert.equal(subRes.data.proofReceipt.proofLevel, "INDEPENDENTLY_VERIFIED");

    // Re-submitting same starter challenge does NOT double-award points
    const retryRes = await api(baseUrl, `/api/challenges/${target.key}/submit`, {
      method: "POST",
      token: dev.token,
      body: {
        code: target.starterCode + "\nexport function guard(key, seen) { return !seen.has(key); }",
        clientTestReport: { passed: true, total: 3, passedCount: 3, summary: "3/3" },
        explainAnswers: [
          { prompt: target.explainPrompts[0], answer: "Repeated explanation text for verification." },
          { prompt: target.explainPrompts[1], answer: "Second repeated explanation text for verification." },
        ],
      },
    });
    assert.equal(retryRes.status, 200);
    assert.equal(retryRes.data.alreadyCompleted, true);
  });

  it("2. Provides public, shareable, revocable proof profile with receipt verification", async () => {
    const dev = await registerAndVerify(baseUrl, {
      name: "Public Profile User",
      email: `p5-pub-${Date.now()}@example.com`,
      password: "HiringPass!2026",
    });

    const listRes = await api(baseUrl, "/api/challenges", { token: dev.token });
    const c = listRes.data.challenges[0];
    const subRes = await api(baseUrl, `/api/challenges/${c.key}/submit`, {
      method: "POST",
      token: dev.token,
      body: {
        code: "export function guard(key, seen) { if (seen.has(key)) return false; seen.add(key); return true; }",
        clientTestReport: { passed: true, total: 3, passedCount: 3, summary: "3/3 checks passed" },
        explainAnswers: [
          { prompt: c.explainPrompts[0], answer: "Set lookup avoids duplicate processing per key." },
          { prompt: c.explainPrompts[1], answer: "Throws or skips cleanly when key already exists." },
        ],
      },
    });
    const receiptCode = subRes.data.proofReceipt.receiptCode;

    // Enable share link
    const shareRes = await api(baseUrl, "/api/proof/profile/share", {
      method: "POST",
      token: dev.token,
    });
    assert.equal(shareRes.status, 200);
    const slug = shareRes.data.slug;
    assert.ok(slug);

    // Anonymous guest can verify both profile and individual receipt
    const publicRes = await api(baseUrl, `/api/proof/public/${slug}`);
    assert.equal(publicRes.status, 200);
    assert.equal(publicRes.data.profile.name, "Public Profile User");
    assert.equal(publicRes.data.receipts.length, 1);

    const verifyCodeRes = await api(baseUrl, `/api/proof/verify/${receiptCode}`);
    assert.equal(verifyCodeRes.status, 200);
    assert.equal(verifyCodeRes.data.verified, true);
    assert.equal(verifyCodeRes.data.receipt.receiptCode, receiptCode);

    // Revoking immediately makes public profile return 404
    const revokeRes = await api(baseUrl, "/api/proof/profile/revoke", {
      method: "POST",
      token: dev.token,
    });
    assert.equal(revokeRes.status, 200);

    const afterRevoke = await api(baseUrl, `/api/proof/public/${slug}`);
    assert.equal(afterRevoke.status, 404);
  });

  it("3. Shows applicants exact qualification reasons and requires explicit trial terms confirmation before joining team", async () => {
    const lead = await registerAndVerify(baseUrl, {
      name: "Hiring Org Lead",
      email: `p5-lead-${Date.now()}@example.com`,
      password: "HiringPass!2026",
    });
    const candidate = await registerAndVerify(baseUrl, {
      name: "Trial Applicant",
      email: `p5-cand-${Date.now()}@example.com`,
      password: "HiringPass!2026",
    });

    // Strict project with high proof gate -> candidate gets detailed failedReasons
    const strictProj = await api(baseUrl, "/api/projects", {
      method: "POST",
      token: lead.token,
      body: {
        title: "Strict Hiring Role",
        description: "Requires high proof score and explicit paid trial.",
        category: "Backend",
        requiredSkills: ["Node.js"],
        maxTeamSize: 5,
        hiringGate: {
          minProofScore: 50,
          minApprovedTasks: 2,
          requirePortfolio: true,
          strictMode: true,
        },
        trialTerms: {
          scope: "Build webhook retry queue + tests",
          durationDays: 7,
          compensationType: "PAID",
          compensationAmount: "$600",
        },
      },
    });
    assert.equal(strictProj.status, 201);

    const failApply = await api(baseUrl, "/api/applications", {
      method: "POST",
      token: candidate.token,
      body: { projectId: strictProj.data.project._id, message: "Trying strict gate" },
    });
    assert.equal(failApply.status, 403);
    assert.ok(Array.isArray(failApply.data.failedReasons) && failApply.data.failedReasons.length >= 2);

    // Non-strict project with explicit trial offer confirmation before joining
    const trialProj = await api(baseUrl, "/api/projects", {
      method: "POST",
      token: lead.token,
      body: {
        title: "Paid Trial Engineering Sprint",
        description: "Test explicit scope/duration/compensation before team entry.",
        category: "Backend",
        requiredSkills: ["Node.js"],
        maxTeamSize: 5,
        trialTerms: {
          scope: "Ship API validation middleware",
          durationDays: 10,
          compensationType: "PAID",
          compensationAmount: "$500",
        },
      },
    });
    const pid = trialProj.data.project._id;

    const applyOk = await api(baseUrl, "/api/applications", {
      method: "POST",
      token: candidate.token,
      body: { projectId: pid, message: "Applying for trial" },
    });
    assert.equal(applyOk.status, 201);
    assert.ok(Array.isArray(applyOk.data.application.qualificationReasons));

    // Lead sends trial offer requiring explicit applicant confirmation
    const offerRes = await api(baseUrl, `/api/applications/${applyOk.data.application._id}/accept`, {
      method: "PUT",
      token: lead.token,
      body: {
        requireTrialConfirmation: true,
        trialTerms: {
          scope: "Build API pagination & 3 unit tests",
          durationDays: 7,
          compensationType: "PAID",
          compensationAmount: "$450",
        },
      },
    });
    assert.equal(offerRes.status, 200);
    assert.equal(offerRes.data.application.status, "trial_offered");
    assert.equal(offerRes.data.application.trialTerms.compensationType, "PAID");
    assert.equal(offerRes.data.application.trialTerms.durationDays, 7);

    // Candidate has NOT joined Team yet
    const teamBefore = await api(baseUrl, `/api/teams/project/${pid}`);
    assert.equal(teamBefore.data.team.members.length, 1);

    // Candidate explicitly confirms & accepts trial terms -> joins Team!
    const confirmRes = await api(baseUrl, `/api/applications/${applyOk.data.application._id}/respond-trial`, {
      method: "PUT",
      token: candidate.token,
      body: { accept: true },
    });
    assert.equal(confirmRes.status, 200);
    assert.equal(confirmRes.data.application.status, "accepted");

    const teamAfter = await api(baseUrl, `/api/teams/project/${pid}`);
    assert.equal(teamAfter.data.team.members.length, 2);
    const candMember = teamAfter.data.team.members.find(
      (m) => String(m.user?._id || m.user) === String(candidate.user._id)
    );
    assert.equal(candMember.membershipStatus, "TRIAL");
    assert.equal(candMember.trialTerms.compensationType, "PAID");
  });
});
