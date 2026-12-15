const crypto = require("crypto");
const mongoose = require("mongoose");
const User = require("../models/user.model");
const FileNode = require("../models/fileNode.model");
const { FileSnapshot } = require("../models/fileNode.model");
const {
  ScoreEvent,
  ProofReceipt,
  DisputeAppeal,
  ActivityEvent,
} = require("../models/ledger.model");

const PROOF_LEVEL_DEFINITIONS = {
  PEER_REVIEWED: {
    key: "PEER_REVIEWED",
    label: "Peer-Reviewed",
    summary:
      "Approved by a distinct qualified team/project reviewer with rubric feedback and contributor explanation.",
  },
  MACHINE_CHECKED: {
    key: "MACHINE_CHECKED",
    label: "Machine-Checked",
    summary:
      "Peer-reviewed plus verified automated test or CI check pass attached to a snapshot or linked PR diff.",
  },
  INDEPENDENTLY_VERIFIED: {
    key: "INDEPENDENTLY_VERIFIED",
    label: "Independently Verified",
    summary:
      "Machine-checked plus independent verification (deterministic challenge suite or non-reciprocal external/CI attestation).",
  },
};

function difficultyBasePoints(difficulty) {
  if (difficulty === "hard") return 20;
  if (difficulty === "easy") return 5;
  return 10;
}

function buildLineDiff(beforeText = "", afterText = "", filePath = "") {
  const beforeLines = String(beforeText || "").split(/\r?\n/);
  const afterLines = String(afterText || "").split(/\r?\n/);
  const maxLen = Math.max(beforeLines.length, afterLines.length);
  const diffLines = [];
  let additions = 0;
  let deletions = 0;

  for (let i = 0; i < maxLen; i += 1) {
    const prev = beforeLines[i];
    const next = afterLines[i];
    if (prev === next) {
      if (prev !== undefined && diffLines.length < 180) {
        diffLines.push(`  ${prev}`);
      }
    } else {
      if (prev !== undefined) {
        deletions += 1;
        if (diffLines.length < 180) diffLines.push(`- ${prev}`);
      }
      if (next !== undefined) {
        additions += 1;
        if (diffLines.length < 180) diffLines.push(`+ ${next}`);
      }
    }
  }

  return {
    diffText: diffLines.join("\n").slice(0, 12000),
    diffStats: {
      filePath: filePath || "",
      additions,
      deletions,
    },
  };
}

function classifyProofLevel({
  testResult,
  prLink,
  reciprocalFlagged = false,
  isChallengeVerification = false,
  independentAttested = false,
}) {
  const machinePassed =
    testResult?.status === "PASSED" || prLink?.ciStatus === "PASSED";
  if (isChallengeVerification || (machinePassed && independentAttested && !reciprocalFlagged)) {
    return "INDEPENDENTLY_VERIFIED";
  }
  if (machinePassed) {
    return "MACHINE_CHECKED";
  }
  return "PEER_REVIEWED";
}

async function resolveTaskDiff(task, projectId) {
  if (!task?.linkedFile) {
    return {
      diffText: task?.diffSummary || "",
      diffStats: { filePath: "", additions: 0, deletions: 0 },
    };
  }
  const fileNode = await FileNode.findOne({ project: projectId, path: task.linkedFile });
  if (!fileNode) {
    return {
      diffText: task?.diffSummary || "",
      diffStats: { filePath: task.linkedFile, additions: 0, deletions: 0 },
    };
  }

  const snapshots = await FileSnapshot.find({ file: fileNode._id })
    .sort({ createdAt: -1 })
    .limit(4);
  const afterContent = fileNode.content || "";
  // Compare against earliest retained pre-submission snapshot when available
  const priorSnap =
    snapshots.find((s) => String(s._id) !== String(task.submissionSnapshotId) && s.content !== afterContent) ||
    snapshots[snapshots.length - 1];
  const beforeContent = priorSnap && priorSnap.content !== afterContent ? priorSnap.content : "";

  return buildLineDiff(beforeContent, afterContent, task.linkedFile);
}

