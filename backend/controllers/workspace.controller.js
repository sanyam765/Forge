const Task = require("../models/task.model");
const FileNode = require("../models/fileNode.model");
const { FileSnapshot } = require("../models/fileNode.model");
const Project = require("../models/project.model");
const { OrgMembership } = require("../models/organization.model");
const { ActivityEvent, ScoreEvent } = require("../models/ledger.model");
const { verifyProjectMemberAccess } = require("../utils/teamAccess");
const { can } = require("../utils/rbac");
const { enqueueOutbox, processOutboxBatch } = require("../utils/outbox");
const { mintTaskProofReceipt } = require("../services/proof.service");
const { parsePullRequestUrl, fetchGithubPrAndChecks } = require("../services/github.service");
const { getEncodedYjsState } = require("../services/yjs.service");
const User = require("../models/user.model");
const { emitToUsers, emitToAdmin } = require("../utils/realtime");
const { createAndEmitNotifications } = require("../utils/notifications");

async function loadAuthz(projectId, user) {
  const { project, team, orgMembership } = await verifyProjectMemberAccess(projectId, user, "read_workspace");
  const memberIds = team ? team.members.map((m) => m.user) : [project.creator];
  const isWorkspaceAdmin = can(user, "review_task", { project, team, orgMembership });
  return { project, team, orgMembership, memberIds, isWorkspaceAdmin };
}

function notifyTeam(req, memberIds, scope, projectId, extra = {}) {
  emitToUsers(req, memberIds, scope, { projectId, ...extra });
  const io = req.app?.get("io");
  if (io) {
    io.to(`project:${projectId}`).emit(`workspace:${scope}`, { projectId, ...extra });
  }
}

const WORKSPACE_LANG_MAP = {
  js: "javascript",
  jsx: "javascript",
  mjs: "javascript",
  cjs: "javascript",
  ts: "typescript",
  tsx: "typescript",
  py: "python",
  java: "java",
  cpp: "cpp",
  cc: "cpp",
  cxx: "cpp",
  hpp: "cpp",
  hh: "cpp",
  c: "c",
  h: "c",
  md: "markdown",
  css: "css",
  scss: "scss",
  json: "json",
  html: "html",
  xml: "xml",
  sql: "sql",
  sh: "shell",
  yaml: "yaml",
  yml: "yaml",
};

function inferWorkspaceLanguage(rawPath = "", fallbackLang = "plaintext") {
  const clean = String(rawPath || "").trim();
  const base = clean.split("/").pop() || clean;
  const dotIdx = base.lastIndexOf(".");
  if (dotIdx > 0 && dotIdx < base.length - 1) {
    const ext = base.slice(dotIdx + 1).toLowerCase();
    if (WORKSPACE_LANG_MAP[ext]) return WORKSPACE_LANG_MAP[ext];
  }
  return fallbackLang || "plaintext";
}

function getStarterFileContent(rawPath, language) {
  const baseName = (String(rawPath).split("/").pop() || "Main").replace(/\.[^.]+$/, "");
  const safeClass = baseName.replace(/[^A-Za-z0-9_]/g, "") || "Main";

  switch (language) {
    case "java":
      return `// ${rawPath}\npublic class ${safeClass} {\n  public static void main(String[] args) {\n    System.out.println("${safeClass} initialized on Forge");\n  }\n}\n`;
    case "cpp":
      return `// ${rawPath}\n#include <iostream>\n#include <vector>\n\nint main() {\n  std::cout << "${safeClass} initialized on Forge" << std::endl;\n  return 0;\n}\n`;
    case "c":
      return `/* ${rawPath} */\n#include <stdio.h>\n\nint main(void) {\n  printf("${safeClass} initialized on Forge\\n");\n  return 0;\n}\n`;
    case "python":
      return `# ${rawPath}\ndef main():\n    print("${safeClass} initialized on Forge")\n\nif __name__ == "__main__":\n    main()\n`;
    case "html":
      return `<!DOCTYPE html>\n<html lang="en">\n<head>\n  <meta charset="UTF-8" />\n  <title>${safeClass}</title>\n</head>\n<body>\n  <main id="app"></main>\n</body>\n</html>\n`;
    case "json":
      return `{\n  "name": "${safeClass}",\n  "version": "1.0.0"\n}\n`;
    case "css":
    case "scss":
      return `/* ${rawPath} */\n:root {\n  --brand: #3b9eff;\n}\n`;
    default:
      return `// ${rawPath}\n`;
  }
}

async function ensureStarterFiles(project, userId) {
  let files = await FileNode.find({ project: project._id }).select("-content").sort({ path: 1 });
  if (files.length === 0) {
    await FileNode.create([
      {
        project: project._id,
        path: "README.md",
        language: "markdown",
        content: `# ${project.title}\n\nShared VS Code collaborative workspace on Forge.\n`,
        lastEditedBy: userId,
      },
      {
        project: project._id,
        path: "src/index.js",
        language: "javascript",
        content: `// Entry point for ${project.title}\nexport function initWorkspace(teamName) {\n  return \`\${teamName} workspace ready\`;\n}\n\nconsole.log(initWorkspace("${project.title.replace(/"/g, "'")}"));\n`,
        lastEditedBy: userId,
      },
      {
        project: project._id,
        path: "src/styles.css",
        language: "css",
        content: `/* Project styles */\n:root {\n  --brand: #3b9eff;\n}\n`,
        lastEditedBy: userId,
      },
    ]);
    files = await FileNode.find({ project: project._id }).select("-content").sort({ path: 1 });
  }
  return files;
}

// ─── KANBAN TASKBOARD & LEAD ASSIGNMENT ──────────────────────────────────────

