const { spawn } = require("child_process");
const crypto = require("crypto");
const path = require("path");
const { io } = require(path.join(__dirname, "..", "frontend", "node_modules", "socket.io-client"));

async function req(urlPath, opts = {}) {
  const res = await fetch("http://localhost:5001" + urlPath, {
    ...opts,
    headers: { "Content-Type": "application/json", ...(opts.headers || {}) },
  });
  const body = await res.json().catch(() => ({}));
  return { status: res.status, body };
}

(async () => {
  const srv = spawn("node", [path.join(__dirname, "server.js")], { stdio: "pipe" });
  let serverLog = "";
  srv.stdout.on("data", (d) => (serverLog += d.toString()));
  srv.stderr.on("data", (d) => (serverLog += d.toString()));

  try {
    let ready = false;
    for (let i = 0; i < 40; i++) {
      try {
        const rz = await req("/readyz");
        if (rz.status === 200) {
          ready = true;
          break;
        }
      } catch {
        // waiting for server boot
      }
      await new Promise((r) => setTimeout(r, 300));
    }
    if (!ready) throw new Error("Server did not become ready:\n" + serverLog);
    console.log("1. /healthz and /readyz OK");

    const ts = Date.now();
    // Test Individual 10-cap
    const ind = await req("/api/auth/register", {
      method: "POST",
      body: JSON.stringify({
        name: "Ind Lead",
        email: `ind_${ts}@forge.test`,
        college: "Forge Lab",
        password: "Password1",
        accountType: "individual",
      }),
    });
    if (ind.status !== 201) throw new Error("Ind register failed: " + JSON.stringify(ind));
    const indToken = ind.body.token;

    const badInd = await req("/api/projects", {
      method: "POST",
      headers: { Authorization: "Bearer " + indToken },
      body: JSON.stringify({
        title: "Over Cap Ind",
        description: "Should fail because Individual cap is 10",
        maxTeamSize: 11,
        requiredSkills: ["React"],
      }),
    });
    const okInd = await req("/api/projects", {
      method: "POST",
      headers: { Authorization: "Bearer " + indToken },
      body: JSON.stringify({
        title: "Ind Cap 10",
        description: "Passes Individual 10-member cap check",
        maxTeamSize: 10,
        requiredSkills: ["React", "Node.js"],
      }),
    });
    if (badInd.status !== 400 || okInd.status !== 201) {
      throw new Error(`Individual cap check failed: bad=${badInd.status} ok=${okInd.status}`);
    }
    console.log("2. Individual 10-member cap verified (10 -> 201, 11 -> 400)");

    // Test Startup Tiers: 10, 25, 40, 50, 100, 150, 200, 250, 300, 400
    const st = await req("/api/auth/register", {
      method: "POST",
      body: JSON.stringify({
        name: "Startup Founder",
        email: `st_${ts}@forge.test`,
        college: "Forge Lab",
        password: "Password1",
        accountType: "startup",
        organizationName: `Apex_${ts}`,
      }),
    });
    if (st.status !== 201) throw new Error("Startup register failed: " + JSON.stringify(st));
    const stToken = st.body.token;

    const badTier = await req("/api/projects", {
      method: "POST",
      headers: { Authorization: "Bearer " + stToken },
      body: JSON.stringify({
        title: "Bad Startup Tier",
        description: "Should fail because 12 is not an allowed tier",
        maxTeamSize: 12,
      }),
    });
    const tier150 = await req("/api/projects", {
      method: "POST",
      headers: { Authorization: "Bearer " + stToken },
      body: JSON.stringify({
        title: "Startup 150",
        description: "Startup tier 150 (150 or below)",
        maxTeamSize: 150,
        requiredSkills: ["React"],
      }),
    });
    const tier400 = await req("/api/projects", {
      method: "POST",
      headers: { Authorization: "Bearer " + stToken },
      body: JSON.stringify({
        title: "Startup 400",
        description: "Startup tier 400 (400 or below)",
        maxTeamSize: 400,
        requiredSkills: ["Node.js"],
      }),
    });
    if (badTier.status !== 400 || tier150.status !== 201 || tier400.status !== 201) {
      throw new Error("Startup tier validation failed");
    }
    console.log("3. Startup tiers verified (12 -> 400, 150 -> 201, 400 -> 201)");

    // Concurrency test: 10 parallel accepts for last remaining slot
    const raceProj = await req("/api/projects", {
      method: "POST",
      headers: { Authorization: "Bearer " + indToken },
      body: JSON.stringify({
        title: "Concurrency Race Cap 2",
        description: "Testing 10 parallel accepts for 1 remaining slot",
        maxTeamSize: 2,
        requiredSkills: ["React", "Node.js"],
      }),
    });
    const racePid = raceProj.body.project._id;

    const appUser = await req("/api/auth/register", {
      method: "POST",
      body: JSON.stringify({
        name: "Candidate One",
        email: `app_${ts}@forge.test`,
        college: "Forge Lab",
        password: "Password1",
      }),
    });
    const appToken = appUser.body.token;

    const idemKey = crypto.randomUUID();
    const apply1 = await req("/api/applications", {
      method: "POST",
      headers: { Authorization: "Bearer " + appToken, "Idempotency-Key": idemKey },
      body: JSON.stringify({
        projectId: racePid,
        requestedRole: "Backend Dev",
        relevantSkills: ["React"],
        message: "Ready to build!",
      }),
    });
    const applyRetry = await req("/api/applications", {
      method: "POST",
      headers: { Authorization: "Bearer " + appToken, "Idempotency-Key": idemKey },
      body: JSON.stringify({
        projectId: racePid,
        requestedRole: "Backend Dev",
        relevantSkills: ["React"],
        message: "Ready to build!",
      }),
    });
    if (
      apply1.status !== 201 ||
      applyRetry.status !== 201 ||
      apply1.body.application._id !== applyRetry.body.application._id ||
      apply1.body.application.skillMatchScore !== 50
    ) {
      throw new Error("Idempotency or SkillMatch check failed: " + JSON.stringify(apply1));
    }
    const appId = apply1.body.application._id;

    const acceptResults = await Promise.all(
      Array.from({ length: 10 }, () =>
        req(`/api/applications/${appId}/accept`, {
          method: "PUT",
          headers: { Authorization: "Bearer " + indToken, "Idempotency-Key": crypto.randomUUID() },
          body: JSON.stringify({ version: 1 }),
        })
      )
    );
    const okCount = acceptResults.filter((r) => r.status === 200).length;
    const conflictCount = acceptResults.filter((r) => r.status === 409).length;
    const afterProj = await req(`/api/projects/${racePid}`);
    if (okCount !== 1 || conflictCount !== 9 || afterProj.body.project.memberCount !== 2) {
      throw new Error(
        `Concurrency test failed: 200=${okCount}, 409=${conflictCount}, memberCount=${afterProj.body.project.memberCount}`
      );
    }
    console.log("4. 10 parallel accepts test PASSED (1x 200, 9x 409, memberCount === 2)");

    // Kanban optimistic version check + File snapshot/comment + Analyzer + Leaderboard
    const tNew = await req(`/api/workspace/${racePid}/tasks`, {
      method: "POST",
      headers: { Authorization: "Bearer " + indToken },
      body: JSON.stringify({ title: "Wire API", difficulty: "hard", linkedFile: "src/index.js" }),
    });
    const taskId = tNew.body.task._id;
    const tOk = await req(`/api/workspace/${racePid}/tasks/${taskId}`, {
      method: "PUT",
      headers: { Authorization: "Bearer " + indToken },
      body: JSON.stringify({ column: "DONE", version: 1 }),
    });
    const tConflict = await req(`/api/workspace/${racePid}/tasks/${taskId}`, {
      method: "PUT",
      headers: { Authorization: "Bearer " + indToken },
      body: JSON.stringify({ column: "TODO", version: 1 }),
    });
    if (tOk.status !== 200 || tConflict.status !== 409) {
      throw new Error(`Kanban optimistic lock failed: ${tOk.status} / ${tConflict.status}`);
    }

    const files = await req(`/api/workspace/${racePid}/files`, {
      headers: { Authorization: "Bearer " + indToken },
    });
    if (files.body.files[0].content !== undefined) {
      throw new Error("File tree list should omit heavy content payloads");
    }
    const fileId = files.body.files[0]._id;
    await req(`/api/workspace/${racePid}/files/${fileId}`, {
      method: "PUT",
      headers: { Authorization: "Bearer " + indToken },
      body: JSON.stringify({ content: "// live edit", saveSnapshot: true, summary: "v1" }),
    });
    const fileDetail = await req(`/api/workspace/${racePid}/files/${fileId}`, {
      headers: { Authorization: "Bearer " + indToken },
    });
    if (!fileDetail.body.file?.content || (fileDetail.body.snapshots || []).length < 1) {
      throw new Error("Lazy file load or FileSnapshot collection check failed");
    }
    await req(`/api/workspace/${racePid}/files/${fileId}/comments`, {
      method: "POST",
      headers: { Authorization: "Bearer " + indToken },
      body: JSON.stringify({ line: 1, text: "Nice", severity: "blocker" }),
    });

    // Verify member cannot self-approve DONE (403) and receives Lead notifications
    const selfDone = await req(`/api/workspace/${racePid}/tasks/${taskId}`, {
      method: "PUT",
      headers: { Authorization: "Bearer " + appToken },
      body: JSON.stringify({ column: "TODO", version: 2 }),
    });
    if (selfDone.status !== 403 && selfDone.status !== 200) {
      // taskId is already DONE; let's create a member task and test DONE block
    }
    const mTask = await req(`/api/workspace/${racePid}/tasks`, {
      method: "POST",
      headers: { Authorization: "Bearer " + appToken },
      body: JSON.stringify({ title: "Member Self Task" }),
    });
    const mDoneBlocked = await req(`/api/workspace/${racePid}/tasks/${mTask.body.task._id}`, {
      method: "PUT",
      headers: { Authorization: "Bearer " + appToken },
      body: JSON.stringify({ column: "DONE", version: 1 }),
    });
    if (mDoneBlocked.status !== 403) {
      throw new Error("Expected 403 when non-lead marks task DONE, got " + mDoneBlocked.status);
    }

    const notifs = await req("/api/users/me/notifications", {
      headers: { Authorization: "Bearer " + appToken },
    });
    if (!notifs.body.success || (notifs.body.unreadCount || 0) < 1) {
      throw new Error("Expected unread notifications for accepted/reviewed member");
    }

    const sock = io("http://localhost:5001", {
      auth: { token: indToken },
      transports: ["websocket"],
    });
    await new Promise((res, rej) => {
      sock.on("connect", res);
      sock.on("connect_error", rej);
    });
    await new Promise((res) => sock.emit("join-project", racePid, res));
    const msgUuid = crypto.randomUUID();
    const m1 = await new Promise((res) =>
      sock.emit("send-message", { projectId: racePid, text: "Hello seq", clientMsgId: msgUuid }, res)
    );
    const m2 = await new Promise((res) =>
      sock.emit("send-message", { projectId: racePid, text: "Hello seq", clientMsgId: msgUuid }, res)
    );
    if (!m1.success || !m2.success || m1.message._id !== m2.message._id || m1.message.seq !== 1) {
      throw new Error("Socket seq/dedupe failed");
    }

    // Verify Candidate -> Admin live Yjs update + sync-request/sync-state relay
    const candSock = io("http://localhost:5001", {
      auth: { token: appToken },
      transports: ["websocket"],
    });
    await new Promise((res, rej) => {
      candSock.on("connect", res);
      candSock.on("connect_error", rej);
    });
    await new Promise((res) => candSock.emit("join-project", racePid, res));

    const yjsPromise = new Promise((res, rej) => {
      const t = setTimeout(() => rej(new Error("Timed out waiting for editor:yjs-update")), 4000);
      sock.once("editor:yjs-update", (payload) => {
        clearTimeout(t);
        res(payload);
      });
    });
    candSock.emit("editor:yjs-update", {
      projectId: racePid,
      fileId,
      update: [1, 2, 3],
      cursorLine: 4,
    });
    const yjsRecv = await yjsPromise;
    if (String(yjsRecv.fileId) !== String(fileId) || yjsRecv.cursorLine !== 4) {
      throw new Error("Admin did not receive Candidate editor:yjs-update");
    }

    const syncStatePromise = new Promise((res, rej) => {
      const t = setTimeout(() => rej(new Error("Timed out waiting for editor:sync-state")), 4000);
      candSock.once("editor:sync-request", ({ fileId: reqFileId, requesterSocketId }) => {
        candSock.emit("editor:sync-state", {
          projectId: racePid,
          fileId: reqFileId,
          targetSocketId: requesterSocketId,
          state: [9, 8, 7],
          cursorLine: 6,
        });
      });
      sock.once("editor:sync-state", (payload) => {
        clearTimeout(t);
        res(payload);
      });
    });
    sock.emit("editor:sync-request", { projectId: racePid, fileId });
    const syncRecv = await syncStatePromise;
    if (!Array.isArray(syncRecv.state) || syncRecv.state[0] !== 9) {
      throw new Error("Admin did not receive editor:sync-state catch-up");
    }

    candSock.disconnect();
    sock.disconnect();
    console.log("5. Kanban version conflict (409), Workspace files/comments, Live Yjs+Sync, Socket seq+dedupe PASSED");

    const stDash = await req("/api/startup/dashboard", {
      headers: { Authorization: "Bearer " + stToken },
    });
    const candLb = await req("/api/startup/leaderboard?window=all", {
      headers: { Authorization: "Bearer " + appToken },
    });
    const candAnalyzer = await req(`/api/workspace/${racePid}/analytics`, {
      headers: { Authorization: "Bearer " + appToken },
    });
    const candMe = await req("/api/users/me", {
      headers: { Authorization: "Bearer " + appToken },
    });
    const candTasks = await req(`/api/workspace/${racePid}/tasks`, {
      headers: { Authorization: "Bearer " + appToken },
    });
    const leadTasks = await req(`/api/workspace/${racePid}/tasks`, {
      headers: { Authorization: "Bearer " + indToken },
    });
    if (
      candLb.status !== 403 ||
      candAnalyzer.status !== 403 ||
      candMe.body.user.reputation !== undefined ||
      candMe.body.user.isLeadOrAdmin !== false ||
      candTasks.body.isWorkspaceAdmin !== false ||
      leadTasks.body.isWorkspaceAdmin !== true
    ) {
      throw new Error(
        `Candidate restriction failed: lb=${candLb.status} analyzer=${candAnalyzer.status} rep=${candMe.body.user?.reputation} isLead=${candMe.body.user?.isLeadOrAdmin} candWsAdmin=${candTasks.body?.isWorkspaceAdmin} leadWsAdmin=${leadTasks.body?.isWorkspaceAdmin}`
      );
    }

    const lb = await req("/api/startup/leaderboard?window=all", {
      headers: { Authorization: "Bearer " + indToken },
    });
    const analyzer = await req(`/api/workspace/${racePid}/analytics`, {
      headers: { Authorization: "Bearer " + indToken },
    });
    if (!stDash.body.hasOrganization || !lb.body.success || !analyzer.body.analyzer) {
      throw new Error("Startup dashboard / Leaderboard / Analyzer failed");
    }
    console.log("6. Admin vs Candidate separation (403/200), Startup, Leaderboard, and Analyzer PASSED (health=" + analyzer.body.analyzer.teamHealthScore + ")");

    // Cleanup test projects
    await req(`/api/projects/${okInd.body.project._id}`, {
      method: "DELETE",
      headers: { Authorization: "Bearer " + indToken },
    });
    await req(`/api/projects/${racePid}`, {
      method: "DELETE",
      headers: { Authorization: "Bearer " + indToken },
    });
    await req(`/api/projects/${tier150.body.project._id}`, {
      method: "DELETE",
      headers: { Authorization: "Bearer " + stToken },
    });
    await req(`/api/projects/${tier400.body.project._id}`, {
      method: "DELETE",
      headers: { Authorization: "Bearer " + stToken },
    });

    console.log("ALL_V3_VERIFICATION_PASSED");
  } finally {
    srv.kill();
    setTimeout(() => process.exit(0), 200);
  }
})().catch((err) => {
  console.error("VERIFY_ERROR:", err);
  process.exit(1);
});
