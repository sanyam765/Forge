const mongoose = require("mongoose");
const crypto = require("crypto");
const User = require("../models/user.model");
const Project = require("../models/project.model");
const Team = require("../models/team.model");
const { OrgMembership } = require("../models/organization.model");
const {
  ProofReceipt,
  ScoreEvent,
  DisputeAppeal,
} = require("../models/ledger.model");
const { can } = require("../utils/rbac");
const {
  PROOF_LEVEL_DEFINITIONS,
  reverseProofReceipt,
} = require("../services/proof.service");
const { emitToAdmin, emitToUsers } = require("../utils/realtime");

// GET /api/proof/definitions - Formal proof level specifications
const getProofDefinitions = (_req, res) => {
  res.json({ success: true, levels: PROOF_LEVEL_DEFINITIONS });
};

// GET /api/proof/receipts/:id - Fetch single Proof Receipt by ID or receiptCode
const getProofReceipt = async (req, res, next) => {
  try {
    const param = String(req.params.id || "").trim();
    const query = mongoose.isValidObjectId(param) ? { _id: param } : { receiptCode: param };
    const receipt = await ProofReceipt.findOne(query)
      .populate("contributor", "name college skills")
      .populate("reviewer", "name college");

    if (!receipt) {
      const err = new Error("Proof Receipt not found.");
      err.statusCode = 404;
      return next(err);
    }

    const ledgerEntries = await ScoreEvent.find({ proofReceipt: receipt._id }).sort({ createdAt: 1 });
    res.json({ success: true, receipt, ledgerEntries });
  } catch (error) {
    next(error);
  }
};

// GET /api/proof/user/:userId - Proof ledger & receipts for a contributor
const getUserProofHistory = async (req, res, next) => {
  try {
    const targetUserId = req.params.userId;
    const [receipts, ledgerEvents] = await Promise.all([
      ProofReceipt.find({ contributor: targetUserId }).sort({ createdAt: -1 }).limit(100),
      ScoreEvent.find({ user: targetUserId }).sort({ createdAt: -1 }).limit(200),
    ]);

    const summaryByLevel = {
      PEER_REVIEWED: 0,
      MACHINE_CHECKED: 0,
      INDEPENDENTLY_VERIFIED: 0,
    };
    let netTotal = 0;
    for (const r of receipts) {
      if (r.status !== "REVERSED") {
        summaryByLevel[r.proofLevel] = (summaryByLevel[r.proofLevel] || 0) + (r.netPoints || 0);
      }
      netTotal += r.netPoints || 0;
    }

    res.json({
      success: true,
      netTotal,
      summaryByLevel,
      receipts,
      ledgerEvents,
    });
  } catch (error) {
    next(error);
  }
};

// POST /api/proof/receipts/:id/reverse - Append reversal entry (Lead / Org Owner / Admin)
const reverseReceiptController = async (req, res, next) => {
  try {
    const existing = await ProofReceipt.findById(req.params.id);
    if (!existing) {
      const err = new Error("Proof Receipt not found.");
      err.statusCode = 404;
      return next(err);
    }

    const [project, team] = await Promise.all([
      existing.project ? Project.findById(existing.project) : Promise.resolve(null),
      existing.project ? Team.findOne({ project: existing.project }) : Promise.resolve(null),
    ]);
    let orgMembership = null;
    if (project?.organization) {
      orgMembership = await OrgMembership.findOne({
        organization: project.organization,
        user: req.user._id,
      });
    }

    if (!can(req.user, "review_task", { project, team, orgMembership })) {
      const err = new Error("Only the Project Lead, Org Manager/Owner, or Admin can reverse a proof receipt.");
      err.statusCode = 403;
      return next(err);
    }

    const reason =
      typeof req.body?.reason === "string" && req.body.reason.trim()
        ? req.body.reason.trim()
        : "Reversed after audit";

    const result = await reverseProofReceipt({
      receiptId: req.params.id,
      actor: req.user,
      reason,
    });

    emitToUsers(req, [existing.contributor], "tasks", { action: "proof-reversed", receiptId: existing._id });
    res.json({ success: true, ...result });
  } catch (error) {
    next(error);
  }
};

