const path = require("path");
require("dotenv").config({ path: path.join(__dirname, "..", ".env") });
const { spawn } = require("child_process");
const mongoose = require("mongoose");
const User = require("./models/user.model");
const { hashPassword } = require("./utils/password");

const TEST_PORT = 5002;
const BASE_URL = `http://localhost:${TEST_PORT}`;

async function req(urlPath, opts = {}) {
  const res = await fetch(BASE_URL + urlPath, {
    ...opts,
    headers: { "Content-Type": "application/json", ...(opts.headers || {}) },
  });
  const body = await res.json().catch(() => ({}));
  return { status: res.status, body };
}

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

(async () => {
  await mongoose.connect(process.env.conn);
  const ts = Date.now();
  const adminEmail = `adm_verify_${ts}@forge.test`;
  const adminPasswordHash = await hashPassword("AdminPass1");
  const adminDoc = await User.create({
    name: "Verify Root Admin",
    email: adminEmail,
    password: adminPasswordHash,
    role: "admin",
    college: "Forge Core",
  });

  const srv = spawn("node", [path.join(__dirname, "server.js")], {
    stdio: "pipe",
    env: { ...process.env, PORT: String(TEST_PORT) },
  });

  let serverLog = "";
  srv.stdout.on("data", (d) => (serverLog += d.toString()));
  srv.stderr.on("data", (d) => (serverLog += d.toString()));

  const cleanupIds = { users: [adminDoc._id], projects: [] };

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
        // waiting
      }
      await new Promise((r) => setTimeout(r, 250));
    }
    assert(ready, "Server on port 5002 did not become ready:\n" + serverLog);

    // ── 1. UNAUTHENTICATED CHECKS ────────────────────────────────────────────
    const rootRes = await req("/");
    const healthRes = await req("/healthz");
    const pubProjects = await req("/api/projects");
    const unauthMe = await req("/api/users/me");
    const unauthAdmin = await req("/api/admin/stats");
    const badObjectId = await req("/api/projects/not-a-valid-id");
    assert(
      rootRes.status === 200 &&
        healthRes.status === 200 &&
        pubProjects.status === 200 &&
        unauthMe.status === 401 &&
        unauthAdmin.status === 401 &&
        badObjectId.status === 400,
      `Unauth checks failed: root=${rootRes.status} unauthMe=${unauthMe.status} unauthAdmin=${unauthAdmin.status} badId=${badObjectId.status}`
    );
    console.log("1. Public & unauthenticated security checks PASSED");

    // ── 2. CITIZEN / CANDIDATE REGISTRATION & STARTUP REGISTRATION ───────────
    const citizenEmail = `cit_${ts}@forge.test`;
    const citizenReg = await req("/api/auth/register", {
      method: "POST",
      body: JSON.stringify({
        name: "Citizen Coder",
        email: citizenEmail,
        college: "State Univ",
        password: "Password1",
        accountType: "individual",
      }),
    });
    assert(citizenReg.status === 201 && citizenReg.body.user.isLeadOrAdmin === false, "Citizen register failed");
    cleanupIds.users.push(citizenReg.body.user._id);
    const citToken = citizenReg.body.token;
    const citId = citizenReg.body.user._id;

    const citizen2Reg = await req("/api/auth/register", {
      method: "POST",
      body: JSON.stringify({
        name: "Citizen Two",
        email: `cit2_${ts}@forge.test`,
        college: "Tech Inst",
        password: "Password1",
        accountType: "individual",
      }),
    });
    assert(citizen2Reg.status === 201, "Citizen 2 register failed");
    cleanupIds.users.push(citizen2Reg.body.user._id);
    const cit2Token = citizen2Reg.body.token;

    const startupReg = await req("/api/auth/register", {
      method: "POST",
      body: JSON.stringify({
        name: "Startup Founder",
        email: `st_${ts}@forge.test`,
        college: "Founder Lab",
        password: "Password1",
        accountType: "startup",
        organizationName: `Org_${ts}`,
      }),
    });
    assert(startupReg.status === 201 && startupReg.body.user.accountType === "startup", "Startup register failed");
    cleanupIds.users.push(startupReg.body.user._id);
    const stToken = startupReg.body.token;

    const leaderEmail = `lead_${ts}@forge.test`;
    const leaderReg = await req("/api/auth/register/leader", {
      method: "POST",
      body: JSON.stringify({
        name: "Team Leader",
        email: leaderEmail,
        college: "Leader Inst",
        password: "Password1",
      }),
    });
    assert(
      leaderReg.status === 201 &&
        leaderReg.body.user.accountType === "leader" &&
        leaderReg.body.user.isLeadOrAdmin === true,
      "Leader portal register failed"
    );
    cleanupIds.users.push(leaderReg.body.user._id);
    const leadToken = leaderReg.body.token;

    const adminLogin = await req("/api/auth/login/admin", {
      method: "POST",
      body: JSON.stringify({ email: adminEmail, password: "AdminPass1" }),
    });
    const citPortalLoginOk = await req("/api/auth/login/citizen", {
      method: "POST",
      body: JSON.stringify({ email: citizenEmail, password: "Password1" }),
    });
    const leadPortalLoginOk = await req("/api/auth/login/leader", {
      method: "POST",
      body: JSON.stringify({ email: leaderEmail, password: "Password1" }),
    });
    const stPortalLoginOk = await req("/api/auth/login/startup", {
      method: "POST",
      body: JSON.stringify({ email: `st_${ts}@forge.test`, password: "Password1" }),
    });
    // Cross-portal guard checks (must reject wrong role with 403)
    const citOnAdminBlocked = await req("/api/auth/login/admin", {
      method: "POST",
      body: JSON.stringify({ email: citizenEmail, password: "Password1" }),
    });
    const citOnLeaderBlocked = await req("/api/auth/login/leader", {
      method: "POST",
      body: JSON.stringify({ email: citizenEmail, password: "Password1" }),
    });
    const admOnCitBlocked = await req("/api/auth/login/citizen", {
      method: "POST",
      body: JSON.stringify({ email: adminEmail, password: "AdminPass1" }),
    });
    assert(
      adminLogin.status === 200 &&
        adminLogin.body.user.role === "admin" &&
        citPortalLoginOk.status === 200 &&
        leadPortalLoginOk.status === 200 &&
        stPortalLoginOk.status === 200 &&
        citOnAdminBlocked.status === 403 &&
        citOnLeaderBlocked.status === 403 &&
        admOnCitBlocked.status === 403,
      `Portal login isolation failed: adm=${adminLogin.status} cit=${citPortalLoginOk.status} lead=${leadPortalLoginOk.status} st=${stPortalLoginOk.status} cross=${citOnAdminBlocked.status}/${citOnLeaderBlocked.status}/${admOnCitBlocked.status}`
    );
    const admToken = adminLogin.body.token;
    console.log("2. 4-Portal Auth (Citizen / Leader / Startup / Admin) + isolation PASSED");

    // ── 3. CITIZEN / CANDIDATE ENDPOINTS & ACCESS RESTRICTIONS ───────────────
    const citMe = await req("/api/users/me", { headers: { Authorization: "Bearer " + citToken } });
    const citProfilePut = await req("/api/users/me", {
      method: "PUT",
      headers: { Authorization: "Bearer " + citToken },
      body: JSON.stringify({ skills: ["Java", "C++", "C", "React"], bio: "Systems builder" }),
    });
    const citNotifs = await req("/api/users/me/notifications", {
      headers: { Authorization: "Bearer " + citToken },
    });
    const citNotifsAllRead = await req("/api/users/me/notifications/read-all", {
      method: "PUT",
      headers: { Authorization: "Bearer " + citToken },
    });
    const citLbBlocked = await req("/api/startup/leaderboard", {
      headers: { Authorization: "Bearer " + citToken },
    });
    const citAdminBlocked = await req("/api/admin/stats", {
      headers: { Authorization: "Bearer " + citToken },
    });
    const citOrgDeptBlocked = await req("/api/startup/departments", {
      method: "POST",
      headers: { Authorization: "Bearer " + citToken },
      body: JSON.stringify({ name: "RogueDept" }),
    });
    const citStartupDash = await req("/api/startup/dashboard", {
      headers: { Authorization: "Bearer " + citToken },
    });
    const citOverview = await req("/api/citizen/overview", {
      headers: { Authorization: "Bearer " + citToken },
    });
    const citLeaderBlocked = await req("/api/leader/overview", {
      headers: { Authorization: "Bearer " + citToken },
    });
    const leadOverviewOk = await req("/api/leader/overview", {
      headers: { Authorization: "Bearer " + leadToken },
    });
    const leadTemplatesBlocked = await req("/api/startup/hiring-templates", {
      headers: { Authorization: "Bearer " + leadToken },
    });
    const leadPoolBlocked = await req("/api/startup/talent-pool", {
      headers: { Authorization: "Bearer " + leadToken },
    });
    const leadProjStripsGate = await req("/api/projects", {
      method: "POST",
      headers: { Authorization: "Bearer " + leadToken },
      body: JSON.stringify({
        title: "Leader Sprint Team",
        description: "Leader projects should not inherit Startup hiring gates",
        maxTeamSize: 6,
        hiringGate: {
          minProofScore: 99,
          screeningQuestions: ["Should be stripped for non-Startup"],
        },
      }),
    });
    if (leadProjStripsGate.body?.project?._id) {
      cleanupIds.projects.push(leadProjStripsGate.body.project._id);
    }
    assert(
      citMe.status === 200 &&
        citMe.body.user.reputation === undefined &&
        citProfilePut.status === 200 &&
        citNotifs.status === 200 &&
        citNotifsAllRead.status === 200 &&
        citLbBlocked.status === 403 &&
        citAdminBlocked.status === 403 &&
        citOrgDeptBlocked.status === 403 &&
        citLeaderBlocked.status === 403 &&
        citOverview.status === 200 &&
        Boolean(citOverview.body.citizen?.proofSnapshot) &&
        leadOverviewOk.status === 200 &&
        leadTemplatesBlocked.status === 403 &&
        leadPoolBlocked.status === 403 &&
        leadProjStripsGate.status === 201 &&
        (leadProjStripsGate.body.project.hiringGate?.minProofScore || 0) === 0 &&
        (leadProjStripsGate.body.project.hiringGate?.screeningQuestions?.length || 0) === 0 &&
        citStartupDash.body.hasOrganization === false,
      `Citizen/Leader isolation checks failed: lb=${citLbBlocked.status} adm=${citAdminBlocked.status} citLead=${citLeaderBlocked.status} leadOk=${leadOverviewOk.status} leadTpl=${leadTemplatesBlocked.status} leadPool=${leadPoolBlocked.status}`
    );

    // Individual project cap check
    const citBadProj = await req("/api/projects", {
      method: "POST",
      headers: { Authorization: "Bearer " + citToken },
      body: JSON.stringify({ title: "Too Big", description: "Over 10 cap", maxTeamSize: 15 }),
    });
    assert(citBadProj.status === 400, "Citizen should be blocked from >10 cap");
    console.log("3. Citizen profile, notifications, cap, & role restrictions PASSED");

    // ── 4. STARTUP ENDPOINTS & HIRING FLOW ───────────────────────────────────
    const stDash = await req("/api/startup/dashboard", {
      headers: { Authorization: "Bearer " + stToken },
    });
    const stAddDept = await req("/api/startup/departments", {
      method: "POST",
      headers: { Authorization: "Bearer " + stToken },
      body: JSON.stringify({ name: "Compilers" }),
    });
    const stAddMember = await req("/api/startup/members", {
      method: "POST",
      headers: { Authorization: "Bearer " + stToken },
      body: JSON.stringify({
        email: `cit2_${ts}@forge.test`,
        role: "MEMBER",
        department: "Compilers",
      }),
    });
    const stAdminBlocked = await req("/api/admin/users", {
      headers: { Authorization: "Bearer " + stToken },
    });
    const stTemplates = await req("/api/startup/hiring-templates", {
      headers: { Authorization: "Bearer " + stToken },
    });
    const stTalentPool = await req("/api/startup/talent-pool", {
      headers: { Authorization: "Bearer " + stToken },
    });
    const stProjCreate = await req("/api/projects", {
      method: "POST",
      headers: { Authorization: "Bearer " + stToken },
      body: JSON.stringify({
        title: "Forge Runtime Engine",
        description: "Multi-language execution core",
        category: "Systems",
        requiredSkills: ["Java", "C++", "C"],
        maxTeamSize: 50,
        hiringGate: {
          presetKey: "backend-systems",
          minProofScore: 0,
          minApprovedTasks: 0,
          minExperienceLevel: "Beginner",
          requirePortfolio: false,
          strictMode: false,
          screeningQuestions: ["Describe how you handle concurrency bugs."],
        },
      }),
    });
    assert(
      stDash.status === 200 &&
        stDash.body.hasOrganization === true &&
        stTemplates.status === 200 &&
        Array.isArray(stTemplates.body.templates) &&
        stTemplates.body.templates.length >= 4 &&
        stTalentPool.status === 200 &&
        Array.isArray(stTalentPool.body.talent) &&
        stAddDept.status === 200 &&
        stAddMember.status === 200 &&
        stAdminBlocked.status === 403 &&
        stProjCreate.status === 201,
      `Startup checks failed: dash=${stDash.status} tpl=${stTemplates.status} pool=${stTalentPool.status} proj=${stProjCreate.status}`
    );
    const stProjId = stProjCreate.body.project._id;
    cleanupIds.projects.push(stProjId);

    // Check pre-apply Citizen Qualification endpoint
    const citQualCheck = await req(`/api/citizen/qualification/${stProjId}`, {
      headers: { Authorization: "Bearer " + citToken },
    });
    assert(citQualCheck.status === 200 && typeof citQualCheck.body.readinessScore === "number", "Citizen qualification check failed");

    // Citizen applies with screening answers, Startup fast-tracks & accepts
    const applyRes = await req("/api/applications", {
      method: "POST",
      headers: { Authorization: "Bearer " + citToken },
      body: JSON.stringify({
        projectId: stProjId,
        message: "Ready to build Java/C++/C modules",
        requestedRole: "Core Developer",
        relevantSkills: ["Java", "C++", "C"],
        screeningAnswers: [
          {
            question: "Describe how you handle concurrency bugs.",
            answer: "Use optimistic versioning with atomic findOneAndUpdate guards and idempotency keys.",
          },
        ],
      }),
    });
    assert(
      applyRes.status === 201 &&
        applyRes.body.application.skillMatchScore === 100 &&
        applyRes.body.application.screeningAnswers?.length === 1 &&
        typeof applyRes.body.application.readinessScore === "number",
      "Citizen apply failed"
    );
    const appId = applyRes.body.application._id;

    const cit2ApplyRes = await req("/api/applications", {
      method: "POST",
      headers: { Authorization: "Bearer " + cit2Token },
      body: JSON.stringify({ projectId: stProjId, message: "Second applicant" }),
    });
    assert(cit2ApplyRes.status === 201, "Citizen 2 apply failed");

    const citAppViewBlocked = await req(`/api/applications/project/${stProjId}`, {
      headers: { Authorization: "Bearer " + citToken },
    });
    const stAppView = await req(`/api/applications/project/${stProjId}`, {
      headers: { Authorization: "Bearer " + stToken },
    });
    const acceptRes = await req(`/api/startup/applications/${appId}/fast-track`, {
      method: "PUT",
      headers: { Authorization: "Bearer " + stToken },
      body: JSON.stringify({
        action: "accept",
        startupNotes: "Strong systems concurrency answer",
        version: applyRes.body.application.version,
      }),
    });
    const rejectRes = await req(`/api/applications/${cit2ApplyRes.body.application._id}/reject`, {
      method: "PUT",
      headers: { Authorization: "Bearer " + stToken },
      body: JSON.stringify({ version: cit2ApplyRes.body.application.version }),
    });
    assert(
      citAppViewBlocked.status === 403 &&
        stAppView.status === 200 &&
        acceptRes.status === 200 &&
        rejectRes.status === 200,
      `Application flow failed: viewBlocked=${citAppViewBlocked.status} accept=${acceptRes.status} reject=${rejectRes.status}`
    );
    console.log("4. Startup org RBAC, departments, 50-tier project, & application decisions PASSED");

    // ── 5. WORKSPACE FILES (.java / .cpp / .c), TASKS, CHAT & ANALYTICS ──────
    const javaFile = await req(`/api/workspace/${stProjId}/files`, {
      method: "POST",
      headers: { Authorization: "Bearer " + citToken },
      body: JSON.stringify({ path: "src/Engine.java" }),
    });
    const cppFile = await req(`/api/workspace/${stProjId}/files`, {
      method: "POST",
      headers: { Authorization: "Bearer " + citToken },
      body: JSON.stringify({ path: "src/solver.cpp" }),
    });
    const cFile = await req(`/api/workspace/${stProjId}/files`, {
      method: "POST",
      headers: { Authorization: "Bearer " + citToken },
      body: JSON.stringify({ path: "src/kernel.c" }),
    });
    const hppRenameSource = await req(`/api/workspace/${stProjId}/files`, {
      method: "POST",
      headers: { Authorization: "Bearer " + citToken },
      body: JSON.stringify({ path: "src/notes.txt", content: "// header placeholder" }),
    });
    assert(
      javaFile.status === 201 &&
        javaFile.body.file.language === "java" &&
        javaFile.body.file.content.includes("public class Engine") &&
        cppFile.status === 201 &&
        cppFile.body.file.language === "cpp" &&
        cppFile.body.file.content.includes("#include <iostream>") &&
        cFile.status === 201 &&
        cFile.body.file.language === "c" &&
        cFile.body.file.content.includes("#include <stdio.h>") &&
        hppRenameSource.status === 201,
      `Language support check failed: java=${javaFile.body.file?.language} cpp=${cppFile.body.file?.language} c=${cFile.body.file?.language}`
    );

    const renamedHpp = await req(
      `/api/workspace/${stProjId}/files/${hppRenameSource.body.file._id}/rename`,
      {
        method: "PUT",
        headers: { Authorization: "Bearer " + citToken },
        body: JSON.stringify({ path: "include/solver.hpp" }),
      }
    );
    assert(renamedHpp.status === 200 && renamedHpp.body.file.language === "cpp", "Rename .hpp language inference failed");

    const savedJava = await req(`/api/workspace/${stProjId}/files/${javaFile.body.file._id}`, {
      method: "PUT",
      headers: { Authorization: "Bearer " + citToken },
      body: JSON.stringify({
        content: "public class Engine { public static void main(String[] a) {} }",
        saveSnapshot: true,
        summary: "Java milestone 1",
      }),
    });
    const snapId = savedJava.body.snapshots?.[0]?._id;
    assert(savedJava.status === 200 && Boolean(snapId), "Save file snapshot failed");

    const commentRes = await req(
      `/api/workspace/${stProjId}/files/${javaFile.body.file._id}/comments`,
      {
        method: "POST",
        headers: { Authorization: "Bearer " + stToken },
        body: JSON.stringify({ line: 1, severity: "praise", text: "Clean Java class structure" }),
      }
    );
    const commentId = commentRes.body.comment?._id;
    const resolveRes = await req(
      `/api/workspace/${stProjId}/files/${javaFile.body.file._id}/comments/${commentId}/resolve`,
      {
        method: "PUT",
        headers: { Authorization: "Bearer " + citToken },
      }
    );
    const restoreRes = await req(
      `/api/workspace/${stProjId}/files/${javaFile.body.file._id}/restore/${snapId}`,
      {
        method: "POST",
        headers: { Authorization: "Bearer " + citToken },
      }
    );
    const delExtraFile = await req(
      `/api/workspace/${stProjId}/files/${renamedHpp.body.file._id}`,
      {
        method: "DELETE",
        headers: { Authorization: "Bearer " + citToken },
      }
    );
    assert(
      commentRes.status === 201 &&
        resolveRes.status === 200 &&
        restoreRes.status === 200 &&
        delExtraFile.status === 200,
      "File comment/resolve/restore/delete check failed"
    );

    // Tasks + Analytics separation + Leaderboard
    const assignedTask = await req(`/api/workspace/${stProjId}/tasks`, {
      method: "POST",
      headers: { Authorization: "Bearer " + stToken },
      body: JSON.stringify({
        title: "Build C++ parser",
        assignee: citId,
        difficulty: "hard",
        priority: "high",
        linkedFile: "src/solver.cpp",
      }),
    });
    const tid = assignedTask.body.task._id;
    const citDoneForbidden = await req(`/api/workspace/${stProjId}/tasks/${tid}`, {
      method: "PUT",
      headers: { Authorization: "Bearer " + citToken },
      body: JSON.stringify({ column: "DONE", version: 1 }),
    });
    const citReviewOk = await req(`/api/workspace/${stProjId}/tasks/${tid}`, {
      method: "PUT",
      headers: { Authorization: "Bearer " + citToken },
      body: JSON.stringify({
        column: "REVIEW",
        version: 1,
        submissionNote: "Completed C++ parser implementation",
      }),
    });
    const stApproveDone = await req(`/api/workspace/${stProjId}/tasks/${tid}`, {
      method: "PUT",
      headers: { Authorization: "Bearer " + stToken },
      body: JSON.stringify({ column: "DONE", version: 2, reviewFeedback: "Great work" }),
    });
    const citAnalyticsBlocked = await req(`/api/workspace/${stProjId}/analytics`, {
      headers: { Authorization: "Bearer " + citToken },
    });
    const stAnalyticsOk = await req(`/api/workspace/${stProjId}/analytics`, {
      headers: { Authorization: "Bearer " + stToken },
    });
    const stLeaderboardOk = await req("/api/startup/leaderboard?window=all", {
      headers: { Authorization: "Bearer " + stToken },
    });
    const stViewCitizenProfile = await req(`/api/users/${citId}`, {
      headers: { Authorization: "Bearer " + stToken },
    });
    const citViewCitizenProfile = await req(`/api/users/${citId}`, {
      headers: { Authorization: "Bearer " + cit2Token },
    });
    assert(
      assignedTask.status === 201 &&
        citDoneForbidden.status === 403 &&
        citReviewOk.status === 200 &&
        citReviewOk.body.task.submissionNote === "Completed C++ parser implementation" &&
        Boolean(citReviewOk.body.task.submittedAt) &&
        Boolean(citReviewOk.body.task.submissionSnapshotId) &&
        stApproveDone.status === 200 &&
        citAnalyticsBlocked.status === 403 &&
        stAnalyticsOk.status === 200 &&
        stLeaderboardOk.status === 200 &&
        Boolean(stViewCitizenProfile.body.proofOfWork) &&
        citViewCitizenProfile.body.proofOfWork === undefined,
      `Workspace role separation / analytics / leaderboard failed: task=${assignedTask.status} citDone=${citDoneForbidden.status} citRev=${citReviewOk.status} stDone=${stApproveDone.status} citAna=${citAnalyticsBlocked.status} stAna=${stAnalyticsOk.status} stLb=${stLeaderboardOk.status} stPow=${Boolean(stViewCitizenProfile.body?.proofOfWork)} citPow=${citViewCitizenProfile.body?.proofOfWork === undefined} note=${citReviewOk.body?.task?.submissionNote} snap=${Boolean(citReviewOk.body?.task?.submissionSnapshotId)}`
    );

    // Chat + Trial endpoints
    const msgPost = await req(`/api/messages/project/${stProjId}`, {
      method: "POST",
      headers: { Authorization: "Bearer " + citToken },
      body: JSON.stringify({ text: "Committed Engine.java and solver.cpp" }),
    });
    const msgGet = await req(`/api/messages/project/${stProjId}?afterSeq=0`, {
      headers: { Authorization: "Bearer " + stToken },
    });
    const trialConfirm = await req(`/api/teams/${stProjId}/members/${citId}/trial`, {
      method: "PUT",
      headers: { Authorization: "Bearer " + stToken },
      body: JSON.stringify({ action: "confirm" }),
    });
    assert(
      msgPost.status === 201 &&
        msgGet.status === 200 &&
        msgGet.body.messages.length >= 1 &&
        trialConfirm.status === 200,
      "Chat / trial check failed"
    );
    console.log("5. .java/.cpp/.c files, snapshots, reviews, Kanban, analytics, chat, trial PASSED");

    // ── 6. REPORTS & ADMIN GOVERNANCE ENDPOINTS ──────────────────────────────
    const citReport = await req("/api/reports", {
      method: "POST",
      headers: { Authorization: "Bearer " + cit2Token },
      body: JSON.stringify({
        projectId: stProjId,
        reason: "Audit verification test",
        details: "Automated senior verification report",
      }),
    });
    assert(citReport.status === 201, "Report creation failed");
    const reportId = citReport.body.report._id;

    const admStats = await req("/api/admin/stats", { headers: { Authorization: "Bearer " + admToken } });
    const admUsers = await req("/api/admin/users", { headers: { Authorization: "Bearer " + admToken } });
    const admProjects = await req("/api/admin/projects", {
      headers: { Authorization: "Bearer " + admToken },
    });
    const admReports = await req("/api/admin/reports", {
      headers: { Authorization: "Bearer " + admToken },
    });
    const admResolveReport = await req(`/api/admin/reports/${reportId}`, {
      method: "PUT",
      headers: { Authorization: "Bearer " + admToken },
      body: JSON.stringify({ status: "reviewed" }),
    });
    const admLeaderboard = await req("/api/startup/leaderboard?window=all", {
      headers: { Authorization: "Bearer " + admToken },
    });
    const admReadWorkspace = await req(`/api/workspace/${stProjId}/files`, {
      headers: { Authorization: "Bearer " + admToken },
    });
    const admSelfDeleteGuard = await req(`/api/admin/users/${adminDoc._id}`, {
      method: "DELETE",
      headers: { Authorization: "Bearer " + admToken },
    });
    const admDeleteProj = await req(`/api/admin/projects/${stProjId}`, {
      method: "DELETE",
      headers: { Authorization: "Bearer " + admToken },
    });
    assert(
      admStats.status === 200 &&
        admUsers.status === 200 &&
        admProjects.status === 200 &&
        admReports.status === 200 &&
        admResolveReport.status === 200 &&
        admLeaderboard.status === 200 &&
        admReadWorkspace.status === 200 &&
        admSelfDeleteGuard.status === 400 &&
        admDeleteProj.status === 200,
      "Admin moderation / read-only workspace / cascade delete failed"
    );

    // Delete temporary non-admin test accounts via Admin endpoint
    for (const uid of cleanupIds.users.slice(1)) {
      const delU = await req(`/api/admin/users/${uid}`, {
        method: "DELETE",
        headers: { Authorization: "Bearer " + admToken },
      });
      assert(delU.status === 200, `Admin delete test user ${uid} failed: ${delU.status}`);
    }
    console.log("6. Admin stats/users/projects/reports/cascade-delete endpoints PASSED");
    console.log("ALL_PERSONA_ENDPOINTS_VERIFIED");
  } finally {
    srv.kill();
    await User.deleteOne({ _id: adminDoc._id }).catch(() => {});
    await mongoose.disconnect().catch(() => {});
    setTimeout(() => process.exit(0), 200);
  }
})().catch((err) => {
  console.error("PERSONA_VERIFY_ERROR:", err);
  process.exit(1);
});