const getProjectTasks = async (req, res, next) => {
  try {
    const { isWorkspaceAdmin } = await loadAuthz(req.params.projectId, req.user);
    const tasks = await Task.find({ project: req.params.projectId })
      .populate("assignee", "name role college")
      .populate("createdBy", "name")
      .populate("approvedBy", "name")
      .populate("submittedBy", "name")
      .sort({ column: 1, rank: 1, createdAt: 1 });

    res.json({ success: true, tasks, isWorkspaceAdmin });
  } catch (error) {
    next(error);
  }
};

const createTask = async (req, res, next) => {
  try {
    const { projectId } = req.params;
    const { project, team, orgMembership, memberIds, isWorkspaceAdmin } = await loadAuthz(
      projectId,
      req.user
    );
    if (!can(req.user, "move_task", { project, team, orgMembership })) {
      const error = new Error("Your role cannot create or edit tasks.");
      error.statusCode = 403;
      return next(error);
    }

    const {
      title,
      description,
      column,
      difficulty,
      priority,
      dueDate,
      assignee,
      linkedFile,
      linkedRange,
      acceptanceCriteria,
      awardPoints,
    } = req.body;

    if (!title || !String(title).trim()) {
      const error = new Error("Task title is required.");
      error.statusCode = 400;
      return next(error);
    }

    const requestedAssignee = assignee ? String(assignee) : String(req.user._id);
    if (!isWorkspaceAdmin && requestedAssignee !== String(req.user._id)) {
      const error = new Error("Only the Project Lead / Admin can assign tasks to teammates.");
      error.statusCode = 403;
      return next(error);
    }

    const targetCol = ["TODO", "IN_PROGRESS", "REVIEW", "DONE"].includes(column)
      ? column
      : "TODO";
    if (targetCol === "DONE" && !isWorkspaceAdmin) {
      const error = new Error("Only the Project Lead / Admin can create directly in Done.");
      error.statusCode = 403;
      return next(error);
    }

    const lastInCol = await Task.findOne({ project: projectId, column: targetCol })
      .sort({ rank: -1 })
      .select("rank");
    const nextRank = lastInCol ? lastInCol.rank + 1000 : 1000;

    const created = await Task.create({
      project: projectId,
      title: String(title).trim(),
      description: description ? String(description).trim() : "",
      column: targetCol,
      rank: nextRank,
      difficulty: ["easy", "medium", "hard"].includes(difficulty) ? difficulty : "medium",
      awardPoints: isWorkspaceAdmin && awardPoints === false ? false : true,
      priority: ["low", "medium", "high", "urgent"].includes(priority) ? priority : "medium",
      dueDate: dueDate ? new Date(dueDate) : null,
      assignee: requestedAssignee,
      createdBy: req.user._id,
      linkedFile: linkedFile ? String(linkedFile).trim() : "",
      linkedRange: linkedRange ? String(linkedRange).trim() : "",
      acceptanceCriteria: Array.isArray(acceptanceCriteria)
        ? acceptanceCriteria.map((c) => String(c).trim()).filter(Boolean).slice(0, 10)
        : [],
      version: 1,
    });

    const populated = await Task.findById(created._id)
      .populate("assignee", "name role college")
      .populate("createdBy", "name")
      .populate("approvedBy", "name")
      .populate("submittedBy", "name");

    if (String(requestedAssignee) !== String(req.user._id)) {
      await createAndEmitNotifications(req, [requestedAssignee], {
        projectId,
        type: "TASK_ASSIGNED",
        title: `New task assigned: ${populated.title}`,
        message: `${req.user.name} assigned you a ${populated.priority} task in ${project.title}.`,
        link: `/projects/${projectId}/board`,
      });
    }

    notifyTeam(req, memberIds, "tasks", projectId, { action: "created", task: populated });
    res.status(201).json({ success: true, task: populated });
  } catch (error) {
    next(error);
  }
};