// POST /api/proof/disputes - Contributor files a dispute / appeal
const createDispute = async (req, res, next) => {
  try {
    const { proofReceiptId, taskId, projectId, reason, evidence } = req.body;
    let targetProjectId = projectId || null;

    if (proofReceiptId) {
      const receipt = await ProofReceipt.findById(proofReceiptId);
      if (!receipt) {
        const err = new Error("Proof Receipt not found.");
        err.statusCode = 404;
        return next(err);
      }
      if (String(receipt.contributor) !== String(req.user._id) && req.user.role !== "admin") {
        const err = new Error("Only the contributor on this Proof Receipt can dispute it.");
        err.statusCode = 403;
        return next(err);
      }
      targetProjectId = receipt.project || targetProjectId;
      await ProofReceipt.updateOne({ _id: receipt._id }, { $set: { status: "DISPUTED" } });
    }

    const dispute = await DisputeAppeal.create({
      proofReceipt: proofReceiptId || null,
      task: taskId || null,
      project: targetProjectId,
      appellant: req.user._id,
      reason: String(reason).trim(),
      evidence: typeof evidence === "string" ? evidence.trim() : "",
      status: "OPEN",
    });

    emitToAdmin(req, "reports", { action: "dispute-opened", disputeId: dispute._id });
    res.status(201).json({ success: true, dispute });
  } catch (error) {
    next(error);
  }
};

// GET /api/proof/disputes - View own disputes or all disputes (admin)
const listDisputes = async (req, res, next) => {
  try {
    const filter = req.user.role === "admin" ? {} : { appellant: req.user._id };
    const disputes = await DisputeAppeal.find(filter)
      .populate("appellant", "name email")
      .populate("proofReceipt", "receiptCode taskTitle proofLevel status")
      .sort({ createdAt: -1 })
      .limit(50);

    res.json({ success: true, disputes });
  } catch (error) {
    next(error);
  }
};

// PUT /api/proof/disputes/:id/resolve - Admin resolves dispute
const resolveDispute = async (req, res, next) => {
  try {
    if (req.user.role !== "admin") {
      const err = new Error("Only Platform Admins can resolve proof disputes.");
      err.statusCode = 403;
      return next(err);
    }
    const { decision, resolutionNote } = req.body;
    if (!["UPHELD", "DISMISSED"].includes(decision)) {
      const err = new Error("Decision must be UPHELD or DISMISSED.");
      err.statusCode = 400;
      return next(err);
    }

    const dispute = await DisputeAppeal.findByIdAndUpdate(
      req.params.id,
      {
        $set: {
          status: decision,
          resolutionNote: typeof resolutionNote === "string" ? resolutionNote.trim() : "",
          resolvedBy: req.user._id,
          resolvedAt: new Date(),
        },
      },
      { returnDocument: "after" }
    );
    if (!dispute) {
      const err = new Error("Dispute not found.");
      err.statusCode = 404;
      return next(err);
    }

    if (dispute.proofReceipt && decision === "DISMISSED") {
      await ProofReceipt.updateOne(
        { _id: dispute.proofReceipt, status: "DISPUTED" },
        { $set: { status: "ACTIVE" } }
      );
    }

    emitToUsers(req, [dispute.appellant], "notifications", { action: "dispute-resolved" });
    res.json({ success: true, dispute });
  } catch (error) {
    next(error);
  }
};

