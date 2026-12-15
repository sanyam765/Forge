const crypto = require("crypto");
const mongoose = require("mongoose");
const User = require("../models/user.model");
const { ProofReceipt, ScoreEvent } = require("../models/ledger.model");
const { buildLineDiff } = require("../services/proof.service");

const STARTER_CHALLENGES = [
  {
    key: "idempotent-retry-guard",
    title: "Idempotent Request Guard",
    difficulty: "medium",
    points: 15,
    language: "javascript",
    description:
      "Implement guard(key, seenSet) so repeated webhook/request deliveries with the same idempotency key never execute side effects twice.",
    acceptanceCriteria: [
      "Returns true on first occurrence and records key in seenSet",
      "Returns false for duplicate keys without mutating prior state",
      "Rejects empty/non-string keys safely",
    ],
    requiredSymbols: ["guard"],
    starterCode: `export function guard(key, seenSet) {\n  // Return true only on the first unseen non-empty key\n  return false;\n}\n`,
    clientTestsCode: `
      const seen = new Set();
      if (guard('k1', seen) !== true) throw new Error('First key should pass');
      if (guard('k1', seen) !== false) throw new Error('Duplicate key must fail');
      if (guard('', seen) !== false) throw new Error('Empty key must fail');
    `,
    explainPrompts: [
      "Why must idempotency checks happen atomically or against a unique index in production?",
      "What happens if two concurrent retries arrive before the first request finishes saving?",
    ],
  },
  {
    key: "rbac-policy-evaluator",
    title: "Least-Privilege Policy Evaluator",
    difficulty: "medium",
    points: 15,
    language: "javascript",
    description:
      "Write canPerform(role, action) for OWNER, MANAGER, MEMBER, and VIEWER roles ensuring VIEWER never mutates resources.",
    acceptanceCriteria: [
      "VIEWER only allowed read_workspace and view_analytics",
      "MEMBER allowed edit_code and submit_task, denied manage_org",
      "Unknown roles always return false",
    ],
    requiredSymbols: ["canPerform"],
    starterCode: `export function canPerform(role, action) {\n  // Implement explicit allowlist per role\n  return false;\n}\n`,
    clientTestsCode: `
      if (canPerform('VIEWER', 'edit_code') !== false) throw new Error('VIEWER cannot edit');
      if (canPerform('VIEWER', 'read_workspace') !== true) throw new Error('VIEWER can read');
      if (canPerform('OWNER', 'manage_org') !== true) throw new Error('OWNER manages org');
    `,
    explainPrompts: [
      "Why is a default-deny allowlist safer than checking negative exclusions per endpoint?",
      "How does separating project membership from account type prevent privilege leaks?",
    ],
  },
  {
    key: "diff-line-summarizer",
    title: "Line Diff Addition/Deletion Counter",
    difficulty: "easy",
    points: 10,
    language: "javascript",
    description:
      "Implement summarizeDiff(beforeText, afterText) returning { additions, deletions } line counts.",
    acceptanceCriteria: [
      "Identical strings return { additions: 0, deletions: 0 }",
      "Modified lines increment both additions and deletions cleanly",
    ],
    requiredSymbols: ["summarizeDiff"],
    starterCode: `export function summarizeDiff(beforeText, afterText) {\n  return { additions: 0, deletions: 0 };\n}\n`,
    clientTestsCode: `
      const same = summarizeDiff('a\\nb', 'a\\nb');
      if (same.additions !== 0 || same.deletions !== 0) throw new Error('Identical failed');
      const changed = summarizeDiff('a\\nb', 'a\\nc');
      if (changed.additions < 1 || changed.deletions < 1) throw new Error('Diff failed');
    `,
    explainPrompts: [
      "How do you handle CRLF vs LF line endings cleanly so line diffs stay deterministic?",
      "Why is capping diff snapshots important when storing proof receipts?",
    ],
  },
];

// GET /api/challenges - List starter challenges + completion status for current user
const listStarterChallenges = async (req, res, next) => {
  try {
    const completedSet = new Set(req.user?.completedChallenges || []);
    const challenges = STARTER_CHALLENGES.map((c) => ({
      ...c,
      completed: completedSet.has(c.key),
    }));
    res.json({ success: true, challenges });
  } catch (error) {
    next(error);
  }
};