const updateTask = async (req, res, next) => {
  try {
    const { projectId, taskId } = req.params;
    const { project, team, orgMembership, memberIds, isWorkspaceAdmin } = await loadAuthz(
      projectId,
      req.user
    );
    if (!can(req.user, "move_task", { project, team, orgMembership })) {
      const error = new Error("Your role cannot modify tasks.");
      error.statusCode = 403;
      return next(error);
    }

    const currentTask = await Task.findOne({ _id: taskId, project: projectId });
    if (!currentTask) {
      const error = new Error("Task not found.");
      error.statusCode = 404;
      return next(error);
    }

    const expectedVersion =
      req.body?.version !== undefined ? Number(req.body.version) : currentTask.version;

    const updates = {};
    if (req.body.title !== undefined) updates.title = String(req.body.title).trim();
    if (req.body.description !== undefined) updates.description = String(req.body.description).trim();
    if (["TODO", "IN_PROGRESS", "REVIEW", "DONE"].includes(req.body.column)) {
      updates.column = req.body.column;
    }
    if (req.body.rank !== undefined && !Number.isNaN(Number(req.body.rank))) {
      updates.rank = Number(req.body.rank);
    }
    if (["low", "medium", "high", "urgent"].includes(req.body.priority)) {
      if (!isWorkspaceAdmin) {
        const error = new Error("Only the Project Lead / Admin can change task priority.");
        error.statusCode = 403;
        return next(error);
      }
      updates.priority = req.body.priority;
    }
    if (req.body.assignee !== undefined) {
      if (!isWorkspaceAdmin && String(req.body.assignee) !== String(currentTask.assignee)) {
        const error = new Error("Only the Project Lead / Admin can reassign tasks.");
        error.statusCode = 403;
        return next(error);
      }
      updates.assignee = req.body.assignee || null;
    }
    if (req.body.dueDate !== undefined) {
      updates.dueDate = req.body.dueDate ? new Date(req.body.dueDate) : null;
    }
    if (req.body.awardPoints !== undefined) {
      if (!isWorkspaceAdmin) {
        const error = new Error("Only the Project Lead / Admin can decide whether a task awards points.");
        error.statusCode = 403;
        return next(error);
      }
      updates.awardPoints = Boolean(req.body.awardPoints);
    }
    if (req.body.reviewFeedback !== undefined) {
      if (!isWorkspaceAdmin) {
        const error = new Error("Only the Project Lead / Admin can submit review feedback.");
        error.statusCode = 403;
        return next(error);
      }
      updates.reviewFeedback = String(req.body.reviewFeedback).trim().slice(0, 500);
    }
    if (req.body.submissionNote !== undefined) {
      updates.submissionNote = String(req.body.submissionNote).trim().slice(0, 600);
    }
    if (req.body.linkedFile !== undefined) updates.linkedFile = String(req.body.linkedFile).trim();
    if (req.body.linkedRange !== undefined) updates.linkedRange = String(req.body.linkedRange).trim();
    if (Array.isArray(req.body.acceptanceCriteria) && isWorkspaceAdmin) {
      updates.acceptanceCriteria = req.body.acceptanceCriteria
        .map((c) => String(c).trim())
        .filter(Boolean)
        .slice(0, 10);
    }
    if (req.body.testResult && typeof req.body.testResult === "object" && isWorkspaceAdmin) {
      updates.testResult = {
        status: ["PENDING", "PASSED", "FAILED", "NOT_RUN"].includes(req.body.testResult.status)
          ? req.body.testResult.status
          : "NOT_RUN",
        summary: String(req.body.testResult.summary || "").trim().slice(0, 400),
        ciRunUrl: String(req.body.testResult.ciRunUrl || "").trim().slice(0, 400),
        checkName: String(req.body.testResult.checkName || "").trim().slice(0, 120),
      };
    }
    if (Array.isArray(req.body.explainQuestions)) {
      updates.explainQuestions = req.body.explainQuestions
        .filter((q) => q && typeof q.prompt === "string" && q.prompt.trim())
        .slice(0, 5)
        .map((q) => ({
          prompt: q.prompt.trim().slice(0, 300),
          answer: typeof q.answer === "string" ? q.answer.trim().slice(0, 1200) : "",
          updatedAt: new Date(),
        }));
    }
    if (req.body.aiUsed !== undefined) updates.aiUsed = Boolean(req.body.aiUsed);
    if (req.body.aiDisclosure !== undefined) {
      updates.aiDisclosure = String(req.body.aiDisclosure || "").trim().slice(0, 400);
    }

    const movingToDone = updates.column === "DONE" && currentTask.column !== "DONE";
    const wantsDone = updates.column === "DONE";
    const movingToReview = updates.column === "REVIEW" && currentTask.column !== "REVIEW";
    const sentBack = updates.column === "IN_PROGRESS" && currentTask.column === "REVIEW";

    const targetContributorId = String(
      updates.assignee || currentTask.assignee || currentTask.submittedBy || currentTask.createdBy
    );

    if (wantsDone) {
      if (!isWorkspaceAdmin) {
        const error = new Error(
          "Only the Project Lead / Admin can approve and mark tasks DONE. Move it to In Review instead."
        );
        error.statusCode = 403;
        return next(error);
      }
      if (targetContributorId === String(req.user._id)) {
        const error = new Error(
          "Self-approval is not allowed. Another qualified reviewer must approve this work."
        );
        error.statusCode = 403;
        return next(error);
      }
      if (movingToDone) {
        updates.approvedBy = req.user._id;
        updates.approvedAt = new Date();
      }
    }

    if (movingToReview) {
      if (req.body.requireExplainDiff || Array.isArray(req.body.explainQuestions)) {
        const answered = (updates.explainQuestions || currentTask.explainQuestions || []).filter(
          (q) => typeof q?.answer === "string" && q.answer.trim().length >= 10
        );
        if (answered.length < 2) {
          const error = new Error(
            "Answer at least 2 'Explain your diff' questions (10+ characters each) before submitting."
          );
          error.statusCode = 400;
          return next(error);
        }
      }
      updates.submittedAt = new Date();
      updates.submittedBy = req.user._id;
      const targetFilePath = updates.linkedFile !== undefined ? updates.linkedFile : currentTask.linkedFile;
      if (req.body.submissionSnapshotId) {
        updates.submissionSnapshotId = req.body.submissionSnapshotId;
      } else if (targetFilePath) {
        const linkedNode = await FileNode.findOne({ project: projectId, path: targetFilePath });
        if (linkedNode) {
          const snap = await FileSnapshot.create({
            project: projectId,
            file: linkedNode._id,
            content: linkedNode.content || "",
            savedBy: req.user._id,
            savedByName: req.user.name,
            summary: `Submitted for review: ${currentTask.title}`.slice(0, 120),
          });
          updates.submissionSnapshotId = snap._id;
        }
      }
    }

    if (movingToDone) {
      if (!isWorkspaceAdmin) {
        const error = new Error(
          "Only the Project Lead / Admin can approve and mark tasks DONE. Move it to In Review instead."
        );
        error.statusCode = 403;
        return next(error);
      }
      updates.approvedBy = req.user._id;
      updates.approvedAt = new Date();
    }

    const updated = await Task.findOneAndUpdate(
      { _id: taskId, project: projectId, version: expectedVersion },
      { $set: updates, $inc: { version: 1 } },
      { returnDocument: "after" }
    )
      .populate("assignee", "name role college")
      .populate("createdBy", "name")
      .populate("approvedBy", "name")
      .populate("submittedBy", "name");

    if (!updated) {
      const error = new Error("Conflict: this task was moved or updated by another teammate.");
      error.statusCode = 409;
      return next(error);
    }

    let mintedProof = null;
    if (wantsDone) {
      const shouldAwardPoints =
        updates.awardPoints !== undefined ? Boolean(updates.awardPoints) : currentTask.awardPoints !== false;
      const recipientId = updated.assignee?._id || updated.submittedBy?._id || updated.createdBy?._id;
      if (recipientId && String(recipientId) !== String(req.user._id)) {
        const minted = await mintTaskProofReceipt({
          task: updated,
          project,
          reviewer: req.user,
          contributorId: recipientId,
          testResult: updates.testResult || updated.testResult,
          awardPoints: shouldAwardPoints,
        });
        mintedProof = minted.receipt;
        if (minted.created && minted.receipt?.reciprocalFlagged) {
          emitToAdmin(req, "reports", {
            action: "reciprocal-proof-flagged",
            receiptId: minted.receipt._id,
          });
        }
      }

      if (movingToDone && recipientId && String(recipientId) !== String(req.user._id)) {
        await createAndEmitNotifications(req, [recipientId], {
          projectId,
          type: "TASK_REVIEW",
          title: `Task Approved: ${updated.title}`,
          message: updated.reviewFeedback || `${req.user.name} marked your work DONE.`,
          link: `/projects/${projectId}/board`,
        });
      }
    } else if (movingToReview) {
      await createAndEmitNotifications(req, [project.creator], {
        projectId,
        type: "TASK_REVIEW",
        title: `Ready for Review: ${updated.title}`,
        message: updated.submissionNote
          ? `${req.user.name}: "${updated.submissionNote}"`
          : `${req.user.name} submitted this task for Lead approval.`,
        link: `/projects/${projectId}/code?task=${updated._id}${
          updated.linkedFile ? `&file=${encodeURIComponent(updated.linkedFile)}` : ""
        }`,
      });
    } else if (sentBack && updated.assignee?._id) {
      await createAndEmitNotifications(req, [updated.assignee._id], {
        projectId,
        type: "TASK_REVIEW",
        title: `Changes Requested: ${updated.title}`,
        message: updated.reviewFeedback || "Lead requested updates—check Mission Control notes.",
        link: `/projects/${projectId}/board`,
      });
    }

    notifyTeam(req, memberIds, "tasks", projectId, { action: "updated", task: updated });
    res.json({ success: true, task: updated, ...(mintedProof ? { proofReceipt: mintedProof } : {}) });
  } catch (error) {
    next(error);
  }
};