// GET /api/proof/reciprocal-flags - Admin audit queue of flagged reciprocal pairs
const getReciprocalFlags = async (req, res, next) => {
  try {
    if (req.user.role !== "admin") {
      const err = new Error("Admin access required.");
      err.statusCode = 403;
      return next(err);
    }
    const flagged = await ProofReceipt.find({ reciprocalFlagged: true })
      .sort({ createdAt: -1 })
      .limit(50);
    res.json({ success: true, flagged });
  } catch (error) {
    next(error);
  }
};

// POST /api/proof/profile/share - Enable/create shareable public proof profile slug
const shareProofProfile = async (req, res, next) => {
  try {
    const user = await User.findById(req.user._id);
    if (!user) {
      const err = new Error("User not found.");
      err.statusCode = 404;
      return next(err);
    }

    if (!user.proofProfileToken || !user.proofProfileEnabled || req.body?.rotate) {
      user.proofProfileToken = crypto.randomBytes(8).toString("hex");
      user.proofProfileEnabled = true;
      await user.save();
    }

    res.json({
      success: true,
      slug: user.proofProfileToken,
      shareUrl: `/verify/profile/${user.proofProfileToken}`,
    });
  } catch (error) {
    next(error);
  }
};

// POST /api/proof/profile/revoke - Revoke shareable proof profile link immediately
const revokeProofProfile = async (req, res, next) => {
  try {
    await User.findByIdAndUpdate(req.user._id, {
      $set: { proofProfileEnabled: false, proofProfileToken: null },
    });
    res.json({ success: true, revoked: true });
  } catch (error) {
    next(error);
  }
};

// GET /api/proof/public/:slug - Public verifiable proof profile
const getPublicProofProfile = async (req, res, next) => {
  try {
    const slug = String(req.params.slug || "").trim();
    if (!slug) {
      const err = new Error("Profile link not found.");
      err.statusCode = 404;
      return next(err);
    }

    const user = await User.findOne({
      proofProfileToken: slug,
      proofProfileEnabled: true,
    }).select("name college skills bio reputation createdAt proofProfileToken");

    if (!user) {
      const err = new Error("This Proof Profile link has expired or been revoked.");
      err.statusCode = 404;
      return next(err);
    }

    const receipts = await ProofReceipt.find({
      contributor: user._id,
      status: { $ne: "REVERSED" },
    })
      .sort({ createdAt: -1 })
      .limit(100);

    const summaryByLevel = {
      PEER_REVIEWED: 0,
      MACHINE_CHECKED: 0,
      INDEPENDENTLY_VERIFIED: 0,
    };
    let netTotal = 0;
    for (const r of receipts) {
      summaryByLevel[r.proofLevel] = (summaryByLevel[r.proofLevel] || 0) + (r.netPoints || 0);
      netTotal += r.netPoints || 0;
    }

    res.json({
      success: true,
      profile: {
        _id: user._id,
        name: user.name,
        college: user.college,
        skills: user.skills || [],
        bio: user.bio || "",
        netProofScore: netTotal,
        summaryByLevel,
        receiptsCount: receipts.length,
      },
      receipts,
    });
  } catch (error) {
    next(error);
  }
};

// GET /api/proof/verify/:receiptCode - Public verification check for a single Proof Receipt
const verifyReceiptByCode = async (req, res, next) => {
  try {
    const receiptCode = String(req.params.receiptCode || "").trim();
    const receipt = await ProofReceipt.findOne({ receiptCode })
      .populate("contributor", "name college")
      .populate("reviewer", "name");

    if (!receipt) {
      return res.status(404).json({
        success: false,
        verified: false,
        message: "Proof Receipt code not found.",
      });
    }

    res.json({
      success: true,
      verified: receipt.status === "ACTIVE",
      status: receipt.status,
      receipt,
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  getProofDefinitions,
  getProofReceipt,
  getUserProofHistory,
  reverseReceiptController,
  createDispute,
  listDisputes,
  resolveDispute,
  getReciprocalFlags,
  shareProofProfile,
  revokeProofProfile,
  getPublicProofProfile,
  verifyReceiptByCode,
};
