const path = require("path");
require("dotenv").config({ path: path.join(__dirname, "..", "..", ".env") });

const { describe, it, before, after } = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");

const dbConfig = require("../config/db");
const { createApp } = require("../app");
const rbac = require("../utils/rbac");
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

async function registerAndVerify(baseUrl, { name, email, password, college = "Forge University" }) {
  const reg = await api(baseUrl, "/api/auth/register", {
    method: "POST",
    body: { name, email, password, college },
  });
  assert.equal(reg.status, 201, `Register failed for ${email}: ${JSON.stringify(reg.data)}`);
  const msg = mailer.getOutbox(email).find((m) => m.kind === "verify-email");
  assert.ok(msg?.token, `Missing verify token for ${email}`);
  const ver = await api(baseUrl, "/api/auth/verify-email", {
    method: "POST",
    body: { token: msg.token },
  });
  assert.equal(ver.status, 200);
  return { token: ver.data.token, user: ver.data.user };
}

describe("Phase 2 One Identity & RBAC Matrix Suite", () => {
  let server;
  let io;
  let outboxTimer;
  let baseUrl;
  const originalEnv = process.env.NODE_ENV;

  before(async () => {
    process.env.NODE_ENV = "test";
    if (!process.env.JWT_SECRET) {
      process.env.JWT_SECRET = "phase2-identity-secret-0123456789abcdef";
    }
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

  it("1. Removes accountType portal routes and upgrade-startup mutation", async () => {
    const legacyPaths = [
      "/api/auth/register/citizen",
      "/api/auth/register/leader",
      "/api/auth/register/startup",
      "/api/auth/login/citizen",
      "/api/auth/login/leader",
      "/api/auth/login/startup",
      "/api/auth/login/admin",
    ];

    for (const p of legacyPaths) {
      const res = await api(baseUrl, p, {
        method: "POST",
        body: { email: "x@example.com", password: "Password123!" },
      });
      assert.ok(
        res.status === 404 || res.status === 410,
        `Legacy portal route ${p} must be removed (expected 404/410, got ${res.status})`
      );
    }

    const user = await registerAndVerify(baseUrl, {
      name: "Unified Account",
      email: `id-portal-${Date.now()}@example.com`,
      password: "UnifiedPass!2026",
    });

    const upgradeRes = await api(baseUrl, "/api/users/me/upgrade-startup", {
      method: "POST",
      token: user.token,
      body: { organizationName: "Legacy Org" },
    });
    assert.ok(
      upgradeRes.status === 404 || upgradeRes.status === 410,
      `Legacy upgrade-startup must be removed, got ${upgradeRes.status}`
    );
  });

  it("2. Allows one unified account to lead a project, contribute to another, and own an organization", async () => {
    const alice = await registerAndVerify(baseUrl, {
      name: "Alice Unified",
      email: `alice-uni-${Date.now()}@example.com`,
      password: "UnifiedPass!2026",
    });
    const bob = await registerAndVerify(baseUrl, {
      name: "Bob Lead",
      email: `bob-uni-${Date.now()}@example.com`,
      password: "UnifiedPass!2026",
    });
    const viewerUser = await registerAndVerify(baseUrl, {
      name: "Vera Viewer",
      email: `vera-uni-${Date.now()}@example.com`,
      password: "UnifiedPass!2026",
    });

    // Alice creates an organization explicitly via membership, without switching accountType
    const orgRes = await api(baseUrl, "/api/startup/organizations", {
      method: "POST",
      token: alice.token,
      body: { name: "Atelier Labs" },
    });
    assert.equal(orgRes.status, 201, `Create org failed: ${JSON.stringify(orgRes.data)}`);
    assert.equal(orgRes.data.organization.name, "Atelier Labs");

    // Alice creates Project P1 under her org and can attach a hiring gate directly
    const p1 = await api(baseUrl, "/api/projects", {
      method: "POST",
      token: alice.token,
      body: {
        title: "Atelier Verification Core",
        description: "Org project owned by Alice with hiring gate enabled.",
        category: "Developer Tools",
        requiredSkills: ["Node.js", "React"],
        maxTeamSize: 12,
        organizationId: orgRes.data.organization._id,
      },
    });
    assert.equal(p1.status, 201, `Create P1 failed: ${JSON.stringify(p1.data)}`);

    const gateRes = await api(baseUrl, `/api/startup/projects/${p1.data.project._id}/hiring-gate`, {
      method: "PUT",
      token: alice.token,
      body: {
        minProofScore: 20,
        minApprovedTasks: 1,
        requirePortfolio: true,
      },
    });
    assert.equal(gateRes.status, 200, `Hiring gate must work without accountType=startup: ${JSON.stringify(gateRes.data)}`);

    // Alice also joins Bob's project P2 as a contributor on the SAME account
    const p2 = await api(baseUrl, "/api/projects", {
      method: "POST",
      token: bob.token,
      body: {
        title: "Bob Distributed Engine",
        description: "Project where Alice acts purely as a contributor.",
        category: "Web Development",
        requiredSkills: ["Node.js"],
        maxTeamSize: 4,
      },
    });
    assert.equal(p2.status, 201);

    const applyRes = await api(baseUrl, "/api/applications", {
      method: "POST",
      token: alice.token,
      body: { projectId: p2.data.project._id, message: "Happy to contribute" },
    });
    assert.equal(applyRes.status, 201);

    const acceptRes = await api(baseUrl, `/api/applications/${applyRes.data.application._id}/accept`, {
      method: "PUT",
      token: bob.token,
    });
    assert.equal(acceptRes.status, 200);

    // Alice adds Vera as an Org VIEWER — Vera can read org workspace analytics but CANNOT create/edit code or manage members
    const addViewerRes = await api(baseUrl, "/api/startup/members", {
      method: "POST",
      token: alice.token,
      body: { email: viewerUser.user.email, role: "VIEWER", department: "Advisory" },
    });
    assert.equal(addViewerRes.status, 200);

    const viewerAnalytics = await api(
      baseUrl,
      `/api/workspace/${p1.data.project._id}/analytics`,
      { token: viewerUser.token }
    );
    assert.equal(viewerAnalytics.status, 200, "Org VIEWER should have read_workspace access");

    const viewerCreateFile = await api(baseUrl, `/api/workspace/${p1.data.project._id}/files`, {
      method: "POST",
      token: viewerUser.token,
      body: { name: "hack.js", type: "file" },
    });
    assert.equal(viewerCreateFile.status, 403, "Org VIEWER must be blocked from edit_code");
  });

  it("3. Enforces complete RBAC policy permission matrix across org and project roles", () => {
    const uid = (n) => new mongoose.Types.ObjectId(String(n).padStart(24, "0"));
    const creatorId = uid(1);
    const leadId = uid(2);
    const memberId = uid(3);
    const orgOwnerId = uid(4);
    const orgManagerId = uid(5);
    const orgMemberId = uid(6);
    const orgViewerId = uid(7);
    const outsiderId = uid(8);
    const adminId = uid(9);

    const project = { _id: uid(100), creator: creatorId, organization: uid(200) };
    const team = {
      project: project._id,
      members: [
        { user: creatorId, role: "LEAD" },
        { user: leadId, role: "LEAD" },
        { user: memberId, role: "MEMBER" },
      ],
    };

    const actors = {
      admin: { user: { _id: adminId, role: "admin" }, context: { project, team } },
      orgOwner: {
        user: { _id: orgOwnerId, role: "student" },
        context: { project, team, orgMembership: { role: "OWNER" } },
      },
      orgManager: {
        user: { _id: orgManagerId, role: "student" },
        context: { project, team, orgMembership: { role: "MANAGER" } },
      },
      orgMember: {
        user: { _id: orgMemberId, role: "student" },
        context: { project, team, orgMembership: { role: "MEMBER" } },
      },
      orgViewer: {
        user: { _id: orgViewerId, role: "student" },
        context: { project, team, orgMembership: { role: "VIEWER" } },
      },
      projectCreator: { user: { _id: creatorId, role: "student" }, context: { project, team } },
      teamLead: { user: { _id: leadId, role: "student" }, context: { project, team } },
      teamMember: { user: { _id: memberId, role: "student" }, context: { project, team } },
      outsider: { user: { _id: outsiderId, role: "student" }, context: { project, team } },
    };

    const matrix = {
      manage_org:          ["admin", "orgOwner"],
      view_audit:          ["admin", "orgOwner"],
      delete_project:      ["admin", "orgOwner", "projectCreator"],
      manage_members:      ["admin", "orgOwner", "orgManager", "projectCreator", "teamLead"],
      edit_project:        ["admin", "orgOwner", "orgManager", "projectCreator", "teamLead"],
      manage_hiring_gate:  ["admin", "orgOwner", "orgManager", "projectCreator", "teamLead"],
      triage_applications: ["admin", "orgOwner", "orgManager", "projectCreator", "teamLead"],
      assign_task:         ["admin", "orgOwner", "orgManager", "projectCreator", "teamLead"],
      review_task:         ["admin", "orgOwner", "orgManager", "projectCreator", "teamLead"],
      submit_task:         ["admin", "orgOwner", "orgManager", "orgMember", "projectCreator", "teamLead", "teamMember"],
      edit_code:           ["admin", "orgOwner", "orgManager", "orgMember", "projectCreator", "teamLead", "teamMember"],
      read_workspace:      ["admin", "orgOwner", "orgManager", "orgMember", "orgViewer", "projectCreator", "teamLead", "teamMember"],
    };

    for (const [action, allowedActors] of Object.entries(matrix)) {
      const allowSet = new Set(allowedActors);
      for (const [actorName, { user, context }] of Object.entries(actors)) {
        const expected = allowSet.has(actorName);
        const actual = rbac.can(user, action, context);
        assert.equal(
          actual,
          expected,
          `RBAC mismatch for actor=${actorName}, action=${action}: expected ${expected}, got ${actual}`
        );
      }
    }
  });
});