const deleteTask = async (req, res, next) => {
  try {
    const { projectId, taskId } = req.params;
    const { project, team, orgMembership, memberIds, isWorkspaceAdmin } = await loadAuthz(
      projectId,
      req.user
    );
    const task = await Task.findOne({ _id: taskId, project: projectId });
    if (!task) {
      const error = new Error("Task not found.");
      error.statusCode = 404;
      return next(error);
    }

    const isAuthor = String(task.createdBy) === String(req.user._id);
    if (!isWorkspaceAdmin && !isAuthor && !can(req.user, "manage_members", { project, team, orgMembership })) {
      const error = new Error("Only the Project Lead / Admin or task creator can delete this task.");
      error.statusCode = 403;
      return next(error);
    }

    await Task.findOneAndDelete({ _id: taskId, project: projectId });
    notifyTeam(req, memberIds, "tasks", projectId, { action: "deleted", taskId });
    res.json({ success: true, message: "Task deleted." });
  } catch (error) {
    next(error);
  }
};

// ─── COLLABORATIVE VS CODE WORKSPACE (SEPARATE SNAPSHOTS + LAZY LOAD) ────────

const getProjectFiles = async (req, res, next) => {
  try {
    const { projectId } = req.params;
    const { project } = await verifyProjectMemberAccess(projectId, req.user);
    const files = await ensureStarterFiles(project, req.user._id);
    res.json({ success: true, files });
  } catch (error) {
    next(error);
  }
};

const getFileById = async (req, res, next) => {
  try {
    const { projectId, fileId } = req.params;
    await verifyProjectMemberAccess(projectId, req.user);

    const [file, snapshots] = await Promise.all([
      FileNode.findOne({ _id: fileId, project: projectId }),
      FileSnapshot.find({ file: fileId, project: projectId }).sort({ createdAt: -1 }).limit(25),
    ]);
    if (!file) {
      const error = new Error("File not found.");
      error.statusCode = 404;
      return next(error);
    }

    res.json({ success: true, file, snapshots });
  } catch (error) {
    next(error);
  }
};

const createFile = async (req, res, next) => {
  try {
    const { projectId } = req.params;
    const { project, team, orgMembership, memberIds } = await loadAuthz(projectId, req.user);
    if (!can(req.user, "edit_code", { project, team, orgMembership })) {
      const error = new Error("Your role is read-only and cannot create files.");
      error.statusCode = 403;
      return next(error);
    }

    const rawPath =
      (typeof req.body?.path === "string" && req.body.path.trim()) ||
      (typeof req.body?.name === "string" && req.body.name.trim()) ||
      "";
    if (!rawPath || rawPath.length > 160) {
      const error = new Error("Valid file path is required.");
      error.statusCode = 400;
      return next(error);
    }

    const resolvedLang = inferWorkspaceLanguage(rawPath);
    const defaultContent =
      typeof req.body?.content === "string"
        ? req.body.content
        : getStarterFileContent(rawPath, resolvedLang);

    const file = await FileNode.create({
      project: projectId,
      path: rawPath,
      language: resolvedLang,
      content: defaultContent,
      lastEditedBy: req.user._id,
    });

    notifyTeam(req, memberIds, "files", projectId, { action: "created", fileId: file._id });
    res.status(201).json({ success: true, file });
  } catch (error) {
    if (error.code === 11000) {
      const dup = new Error("A file with this path already exists in the project.");
      dup.statusCode = 409;
      return next(dup);
    }
    next(error);
  }
};