async function mintTaskProofReceipt({
  task,
  project,
  reviewer,
  contributorId,
  testResult = null,
  independentAttested = false,
  awardPoints = true,
}) {
  const cleanContributorId = String(contributorId);
  const reviewerId = reviewer?._id ? String(reviewer._id) : null;

  if (!reviewerId || reviewerId === cleanContributorId) {
    const err = new Error(
      "Self-approval is not allowed. Another qualified reviewer must approve this work."
    );
    err.statusCode = 403;
    throw err;
  }

  // Idempotent per (task, contributor)
  const existingReceipt = await ProofReceipt.findOne({
    task: task._id,
    contributor: contributorId,
  });
  if (existingReceipt) {
    return { receipt: existingReceipt, created: false };
  }

  const [contributorUser, priorPairCount, reciprocalPair, diffPayload] = await Promise.all([
    User.findById(contributorId).select("name"),
    ProofReceipt.countDocuments({
      reviewer: reviewer._id,
      contributor: contributorId,
      status: { $ne: "REVERSED" },
      awardedPoints: { $gt: 0 },
    }),
    ProofReceipt.exists({
      reviewer: contributorId,
      contributor: reviewer._id,
    }),
    resolveTaskDiff(task, project._id),
  ]);

  const pairApprovalIndex = priorPairCount + 1;
  const diminishingTier = Math.floor(priorPairCount / 3);
  const diminishingFactor = 1 / Math.pow(2, diminishingTier);
  const basePoints = difficultyBasePoints(task.difficulty);
  const computedPoints = Math.max(1, Math.round(basePoints * diminishingFactor));
  const awardedPoints = awardPoints === false ? 0 : computedPoints;
  const reciprocalFlagged = Boolean(reciprocalPair);

  const mergedTestResult = testResult || task.testResult || { status: "NOT_RUN", summary: "" };
  const proofLevel = classifyProofLevel({
    testResult: mergedTestResult,
    prLink: task.prLink,
    reciprocalFlagged,
    independentAttested,
  });

  const receiptCode = `PRF-${crypto.randomBytes(5).toString("hex").toUpperCase()}`;
  const dayKey = new Date().toISOString().slice(0, 10);

  let createdReceipt = null;
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      const [receipt] = await ProofReceipt.create(
        [
          {
            receiptCode,
            task: task._id,
            project: project._id,
            contributor: contributorId,
            reviewer: reviewer._id,
            taskTitle: task.title,
            projectTitle: project.title,
            contributorName: contributorUser?.name || "Contributor",
            reviewerName: reviewer.name || "Reviewer",
            acceptanceCriteria: Array.isArray(task.acceptanceCriteria)
              ? task.acceptanceCriteria
              : [],
            diffText: diffPayload.diffText,
            diffStats: diffPayload.diffStats,
            testResult: {
              status: mergedTestResult.status || "NOT_RUN",
              summary: mergedTestResult.summary || "",
              ciRunUrl: mergedTestResult.ciRunUrl || "",
              checkName: mergedTestResult.checkName || "",
            },
            prLink: task.prLink
              ? {
                  url: task.prLink.url || "",
                  prNumber: task.prLink.prNumber || null,
                  commitSha: task.prLink.commitSha || "",
                  verifiedAuthor: Boolean(task.prLink.verifiedAuthor),
                }
              : undefined,
            rubricFeedback: task.reviewFeedback || "Verified & approved",
            contributorExplanation: task.submissionNote || "",
            explainAnswers: Array.isArray(task.explainQuestions)
              ? task.explainQuestions.map((q) => ({ prompt: q.prompt, answer: q.answer }))
              : [],
            aiUsed: Boolean(task.aiUsed),
            aiDisclosure: task.aiDisclosure || "",
            proofLevel,
            awardedPoints,
            reversedPoints: 0,
            netPoints: awardedPoints,
            diminishingFactor,
            pairApprovalIndex,
            reciprocalFlagged,
            status: "ACTIVE",
          },
        ],
        { session }
      );

      await ScoreEvent.create(
        [
          {
            user: contributorId,
            project: project._id,
            task: task._id,
            proofReceipt: receipt._id,
            entryType: "AWARD",
            proofLevel,
            diminishingFactor,
            flaggedReciprocal: reciprocalFlagged,
            points: awardedPoints,
            reason:
              awardedPoints > 0
                ? `Approved task: ${task.title}`
                : `Approved task (no points): ${task.title}`,
            category: "task",
            dayKey,
            verifiedBy: reviewer._id,
          },
        ],
        { session }
      );

      if (awardedPoints > 0) {
        await User.findByIdAndUpdate(
          contributorId,
          { $inc: { reputation: awardedPoints } },
          { session }
        );
      }

      await ActivityEvent.create(
        [
          {
            project: project._id,
            organization: project.organization || null,
            user: contributorId,
            type: "TASK_MOVED",
            filePath: task.linkedFile || "",
            summary:
              awardedPoints > 0
                ? `Completed "${task.title}" (+${awardedPoints} pts · ${proofLevel})`
                : `Completed "${task.title}" (0 pts · ${proofLevel})`,
          },
        ],
        { session }
      );

      createdReceipt = receipt;
    });

    return { receipt: createdReceipt, created: true };
  } catch (err) {
    if (err.code === 11000) {
      const raceExisting = await ProofReceipt.findOne({
        task: task._id,
        contributor: contributorId,
      });
      if (raceExisting) return { receipt: raceExisting, created: false };
    }
    throw err;
  } finally {
    await session.endSession();
  }
}

