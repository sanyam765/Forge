const path = require("path");
require("dotenv").config({ path: path.join(__dirname, "..", "..", ".env") });

const { describe, it, before, after } = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");

const dbConfig = require("../config/db");
const { createApp } = require("../app");
const mailer = require("../utils/mailer");
const User = require("../models/user.model");
const { hashPassword } = require("../utils/password");
const { generateBase32Secret } = require("../utils/totp");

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
    body: { name, email, password, college: "Forge Tech" },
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

describe("Phase 3 Proof Engine Suite", () => {
  let server;
  let io;
  let outboxTimer;
  let baseUrl;
  const originalEnv = process.env.NODE_ENV;

  before(async () => {
    process.env.NODE_ENV = "test";
    if (!process.env.JWT_SECRET) process.env.JWT_SECRET = "phase3-proof-secret-0123456789";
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

  it("1. Enforces no self-approval, mints idempotent Proof Receipt, and supports append-only reversals", async () => {
    const lead = await registerAndVerify(baseUrl, {
      name: "Lead Reviewer",
      email: `p3-lead-${Date.now()}@example.com`,
      password: "ProofPass!2026",
    });
    const dev = await registerAndVerify(baseUrl, {
      name: "Dev Contributor",
      email: `p3-dev-${Date.now()}@example.com`,
      password: "ProofPass!2026",
    });

    const projRes = await api(baseUrl, "/api/projects", {
      method: "POST",
      token: lead.token,
      body: {
        title: "Ledger Core",
        description: "Build immutable proof receipt and ledger service.",
        category: "Developer Tools",
        requiredSkills: ["Node.js"],
        maxTeamSize: 4,
      },
    });
    assert.equal(projRes.status, 201);
    const projectId = projRes.data.project._id;

    // Self-approval test: lead creates task assigned to lead & tries marking DONE -> MUST fail 403
    const selfTask = await api(baseUrl, `/api/workspace/${projectId}/tasks`, {
      method: "POST",
      token: lead.token,
      body: {
        title: "Self-approved attempt",
        acceptanceCriteria: ["Must block self-approval"],
        assignee: lead.user._id,
        difficulty: "medium",
      },
    });
    assert.equal(selfTask.status, 201);
    const selfApprove = await api(baseUrl, `/api/workspace/${projectId}/tasks/${selfTask.data.task._id}`, {
      method: "PUT",
      token: lead.token,
      body: { column: "DONE", reviewFeedback: "Self review" },
    });
    assert.equal(selfApprove.status, 403, "Self-approval must be blocked");

    // Add dev to project
    const appRes = await api(baseUrl, "/api/applications", {
      method: "POST",
      token: dev.token,
      body: { projectId, message: "Ready to build" },
    });
    assert.equal(appRes.status, 201);
    await api(baseUrl, `/api/applications/${appRes.data.application._id}/accept`, {
      method: "PUT",
      token: lead.token,
    });

    // Dev saves code in linked file & submits task with explanation
    const filesRes = await api(baseUrl, `/api/workspace/${projectId}/files`, { token: dev.token });
    const firstFile = filesRes.data.files[0];
    await api(baseUrl, `/api/workspace/${projectId}/files/${firstFile._id}`, {
      method: "PUT",
      token: dev.token,
      body: { content: "export function add(a, b) {\n  return a + b;\n}\n" },
    });

    const devTask = await api(baseUrl, `/api/workspace/${projectId}/tasks`, {
      method: "POST",
      token: lead.token,
      body: {
        title: "Implement ledger reversal math",
        acceptanceCriteria: ["Compute diff cleanly", "Append negative entry on reversal"],
        assignee: dev.user._id,
        linkedFile: firstFile.path,
        difficulty: "hard",
      },
    });
    assert.equal(devTask.status, 201);

    const submitRes = await api(baseUrl, `/api/workspace/${projectId}/tasks/${devTask.data.task._id}`, {
      method: "PUT",
      token: dev.token,
      body: {
        column: "REVIEW",
        submissionNote: "Added pure reversal calculation and verified edge cases.",
      },
    });
    assert.equal(submitRes.status, 200);

    const approveRes = await api(baseUrl, `/api/workspace/${projectId}/tasks/${devTask.data.task._id}`, {
      method: "PUT",
      token: lead.token,
      body: {
        column: "DONE",
        reviewFeedback: "Clean implementation meeting both acceptance criteria.",
        testResult: { status: "PASSED", summary: "4/4 unit tests passing" },
      },
    });
    assert.equal(approveRes.status, 200);
    assert.ok(approveRes.data.proofReceipt?._id, "Task approval must mint a ProofReceipt");

    const receiptId = approveRes.data.proofReceipt._id;
    const receiptRes = await api(baseUrl, `/api/proof/receipts/${receiptId}`);
    assert.equal(receiptRes.status, 200);
    assert.equal(receiptRes.data.receipt.proofLevel, "MACHINE_CHECKED");
    assert.equal(receiptRes.data.receipt.awardedPoints, 20);
    assert.equal(receiptRes.data.receipt.acceptanceCriteria.length, 2);
    assert.ok(receiptRes.data.receipt.contributorExplanation.includes("reversal"));

    // Idempotency: calling approve/mint again never doubles points
    const mintAgain = await api(baseUrl, `/api/workspace/${projectId}/tasks/${devTask.data.task._id}`, {
      method: "PUT",
      token: lead.token,
      body: { column: "DONE", reviewFeedback: "Repeat approve" },
    });
    assert.equal(mintAgain.status, 200);

    const userLedger = await api(baseUrl, `/api/proof/user/${dev.user._id}`, { token: dev.token });
    assert.equal(userLedger.status, 200);
    assert.equal(userLedger.data.receipts.length, 1);

    // Append-only reversal zeros netPoints while preserving audit trail
    const revRes = await api(baseUrl, `/api/proof/receipts/${receiptId}/reverse`, {
      method: "POST",
      token: lead.token,
      body: { reason: "Regression discovered in production check" },
    });
    assert.equal(revRes.status, 200);
    assert.equal(revRes.data.receipt.status, "REVERSED");
    assert.equal(revRes.data.receipt.netPoints, 0);
    assert.equal(revRes.data.reversalEvent.entryType, "REVERSAL");
    assert.equal(revRes.data.reversalEvent.points, -20);
  });

  it("2. Halves points after every 3 approvals per pair, flags reciprocal approvals, filters hiring gates by proof level, supports disputes, and preserves proof on deletion", async () => {
    const a = await registerAndVerify(baseUrl, {
      name: "Pair User A",
      email: `p3-a-${Date.now()}@example.com`,
      password: "ProofPass!2026",
    });
    const b = await registerAndVerify(baseUrl, {
      name: "Pair User B",
      email: `p3-b-${Date.now()}@example.com`,
      password: "ProofPass!2026",
    });

    // Project A led by A where B completes 4 tasks -> 4th approval must halve points (10 -> 5)!
    const projA = await api(baseUrl, "/api/projects", {
      method: "POST",
      token: a.token,
      body: {
        title: "Pair Diminishing Project",
        description: "Verify pairwise diminishing returns after 3 approvals.",
        category: "Web",
        requiredSkills: ["Node.js"],
        maxTeamSize: 4,
      },
    });
    const pidA = projA.data.project._id;
    const appB = await api(baseUrl, "/api/applications", {
      method: "POST",
      token: b.token,
      body: { projectId: pidA, message: "Joining" },
    });
    await api(baseUrl, `/api/applications/${appB.data.application._id}/accept`, {
      method: "PUT",
      token: a.token,
    });

    const awards = [];
    for (let i = 1; i <= 4; i += 1) {
      const t = await api(baseUrl, `/api/workspace/${pidA}/tasks`, {
        method: "POST",
        token: a.token,
        body: { title: `Task ${i}`, assignee: b.user._id, difficulty: "medium" },
      });
      await api(baseUrl, `/api/workspace/${pidA}/tasks/${t.data.task._id}`, {
        method: "PUT",
        token: b.token,
        body: { column: "REVIEW", submissionNote: `Completed item ${i}` },
      });
      const ap = await api(baseUrl, `/api/workspace/${pidA}/tasks/${t.data.task._id}`, {
        method: "PUT",
        token: a.token,
        body: { column: "DONE", reviewFeedback: "Verified" },
      });
      awards.push(ap.data.proofReceipt.awardedPoints);
    }
    assert.deepEqual(awards, [10, 10, 10, 5], "4th approval between same pair must halve points");

    // Reciprocal approval: B creates Project B and approves A -> must flag reciprocal!
    const projB = await api(baseUrl, "/api/projects", {
      method: "POST",
      token: b.token,
      body: {
        title: "Reciprocal Project",
        description: "Verify reciprocal approval flagging for admin review.",
        category: "Web",
        requiredSkills: ["Node.js"],
        maxTeamSize: 4,
      },
    });
    const pidB = projB.data.project._id;
    const appA = await api(baseUrl, "/api/applications", {
      method: "POST",
      token: a.token,
      body: { projectId: pidB, message: "Joining B" },
    });
    await api(baseUrl, `/api/applications/${appA.data.application._id}/accept`, {
      method: "PUT",
      token: b.token,
    });
    const tRecip = await api(baseUrl, `/api/workspace/${pidB}/tasks`, {
      method: "POST",
      token: b.token,
      body: { title: "Reciprocal check task", assignee: a.user._id, difficulty: "medium" },
    });
    await api(baseUrl, `/api/workspace/${pidB}/tasks/${tRecip.data.task._id}`, {
      method: "PUT",
      token: a.token,
      body: { column: "REVIEW", submissionNote: "Submitted" },
    });
    const apRecip = await api(baseUrl, `/api/workspace/${pidB}/tasks/${tRecip.data.task._id}`, {
      method: "PUT",
      token: b.token,
      body: { column: "DONE", reviewFeedback: "Looks good" },
    });
    assert.equal(apRecip.data.proofReceipt.reciprocalFlagged, true, "Reciprocal approval must be flagged");

    // Hiring gate counting ONLY selected levels: B has PEER_REVIEWED points (35), zero MACHINE_CHECKED
    const gatedProj = await api(baseUrl, "/api/projects", {
      method: "POST",
      token: a.token,
      body: {
        title: "Machine Verified Gate",
        description: "Counts only MACHINE_CHECKED & INDEPENDENTLY_VERIFIED proof.",
        category: "Security",
        requiredSkills: ["Node.js"],
        maxTeamSize: 4,
        hiringGate: {
          minProofScore: 10,
          minApprovedTasks: 1,
          allowedProofLevels: ["MACHINE_CHECKED", "INDEPENDENTLY_VERIFIED"],
        },
      },
    });
    const qual = await api(
      baseUrl,
      `/api/citizen/qualification/${gatedProj.data.project._id}`,
      { token: b.token }
    );
    assert.equal(qual.status, 200);
    assert.equal(
      qual.data.qualificationStatus,
      "BELOW_GATE",
      "PEER_REVIEWED points must not satisfy a MACHINE_CHECKED-only gate"
    );

    // Dispute / appeal flow
    const disputeRes = await api(baseUrl, "/api/proof/disputes", {
      method: "POST",
      token: a.token,
      body: {
        proofReceiptId: apRecip.data.proofReceipt._id,
        reason: "Verification level should be upgraded once CI run attached",
        evidence: "https://github.com/org/repo/actions/runs/1",
      },
    });
    assert.equal(disputeRes.status, 201);

    // Deleting Project A must NOT erase User B's Proof Receipts!
    const delProj = await api(baseUrl, `/api/projects/${pidA}`, {
      method: "DELETE",
      token: a.token,
    });
    assert.equal(delProj.status, 200);
    const bProofAfterDel = await api(baseUrl, `/api/proof/user/${b.user._id}`, { token: b.token });
    assert.equal(bProofAfterDel.status, 200);
    assert.equal(
      bProofAfterDel.data.receipts.length,
      4,
      "Deleting project must preserve contributor proof receipts"
    );
    assert.equal(bProofAfterDel.data.receipts[0].projectDeleted, true);
  });

  it("3. Admin / Lead can choose NOT to award points on task approval (0 pts)", async () => {
    const lead = await registerAndVerify(baseUrl, {
      name: "NoPts Lead",
      email: `nopoints-lead-${Date.now()}@example.com`,
      password: "ProofPass!2026",
    });
    const dev = await registerAndVerify(baseUrl, {
      name: "NoPts Dev",
      email: `nopoints-dev-${Date.now()}@example.com`,
      password: "ProofPass!2026",
    });

    const projRes = await api(baseUrl, "/api/projects", {
      method: "POST",
      token: lead.token,
      body: {
        title: "Admin Point Toggle Project",
        description: "Lead decides whether tasks award proof points.",
        category: "Web Development",
        requiredSkills: ["Node.js"],
        maxTeamSize: 4,
      },
    });
    assert.equal(projRes.status, 201);
    const projectId = projRes.data.project._id;

    const appRes = await api(baseUrl, "/api/applications", {
      method: "POST",
      token: dev.token,
      body: {
        projectId,
        requestedRole: "Backend",
        experienceLevel: "Intermediate",
        relevantSkills: ["Node.js"],
      },
    });
    await api(baseUrl, `/api/applications/${appRes.data.application._id}/accept`, {
      method: "PUT",
      token: lead.token,
      headers: { "Idempotency-Key": "accept-nopts-1" },
      body: { version: 1 },
    });

    const repBeforeRes = await api(baseUrl, `/api/proof/user/${dev.user._id}`, { token: dev.token });
    const scoreBefore = repBeforeRes.data.netTotal;

    const taskRes = await api(baseUrl, `/api/workspace/${projectId}/tasks`, {
      method: "POST",
      token: lead.token,
      body: {
        title: "Onboarding setup checklist",
        difficulty: "hard",
        assignee: dev.user._id,
        awardPoints: false,
      },
    });
    assert.equal(taskRes.status, 201);
    assert.equal(taskRes.data.task.awardPoints, false);

    // Contributor cannot override awardPoints to true -> 403
    const devTamperRes = await api(
      baseUrl,
      `/api/workspace/${projectId}/tasks/${taskRes.data.task._id}`,
      {
        method: "PUT",
        token: dev.token,
        body: { column: "REVIEW", awardPoints: true },
      }
    );
    assert.equal(devTamperRes.status, 403);

    const submitRes = await api(
      baseUrl,
      `/api/workspace/${projectId}/tasks/${taskRes.data.task._id}`,
      {
        method: "PUT",
        token: dev.token,
        body: { column: "REVIEW", submissionNote: "Setup completed." },
      }
    );
    assert.equal(submitRes.status, 200);

    const approveRes = await api(
      baseUrl,
      `/api/workspace/${projectId}/tasks/${taskRes.data.task._id}`,
      {
        method: "PUT",
        token: lead.token,
        body: { column: "DONE", awardPoints: false, reviewFeedback: "Verified, 0 pts." },
      }
    );
    assert.equal(approveRes.status, 200);
    assert.ok(approveRes.data.proofReceipt?._id, "Proof receipt is still minted");
    assert.equal(approveRes.data.proofReceipt.awardedPoints, 0);
    assert.equal(approveRes.data.proofReceipt.netPoints, 0);

    const repAfterRes = await api(baseUrl, `/api/proof/user/${dev.user._id}`, { token: dev.token });
    assert.equal(repAfterRes.data.netTotal, scoreBefore, "Net proof score must stay unchanged");
  });
});