// POST /api/challenges/:key/submit - Verify starter challenge & mint first Proof Receipt (no server code eval)
const submitStarterChallenge = async (req, res, next) => {
  try {
    const challenge = STARTER_CHALLENGES.find((c) => c.key === req.params.key);
    if (!challenge) {
      const err = new Error("Starter challenge not found.");
      err.statusCode = 404;
      return next(err);
    }

    const existing = await ProofReceipt.findOne({
      challengeKey: challenge.key,
      contributor: req.user._id,
    });
    if (existing) {
      return res.status(200).json({
        success: true,
        alreadyCompleted: true,
        proofReceipt: existing,
        message: "Challenge already verified — existing Proof Receipt preserved.",
      });
    }

    const code = typeof req.body?.code === "string" ? req.body.code : "";
    if (code.trim().length < 25 || code.trim() === challenge.starterCode.trim()) {
      const err = new Error("Submit a complete implementation before requesting verification.");
      err.statusCode = 400;
      return next(err);
    }

    for (const sym of challenge.requiredSymbols) {
      if (!code.includes(sym)) {
        const err = new Error(`Implementation must define required symbol '${sym}'.`);
        err.statusCode = 400;
        return next(err);
      }
    }

    const report = req.body?.clientTestReport || {};
    if (!report.passed) {
      const err = new Error("Run and pass all challenge test checks before submitting.");
      err.statusCode = 400;
      return next(err);
    }

    const explainAnswers = Array.isArray(req.body?.explainAnswers) ? req.body.explainAnswers : [];
    const validAnswers = explainAnswers.filter(
      (a) => typeof a?.answer === "string" && a.answer.trim().length >= 10
    );
    if (validAnswers.length < 2) {
      const err = new Error("Answer at least 2 reflection questions (10+ characters each).");
      err.statusCode = 400;
      return next(err);
    }

    const diffPayload = buildLineDiff(challenge.starterCode, code, `${challenge.key}.js`);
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
              challengeKey: challenge.key,
              task: null,
              project: null,
              contributor: req.user._id,
              reviewer: null,
              taskTitle: `Starter Challenge: ${challenge.title}`,
              projectTitle: "Forge Starter Verification",
              contributorName: req.user.name,
              reviewerName: "Forge Challenge Verifier",
              acceptanceCriteria: challenge.acceptanceCriteria,
              diffText: diffPayload.diffText,
              diffStats: diffPayload.diffStats,
              testResult: {
                status: "PASSED",
                summary: String(report.summary || "All deterministic assertions passed").slice(0, 300),
                checkName: `Starter Suite (${challenge.key})`,
              },
              rubricFeedback: "Static contract + client test runner assertions + explanation verified.",
              contributorExplanation: validAnswers.map((a) => a.answer.trim()).join(" | ").slice(0, 600),
              explainAnswers: validAnswers.map((a) => ({
                prompt: String(a.prompt || "").slice(0, 300),
                answer: a.answer.trim().slice(0, 1000),
              })),
              aiUsed: Boolean(req.body?.aiUsed),
              aiDisclosure: typeof req.body?.aiDisclosure === "string" ? req.body.aiDisclosure.trim().slice(0, 400) : "",
              proofLevel: "INDEPENDENTLY_VERIFIED",
              awardedPoints: challenge.points,
              reversedPoints: 0,
              netPoints: challenge.points,
              diminishingFactor: 1,
              pairApprovalIndex: 1,
              reciprocalFlagged: false,
              status: "ACTIVE",
            },
          ],
          { session }
        );

        await ScoreEvent.create(
          [
            {
              user: req.user._id,
              project: null,
              task: null,
              proofReceipt: receipt._id,
              entryType: "AWARD",
              proofLevel: "INDEPENDENTLY_VERIFIED",
              points: challenge.points,
              reason: `Completed starter challenge: ${challenge.title}`,
              category: "challenge",
              dayKey,
            },
          ],
          { session }
        );

        await User.findByIdAndUpdate(
          req.user._id,
          {
            $inc: { reputation: challenge.points },
            $addToSet: { completedChallenges: challenge.key },
          },
          { session }
        );

        createdReceipt = receipt;
      });
    } finally {
      await session.endSession();
    }

    res.status(201).json({
      success: true,
      alreadyCompleted: false,
      proofReceipt: createdReceipt,
    });
  } catch (error) {
    if (error.code === 11000) {
      const existing = await ProofReceipt.findOne({
        challengeKey: req.params.key,
        contributor: req.user._id,
      });
      if (existing) {
        return res.status(200).json({
          success: true,
          alreadyCompleted: true,
          proofReceipt: existing,
        });
      }
    }
    next(error);
  }
};

module.exports = {
  STARTER_CHALLENGES,
  listStarterChallenges,
  submitStarterChallenge,
};