const renameFile = async (req, res, next) => {
  try {
    const { projectId, fileId } = req.params;
    const { project, team, orgMembership, memberIds } = await loadAuthz(projectId, req.user);
    if (!can(req.user, "edit_code", { project, team, orgMembership })) {
      const error = new Error("Your role cannot rename files.");
      error.statusCode = 403;
      return next(error);
    }

    const nextPath = typeof req.body?.path === "string" ? req.body.path.trim() : "";
    if (!nextPath || nextPath.length > 160) {
      const error = new Error("Valid new file path is required.");
      error.statusCode = 400;
      return next(error);
    }

    const resolvedLang = inferWorkspaceLanguage(nextPath);

    const file = await FileNode.findOneAndUpdate(
      { _id: fileId, project: projectId },
      { $set: { path: nextPath, language: resolvedLang } },
      { returnDocument: "after" }
    );
    if (!file) {
      const error = new Error("File not found.");
      error.statusCode = 404;
      return next(error);
    }

    notifyTeam(req, memberIds, "files", projectId, { action: "renamed", fileId: file._id });
    res.json({ success: true, file });
  } catch (error) {
    if (error.code === 11000) {
      const dup = new Error("Another file already has that path.");
      dup.statusCode = 409;
      return next(dup);
    }
    next(error);
  }
};

const deleteFile = async (req, res, next) => {
  try {
    const { projectId, fileId } = req.params;
    const { project, team, orgMembership, memberIds } = await loadAuthz(projectId, req.user);
    if (!can(req.user, "edit_code", { project, team, orgMembership })) {
      const error = new Error("Your role cannot delete files.");
      error.statusCode = 403;
      return next(error);
    }

    const count = await FileNode.countDocuments({ project: projectId });
    if (count <= 1) {
      const error = new Error("Cannot delete the last remaining file in the workspace.");
      error.statusCode = 400;
      return next(error);
    }

    const deleted = await FileNode.findOneAndDelete({ _id: fileId, project: projectId });
    if (!deleted) {
      const error = new Error("File not found.");
      error.statusCode = 404;
      return next(error);
    }

    await FileSnapshot.deleteMany({ file: fileId, project: projectId });
    notifyTeam(req, memberIds, "files", projectId, { action: "deleted", fileId });
    res.json({ success: true, message: "File deleted." });
  } catch (error) {
    next(error);
  }
};

const saveFileContent = async (req, res, next) => {
  try {
    const { projectId, fileId } = req.params;
    const { project, team, orgMembership, memberIds } = await loadAuthz(projectId, req.user);
    if (!can(req.user, "edit_code", { project, team, orgMembership })) {
      const error = new Error("Your role cannot edit project files.");
      error.statusCode = 403;
      return next(error);
    }

    const file = await FileNode.findOne({ _id: fileId, project: projectId });
    if (!file) {
      const error = new Error("File not found.");
      error.statusCode = 404;
      return next(error);
    }

    const nextContent = typeof req.body?.content === "string" ? req.body.content : file.content;
    const saveSnapshot = Boolean(req.body?.saveSnapshot);
    const snapshotSummary =
      typeof req.body?.summary === "string" && req.body.summary.trim()
        ? req.body.summary.trim().slice(0, 120)
        : `v${file.version + 1} by ${req.user.name}`;

    file.content = nextContent;
    file.version = (file.version || 1) + 1;
    file.lastEditedBy = req.user._id;
    await file.save();

    if (saveSnapshot) {
      await FileSnapshot.create({
        project: projectId,
        file: file._id,
        content: nextContent,
        savedBy: req.user._id,
        savedByName: req.user.name,
        summary: snapshotSummary,
      });
    }

    await enqueueOutbox("CODE_EDIT", {
      userId: req.user._id,
      projectId,
      organizationId: project.organization || null,
      filePath: file.path,
      summary: saveSnapshot ? `Saved snapshot on ${file.path}` : `Updated ${file.path}`,
    });
    setImmediate(() => processOutboxBatch().catch(() => {}));

    const snapshots = await FileSnapshot.find({ file: file._id, project: projectId })
      .sort({ createdAt: -1 })
      .limit(25);

    notifyTeam(req, memberIds, "files", projectId, { action: "saved", fileId: file._id });
    res.json({ success: true, file, snapshots });
  } catch (error) {
    next(error);
  }
};

const restoreFileSnapshot = async (req, res, next) => {
  try {
    const { projectId, fileId, snapshotId } = req.params;
    const { project, team, orgMembership, memberIds } = await loadAuthz(projectId, req.user);
    if (!can(req.user, "edit_code", { project, team, orgMembership })) {
      const error = new Error("Your role cannot restore snapshots.");
      error.statusCode = 403;
      return next(error);
    }

    const [file, snap] = await Promise.all([
      FileNode.findOne({ _id: fileId, project: projectId }),
      FileSnapshot.findOne({ _id: snapshotId, file: fileId, project: projectId }),
    ]);
    if (!file || !snap) {
      const error = new Error("File or snapshot not found.");
      error.statusCode = 404;
      return next(error);
    }

    file.content = snap.content;
    file.version = (file.version || 1) + 1;
    file.lastEditedBy = req.user._id;
    await file.save();

    await FileSnapshot.create({
      project: projectId,
      file: file._id,
      content: snap.content,
      savedBy: req.user._id,
      savedByName: req.user.name,
      summary: `Restored "${snap.summary}"`,
    });

    const snapshots = await FileSnapshot.find({ file: file._id, project: projectId })
      .sort({ createdAt: -1 })
      .limit(25);

    notifyTeam(req, memberIds, "files", projectId, { action: "restored", fileId: file._id });
    res.json({ success: true, file, snapshots });
  } catch (error) {
    next(error);
  }
};