async function reverseProofReceipt({ receiptId, actor, reason = "Reversed by reviewer" }) {
  const receipt = await ProofReceipt.findById(receiptId);
  if (!receipt) {
    const err = new Error("Proof Receipt not found.");
    err.statusCode = 404;
    throw err;
  }
  if (receipt.status === "REVERSED" || receipt.netPoints <= 0) {
    const err = new Error("This Proof Receipt has already been reversed.");
    err.statusCode = 409;
    throw err;
  }

  const originalEvent = await ScoreEvent.findOne({
    proofReceipt: receipt._id,
    entryType: "AWARD",
  });

  const amountToReverse = receipt.netPoints;
  const dayKey = new Date().toISOString().slice(0, 10);
  let reversalEvent = null;
  let updatedReceipt = null;

  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      const [rev] = await ScoreEvent.create(
        [
          {
            user: receipt.contributor,
            project: receipt.project,
            task: receipt.task,
            proofReceipt: receipt._id,
            entryType: "REVERSAL",
            reversalOf: originalEvent?._id || null,
            proofLevel: receipt.proofLevel,
            points: -amountToReverse,
            reason: `Reversal: ${reason}`,
            category: originalEvent?.category || "task",
            dayKey,
            verifiedBy: actor._id,
          },
        ],
        { session }
      );
      reversalEvent = rev;

      updatedReceipt = await ProofReceipt.findByIdAndUpdate(
        receipt._id,
        {
          $set: {
            status: "REVERSED",
            reversedPoints: receipt.awardedPoints,
            netPoints: 0,
            reversalReason: String(reason).trim().slice(0, 500),
          },
        },
        { returnDocument: "after", session }
      );

      await User.findByIdAndUpdate(
        receipt.contributor,
        { $inc: { reputation: -amountToReverse } },
        { session }
      );
    });

    return { receipt: updatedReceipt, reversalEvent };
  } finally {
    await session.endSession();
  }
}

async function tombstoneProofForDeletedUser(userId) {
  await Promise.all([
    ProofReceipt.updateMany(
      { contributor: userId },
      { $set: { contributorDeleted: true } }
    ),
    ProofReceipt.updateMany(
      { reviewer: userId },
      { $set: { reviewerDeleted: true, reviewer: null } }
    ),
  ]);
}

async function tombstoneProofForDeletedProject(projectId) {
  await ProofReceipt.updateMany(
    { project: projectId },
    { $set: { projectDeleted: true } }
  );
}

module.exports = {
  PROOF_LEVEL_DEFINITIONS,
  buildLineDiff,
  classifyProofLevel,
  mintTaskProofReceipt,
  reverseProofReceipt,
  tombstoneProofForDeletedUser,
  tombstoneProofForDeletedProject,
};
