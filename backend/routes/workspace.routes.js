const express = require("express");
const router = express.Router();
const { authMiddleware } = require("../middleware/auth.middleware");
const { workspaceWriteLimiter } = require("../middleware/rateLimit.middleware");
const { validateObjectIdParams, validateBody } = require("../middleware/validate.middleware");
const {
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
} = require("../controllers/workspace.controller");

const createTaskSchema = validateBody({
  title: { type: "string", required: true, trim: true, minLength: 2, maxLength: 180 },
  description: { type: "string", trim: true, maxLength: 4000 },
  column: { type: "string", enum: ["TODO", "IN_PROGRESS", "REVIEW", "DONE"] },
  priority: { type: "string", enum: ["low", "medium", "high", "urgent"] },
  difficulty: { type: "string", enum: ["easy", "medium", "hard"] },
  awardPoints: { type: "boolean" },
  dueDate: { type: "date" },
});

const createFileSchema = validateBody({
  path: { type: "string", trim: true, minLength: 1, maxLength: 400 },
  name: { type: "string", trim: true, minLength: 1, maxLength: 140 },
  type: { type: "string", enum: ["file", "folder"] },
  content: { type: "string", maxLength: 262144 },
});

router.use(authMiddleware);

router.get("/:projectId/tasks", validateObjectIdParams("projectId"), getProjectTasks);
router.post("/:projectId/tasks", workspaceWriteLimiter, validateObjectIdParams("projectId"), createTaskSchema, createTask);
router.put("/:projectId/tasks/:taskId", workspaceWriteLimiter, validateObjectIdParams("projectId", "taskId"), updateTask);
router.get("/:projectId/tasks/:taskId/explain-questions", validateObjectIdParams("projectId", "taskId"), getExplainDiffQuestions);
router.post("/:projectId/tasks/:taskId/pr", workspaceWriteLimiter, validateObjectIdParams("projectId", "taskId"), linkPullRequestToTask);
router.delete("/:projectId/tasks/:taskId", workspaceWriteLimiter, validateObjectIdParams("projectId", "taskId"), deleteTask);

router.get("/:projectId/files", validateObjectIdParams("projectId"), getProjectFiles);
router.get("/:projectId/files/:fileId", validateObjectIdParams("projectId", "fileId"), getFileById);
router.get("/:projectId/files/:fileId/yjs-state", validateObjectIdParams("projectId", "fileId"), getFileYjsState);
router.post("/:projectId/files", workspaceWriteLimiter, validateObjectIdParams("projectId"), createFileSchema, createFile);
router.put("/:projectId/files/:fileId/rename", workspaceWriteLimiter, validateObjectIdParams("projectId", "fileId"), renameFile);
router.delete("/:projectId/files/:fileId", workspaceWriteLimiter, validateObjectIdParams("projectId", "fileId"), deleteFile);
router.put("/:projectId/files/:fileId", workspaceWriteLimiter, validateObjectIdParams("projectId", "fileId"), saveFileContent);
router.post("/:projectId/files/:fileId/restore/:snapshotId", workspaceWriteLimiter, validateObjectIdParams("projectId", "fileId", "snapshotId"), restoreFileSnapshot);
router.post("/:projectId/files/:fileId/comments", workspaceWriteLimiter, validateObjectIdParams("projectId", "fileId"), addInlineComment);
router.put("/:projectId/files/:fileId/comments/:commentId/resolve", workspaceWriteLimiter, validateObjectIdParams("projectId", "fileId", "commentId"), resolveInlineComment);

router.post("/:projectId/github-sync", workspaceWriteLimiter, validateObjectIdParams("projectId"), syncGithubCommits);
router.get("/:projectId/analytics", validateObjectIdParams("projectId"), getProjectAnalyzer);

module.exports = router;