const addInlineComment = async (req, res, next) => {
  try {
    const { projectId, fileId } = req.params;
    const { project, team, orgMembership, memberIds, isWorkspaceAdmin } = await loadAuthz(
      projectId,
      req.user
    );
    if (!can(req.user, "edit_code", { project, team, orgMembership })) {
      const error = new Error("Your role cannot post inline code reviews.");
      error.statusCode = 403;
      return next(error);
    }

    const line = Math.max(1, Number(req.body?.line) || 1);
    const text = typeof req.body?.text === "string" ? req.body.text.trim() : "";
    const severity = ["suggestion", "blocker", "praise"].includes(req.body?.severity)
      ? req.body.severity
      : "suggestion";
    if (!text) {
      const error = new Error("Review comment text is required.");
      error.statusCode = 400;
      return next(error);
    }

    const file = await FileNode.findOne({ _id: fileId, project: projectId });
    if (!file) {
      const error = new Error("File not found.");
      error.statusCode = 404;
      return next(error);
    }

    const comment = {
      line,
      text,
      severity,
      author: req.user._id,
      authorName: req.user.name,
      authorRole: isWorkspaceAdmin ? "Lead / Admin" : "Member",
    };
    file.comments.push(comment);
    await file.save();

    const savedComment = file.comments[file.comments.length - 1];

    await enqueueOutbox("REVIEW_COMMENT", {
      userId: req.user._id,
      projectId,
      organizationId: project.organization || null,
      filePath: file.path,
      summary: `Reviewed ${file.path}:${line} (${severity})`,
    });
    setImmediate(() => processOutboxBatch().catch(() => {}));

    const otherMembers = memberIds.filter((id) => String(id) !== String(req.user._id));
    await createAndEmitNotifications(req, otherMembers, {
      projectId,
      type: "CODE_REVIEW",
      title: `${isWorkspaceAdmin ? "Lead" : req.user.name} left a ${severity} on ${file.path}:${line}`,
      message: text,
      link: `/projects/${projectId}/code`,
    });

    notifyTeam(req, memberIds, "files", projectId, {
      action: "commented",
      fileId: file._id,
      liveReview: {
        fileId: file._id,
        filePath: file.path,
        comment: savedComment,
      },
    });
    res.status(201).json({ success: true, file, comment: savedComment });
  } catch (error) {
    next(error);
  }
};

const resolveInlineComment = async (req, res, next) => {
  try {
    const { projectId, fileId, commentId } = req.params;
    const { project, team, orgMembership, memberIds } = await loadAuthz(projectId, req.user);
    if (!can(req.user, "edit_code", { project, team, orgMembership })) {
      const error = new Error("Your role cannot resolve inline review comments.");
      error.statusCode = 403;
      return next(error);
    }

    const file = await FileNode.findOne({ _id: fileId, project: projectId });
    if (!file) {
      const error = new Error("File not found.");
      error.statusCode = 404;
      return next(error);
    }

    const target = file.comments.id(commentId);
    if (!target) {
      const error = new Error("Review comment not found.");
      error.statusCode = 404;
      return next(error);
    }

    target.resolved = !target.resolved;
    target.resolvedBy = target.resolved ? req.user._id : null;
    await file.save();

    notifyTeam(req, memberIds, "files", projectId, { action: "comment-resolved", fileId: file._id });
    res.json({ success: true, file });
  } catch (error) {
    next(error);
  }
};

// ─── GITHUB REPO LINK & COMMIT SYNC (4s TIMEOUT GUARD) ───────────────────────

const syncGithubCommits = async (req, res, next) => {
  try {
    const { projectId } = req.params;
    const { project, team, orgMembership, memberIds, isWorkspaceAdmin } = await loadAuthz(
      projectId,
      req.user
    );
    if (!isWorkspaceAdmin && !can(req.user, "edit_project", { project, team, orgMembership })) {
      const error = new Error("Only the Project Lead / Admin can link and sync a GitHub repo.");
      error.statusCode = 403;
      return next(error);
    }

    const rawUrl = String(req.body?.repoUrl || project.githubRepoUrl || "").trim();
    const match = rawUrl.match(/^https?:\/\/github\.com\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+?)(?:\.git|\/)?$/i);
    if (!match) {
      const error = new Error("Enter a valid public GitHub repository URL (e.g. https://github.com/owner/repo).");
      error.statusCode = 400;
      return next(error);
    }

    const owner = match[1];
    const repo = match[2];
    const normalizedUrl = `https://github.com/${owner}/${repo}`;

    await Project.updateOne({ _id: projectId }, { $set: { githubRepoUrl: normalizedUrl } });

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4000);
    let commits = [];

    try {
      const ghRes = await fetch(
        `https://api.github.com/repos/${owner}/${repo}/commits?per_page=8`,
        {
          signal: controller.signal,
          headers: { "User-Agent": "Forge-Student-Collab", Accept: "application/vnd.github+json" },
        }
      );
      if (!ghRes.ok) {
        const err = new Error(`GitHub returned HTTP ${ghRes.status}. Ensure the repository is public.`);
        err.statusCode = 502;
        return next(err);
      }
      const data = await ghRes.json();
      commits = Array.isArray(data)
        ? data.map((c) => ({
            sha: c.sha?.slice(0, 7),
            message: c.commit?.message?.split("\n")[0] || "Commit",
            author: c.commit?.author?.name || c.author?.login || "Contributor",
            date: c.commit?.author?.date,
            url: c.html_url,
          }))
        : [];
    } catch (fetchErr) {
      const err = new Error(
        fetchErr.name === "AbortError"
          ? "GitHub API timed out after 4s (circuit protection)."
          : "Could not reach GitHub API (offline or blocked)."
      );
      err.statusCode = 503;
      return next(err);
    } finally {
      clearTimeout(timer);
    }

    for (const c of commits.slice(0, 5)) {
      const summary = `[GitHub ${c.sha}] ${c.author}: ${c.message}`.slice(0, 180);
      const exists = await ActivityEvent.findOne({ project: projectId, type: "GITHUB_COMMIT", summary });
      if (!exists) {
        await ActivityEvent.create({
          project: projectId,
          organization: project.organization || null,
          user: req.user._id,
          type: "GITHUB_COMMIT",
          filePath: normalizedUrl,
          summary,
        });
      }
    }

    notifyTeam(req, memberIds, "projects", projectId, { action: "github-synced" });
    res.json({ success: true, githubRepoUrl: normalizedUrl, commits });
  } catch (error) {
    next(error);
  }
};

