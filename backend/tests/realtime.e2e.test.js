const { describe, it, before, after } = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const mongoose = require("mongoose");
const { io: ioClient } = require("socket.io-client");
const Y = require("yjs");

require("dotenv").config({ path: path.join(__dirname, "..", "..", ".env") });
process.env.NODE_ENV = "test";
process.env.JWT_SECRET = process.env.JWT_SECRET || "forge_eval_test_secret_123456";

const connectDB = require("../config/db");
const { createApp } = require("../app");

let server;
let io;
let baseUrl;

async function jsonReq(method, pathname, { token, body } = {}) {
  const res = await fetch(`${baseUrl}${pathname}`, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

function connectSocket(token) {
  return new Promise((resolve, reject) => {
    const client = ioClient(baseUrl, {
      auth: { token },
      transports: ["websocket"],
      forceNew: true,
    });
    const timer = setTimeout(() => {
      client.close();
      reject(new Error("Socket connect timeout"));
    }, 5000);
    client.on("connect", () => {
      clearTimeout(timer);
      resolve(client);
    });
    client.on("connect_error", (err) => {
      clearTimeout(timer);
      reject(err);
    });
  });
}

describe("Minimal Real-Time Forge Backend E2E", () => {
  before(async () => {
    await connectDB();
    const collections = await mongoose.connection.db.collections();
    for (const c of collections) {
      await c.deleteMany({});
    }
    const created = createApp();
    server = created.server;
    io = created.io;
    await new Promise((resolve) => server.listen(0, resolve));
    const addr = server.address();
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  after(async () => {
    if (io) {
      await new Promise((resolve) => io.close(resolve));
    }
    if (server) {
      server.closeAllConnections?.();
      await new Promise((resolve) => server.close(resolve));
    }
    await mongoose.disconnect();
  });

  it("supports signup, login, project CRUD, direct apply/accept, real-time chat, Yjs editor sync, Kanban + points, and eviction", async () => {
    // 1. Register Lead & Contributor directly (no email verify blocker)
    const regLead = await jsonReq("POST", "/api/auth/register", {
      body: {
        name: "Sanyam Lead",
        email: "lead@forge.test",
        college: "Chitkara",
        skills: ["React", "Node.js"],
        password: "Password123",
      },
    });
    assert.equal(regLead.status, 201);
    assert.ok(regLead.data.token);
    const leadToken = regLead.data.token;

    const regMember = await jsonReq("POST", "/api/auth/register", {
      body: {
        name: "Tanush Builder",
        email: "builder@forge.test",
        college: "Chitkara",
        skills: ["React", "MongoDB"],
        password: "Password123",
      },
    });
    assert.equal(regMember.status, 201);
    assert.ok(regMember.data.token);
    const memberToken = regMember.data.token;
    const memberId = regMember.data.user._id;

    // 2. Login check works directly
    const loginRes = await jsonReq("POST", "/api/auth/login", {
      body: { email: "builder@forge.test", password: "Password123" },
    });
    assert.equal(loginRes.status, 200);
    assert.ok(loginRes.data.token);

    // 3. Lead creates project (no MongoDB transaction required)
    const createProj = await jsonReq("POST", "/api/projects", {
      token: leadToken,
      body: {
        title: "RealTime Forge",
        description: "Collaborative workspace with Kanban, chat, and Yjs live code sync.",
        category: "Web Development",
        requiredSkills: ["React", "Node.js"],
        requiredRoles: ["Fullstack Dev"],
        maxTeamSize: 3,
      },
    });
    assert.equal(createProj.status, 201);
    const projectId = createProj.data.project._id;

    // 4. Contributor applies & Lead accepts directly into team
    const applyRes = await jsonReq("POST", "/api/applications", {
      token: memberToken,
      body: {
        projectId,
        requestedRole: "Fullstack Dev",
        message: "Ready to build real-time features",
      },
    });
    assert.equal(applyRes.status, 201);
    const applicationId = applyRes.data.application._id;

    const acceptRes = await jsonReq("PUT", `/api/applications/${applicationId}/accept`, {
      token: leadToken,
      body: {},
    });
    assert.equal(acceptRes.status, 200);
    assert.equal(acceptRes.data.team.members.length, 2);

    // 5. Connect both clients to Socket.IO and join project room
    const leadSock = await connectSocket(leadToken);
    const memberSock = await connectSocket(memberToken);
    try {

    await new Promise((resolve) =>
      leadSock.emit("join-project", projectId, (ack) => {
        assert.equal(ack.success, true);
        resolve();
      })
    );
    await new Promise((resolve) =>
      memberSock.emit("join-project", projectId, (ack) => {
        assert.equal(ack.success, true);
        resolve();
      })
    );

    // 6. Real-time chat message broadcast + seq ordering
    const chatReceived = new Promise((resolve) => {
      memberSock.once("new-message", (msg) => resolve(msg));
    });
    await new Promise((resolve) =>
      leadSock.emit("send-message", { projectId, text: "Hello real-time workspace!" }, (ack) => {
        assert.equal(ack.success, true);
        assert.ok(ack.message.seq >= 1);
        resolve();
      })
    );
    const liveMsg = await chatReceived;
    assert.equal(liveMsg.text, "Hello real-time workspace!");

    // 7. Live Yjs collaborative editor update + persisted sync state
    const filesRes = await jsonReq("GET", `/api/workspace/${projectId}/files`, { token: leadToken });
    assert.equal(filesRes.status, 200);
    const fileId = filesRes.data.files[0]._id;

    const doc = new Y.Doc();
    doc.getText("monaco").insert(0, "console.log('synced');");
    const updateBytes = Array.from(Y.encodeStateAsUpdate(doc));

    const yjsReceived = new Promise((resolve) => {
      memberSock.once("editor:yjs-update", (payload) => resolve(payload));
    });
    leadSock.emit("editor:yjs-update", {
      projectId,
      fileId,
      update: updateBytes,
      cursorLine: 2,
    });
    const yjsPayload = await yjsReceived;
    assert.equal(yjsPayload.fileId, fileId);

    // Give server a brief tick to persist YjsDocState
    await new Promise((r) => setTimeout(r, 100));
    const yjsStateRes = await jsonReq(
      "GET",
      `/api/workspace/${projectId}/files/${fileId}/yjs-state`,
      { token: memberToken }
    );
    assert.equal(yjsStateRes.status, 200);
    assert.ok(Array.isArray(yjsStateRes.data.state) && yjsStateRes.data.state.length > 0);
    assert.ok(yjsStateRes.data.text.includes("console.log('synced');"));

    // 8. Kanban TODO -> IN_PROGRESS -> REVIEW -> DONE (with optional awardPoints)
    const createTask = await jsonReq("POST", `/api/workspace/${projectId}/tasks`, {
      token: leadToken,
      body: {
        title: "Wire Yjs Editor",
        difficulty: "medium",
        awardPoints: true,
        assignee: memberId,
      },
    });
    assert.equal(createTask.status, 201);
    const taskId = createTask.data.task._id;

    // Member cannot self-approve directly to DONE
    const memberDoneAttempt = await jsonReq(
      "PUT",
      `/api/workspace/${projectId}/tasks/${taskId}`,
      {
        token: memberToken,
        body: { column: "DONE" },
      }
    );
    assert.equal(memberDoneAttempt.status, 403);

    // Member submits to REVIEW, Lead approves to DONE
    const memberReview = await jsonReq(
      "PUT",
      `/api/workspace/${projectId}/tasks/${taskId}`,
      {
        token: memberToken,
        body: { column: "REVIEW", submissionNote: "Implemented CRDT sync" },
      }
    );
    assert.equal(memberReview.status, 200);
    assert.equal(memberReview.data.task.column, "REVIEW");

    const leadApprove = await jsonReq("PUT", `/api/workspace/${projectId}/tasks/${taskId}`, {
      token: leadToken,
      body: { column: "DONE", reviewFeedback: "Clean real-time sync!", awardPoints: true },
    });
    assert.equal(leadApprove.status, 200);
    assert.equal(leadApprove.data.task.column, "DONE");

    const memberProfile = await jsonReq("GET", "/api/users/me", { token: memberToken });
    assert.equal(memberProfile.data.user.reputation, 10);

    // 9. Remove member & verify real-time socket eviction
    const evictedPromise = new Promise((resolve) => {
      memberSock.once("project:evicted", (payload) => resolve(payload));
    });
    const removeRes = await jsonReq("DELETE", `/api/teams/${projectId}/members/${memberId}`, {
      token: leadToken,
    });
    assert.equal(removeRes.status, 200);
    const evicted = await evictedPromise;
    assert.equal(evicted.projectId, projectId);
    } finally {
      leadSock.close();
      memberSock.close();
    }
  });
});