// ─── ADMIN ANALYZER, BUS FACTOR, INACTIVITY & STANDUP DIGEST ─────────────────

const getProjectAnalyzer = async (req, res, next) => {
  try {
    const { projectId } = req.params;
    const { project, team, orgMembership, isWorkspaceAdmin } = await loadAuthz(projectId, req.user);
    if (!can(req.user, "view_analytics", { project, team, orgMembership })) {
      const error = new Error("Not authorized to inspect project analytics.");
      error.statusCode = 403;
      return next(error);
    }

    const [activities, scores, tasks, populatedTeam] = await Promise.all([
      ActivityEvent.find({ project: projectId })
        .populate("user", "name college")
        .sort({ createdAt: -1 })
        .limit(120),
      ScoreEvent.find({ project: projectId }).populate("user", "name"),
      Task.find({ project: projectId }),
      team ? team.populate("members.user", "name college reputation") : Promise.resolve(null),
    ]);

    const members = populatedTeam?.members || [];
    const sevenDaysAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
    const oneDayAgo = Date.now() - 24 * 60 * 60 * 1000;

    const memberStats = members.map((m) => {
      const uid = String(m.user?._id || m.user);
      const userActs = activities.filter((a) => String(a.user?._id || a.user) === uid);
      const userScores = scores.filter((s) => String(s.user?._id || s.user) === uid);
      const codeEdits = userActs.filter((a) => a.type === "CODE_EDIT").length;
      const reviews = userActs.filter((a) => a.type === "REVIEW_COMMENT").length;
      const tasksAssigned = tasks.filter((t) => String(t.assignee) === uid).length;
      const tasksInReview = tasks.filter(
        (t) => t.column === "REVIEW" && String(t.assignee) === uid
      ).length;
      const tasksDone = tasks.filter(
        (t) => t.column === "DONE" && String(t.assignee) === uid
      ).length;
      const points = userScores.reduce((sum, s) => sum + s.points, 0);
      const lastActive = userActs[0]?.createdAt || m.joinedAt;

      return {
        userId: uid,
        name: m.user?.name || "Member",
        role: m.role,
        membershipStatus: m.membershipStatus || "ACTIVE",
        trialEndsAt: m.trialEndsAt || null,
        totalEvents: userActs.length,
        codeEdits,
        reviews,
        tasksAssigned,
        tasksInReview,
        tasksDone,
        points,
        lastActive,
        inactive: new Date(lastActive).getTime() < sevenDaysAgo,
      };
    });

    const totalCodeEdits = memberStats.reduce((sum, m) => sum + m.codeEdits, 0);
    const topCoder = [...memberStats].sort((a, b) => b.codeEdits - a.codeEdits)[0];
    const alerts = [];

    if (totalCodeEdits >= 3 && topCoder && topCoder.codeEdits / totalCodeEdits > 0.6) {
      const sharePct = Math.round((topCoder.codeEdits / totalCodeEdits) * 100);
      alerts.push({
        type: "BUS_FACTOR",
        severity: "high",
        message: `Bus-factor risk: ${topCoder.name} authored ${sharePct}% of workspace code edits (${topCoder.codeEdits}/${totalCodeEdits}).`,
      });
    }

    for (const m of memberStats) {
      if (m.inactive) {
        alerts.push({
          type: "INACTIVITY",
          severity: "medium",
          message: `Inactivity alert: ${m.name} has no recorded contributions in the last 7 days.`,
        });
      }
      if (
        m.membershipStatus === "TRIAL" &&
        m.trialEndsAt &&
        new Date(m.trialEndsAt).getTime() <= Date.now()
      ) {
        alerts.push({
          type: "TRIAL_DUE",
          severity: "medium",
          message: `7-day trial ended for ${m.name}. Confirm, extend, or remove from team.`,
        });
      }
    }

    const doneTasks = tasks.filter((t) => t.column === "DONE").length;
    const pendingReviewTasks = tasks.filter((t) => t.column === "REVIEW").length;
    const taskRate = tasks.length > 0 ? doneTasks / tasks.length : 0.5;
    const activeRatio =
      memberStats.length > 0
        ? memberStats.filter((m) => !m.inactive).length / memberStats.length
        : 1;
    const teamHealthScore = Math.min(
      100,
      Math.round(taskRate * 50 + activeRatio * 35 + (alerts.length === 0 ? 15 : 5))
    );

    const standupDigest = activities
      .filter((a) => new Date(a.createdAt).getTime() >= oneDayAgo)
      .slice(0, 15)
      .map((a) => ({
        user: a.user?.name || "Member",
        type: a.type,
        summary: a.summary,
        at: a.createdAt,
      }));

    res.json({
      success: true,
      isWorkspaceAdmin,
      analyzer: {
        projectTitle: project.title,
        githubRepoUrl: project.githubRepoUrl || "",
        teamHealthScore,
        totalTasks: tasks.length,
        doneTasks,
        pendingReviewTasks,
        totalCodeEdits,
        memberStats,
        alerts,
        standupDigest,
        timeline: activities.slice(0, 25),
      },
    });
  } catch (error) {
    next(error);
  }
};

const getFileYjsState = async (req, res, next) => {
  try {
    const { projectId, fileId } = req.params;
    await verifyProjectMemberAccess(projectId, req.user, "read_workspace");
    const yjsData = await getEncodedYjsState(projectId, fileId);
    res.json({ success: true, ...yjsData });
  } catch (error) {
    next(error);
  }
};

function buildExplainDiffPrompts(task, filePath, codeText) {
  const symbols = Array.from(
    new Set(
      String(codeText || "")
        .match(/\b(?:function|class|const|def|void|int)\s+([A-Za-z_][A-Za-z0-9_]{2,32})/g)
        ?.map((s) => s.split(/\s+/).pop()) || []
    )
  ).slice(0, 3);

  const targetRef = filePath || task.prLink?.url || task.title;
  const symbolPhrase = symbols.length > 0 ? ` (${symbols.join(", ")})` : "";
  return [
    {
      prompt: `What core invariant or behavior does your change in ${targetRef}${symbolPhrase} enforce?`,
      answer: "",
    },
    {
      prompt: `Which edge case, error condition, or failure mode could break "${task.title}", and how did you guard against it?`,
      answer: "",
    },
    {
      prompt: `What alternative approach did you consider before this diff, and how did you verify correctness?`,
      answer: "",
    },
  ];
}

const getExplainDiffQuestions = async (req, res, next) => {
  try {
    const { projectId, taskId } = req.params;
    await loadAuthz(projectId, req.user);
    const task = await Task.findOne({ _id: taskId, project: projectId });
    if (!task) {
      const error = new Error("Task not found.");
      error.statusCode = 404;
      return next(error);
    }

    if (!Array.isArray(task.explainQuestions) || task.explainQuestions.length < 2) {
      let codeText = "";
      if (task.linkedFile) {
        const node = await FileNode.findOne({ project: projectId, path: task.linkedFile }).select("content");
        codeText = node?.content || "";
      }
      task.explainQuestions = buildExplainDiffPrompts(task, task.linkedFile, codeText);
      await task.save();
    }

    res.json({ success: true, questions: task.explainQuestions });
  } catch (error) {
    next(error);
  }
};

const linkPullRequestToTask = async (req, res, next) => {
  try {
    const { projectId, taskId } = req.params;
    const { project, team, orgMembership, memberIds } = await loadAuthz(projectId, req.user);
    if (!can(req.user, "submit_task", { project, team, orgMembership })) {
      const error = new Error("Only project contributors or leads can link pull requests.");
      error.statusCode = 403;
      return next(error);
    }

    const parsed = parsePullRequestUrl(req.body?.prUrl);
    if (!parsed) {
      const error = new Error("Enter a valid GitHub PR URL (e.g. https://github.com/owner/repo/pull/42).");
      error.statusCode = 400;
      return next(error);
    }

    const task = await Task.findOne({ _id: taskId, project: projectId });
    if (!task) {
      const error = new Error("Task not found.");
      error.statusCode = 404;
      return next(error);
    }

    const remoteMeta = await fetchGithubPrAndChecks(parsed);
    const authorLogin =
      remoteMeta?.authorLogin ||
      (typeof req.body?.authorLogin === "string" ? req.body.authorLogin.trim() : "");
    const commitSha =
      remoteMeta?.commitSha ||
      (typeof req.body?.commitSha === "string" ? req.body.commitSha.trim() : "");
    const prTitle =
      remoteMeta?.title || (typeof req.body?.title === "string" ? req.body.title.trim() : "");

    const contributorId = task.assignee || req.user._id;
    const contributor = await User.findById(contributorId).select("githubLogin");
    const verifiedAuthor = Boolean(
      contributor?.githubLogin &&
        authorLogin &&
        contributor.githubLogin.toLowerCase() === authorLogin.toLowerCase()
    );

    task.prLink = {
      owner: parsed.owner,
      repo: parsed.repo,
      prNumber: parsed.prNumber,
      url: parsed.url,
      title: prTitle,
      commitSha,
      authorLogin,
      verifiedAuthor,
      ciStatus: remoteMeta?.ciStatus || task.prLink?.ciStatus || "PENDING",
    };

    if (remoteMeta?.ciStatus) {
      task.testResult = {
        status: remoteMeta.ciStatus,
        summary: `${remoteMeta.checkName || "GitHub Checks"}: ${remoteMeta.ciStatus}`,
        ciRunUrl: remoteMeta.ciRunUrl || "",
        checkName: remoteMeta.checkName || "",
      };
    }

    await task.save();
    notifyTeam(req, memberIds, "tasks", projectId, { action: "updated", task });
    res.json({ success: true, task });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  getProjectTasks,
  createTask,
  updateTask,
  deleteTask,
  getProjectFiles,
  getFileById,
  getFileYjsState,
  createFile,
  renameFile,
  deleteFile,
  saveFileContent,
  restoreFileSnapshot,
  addInlineComment,
  resolveInlineComment,
  getExplainDiffQuestions,
  linkPullRequestToTask,
  syncGithubCommits,
  getProjectAnalyzer,
};
