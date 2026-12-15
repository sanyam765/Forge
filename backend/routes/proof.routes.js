const express = require("express");
const router = express.Router();
const { authMiddleware } = require("../middleware/auth.middleware");
const { sensitiveWriteLimiter } = require("../middleware/rateLimit.middleware");
const { validateObjectIdParams, validateBody } = require("../middleware/validate.middleware");
const {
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
} = require("../controllers/proof.controller");

const reverseSchema = validateBody({
  reason: { type: "string", required: true, trim: true, minLength: 5, maxLength: 500 },
});

const disputeCreateSchema = validateBody({
  proofReceiptId: { type: "objectId" },
  taskId: { type: "objectId" },
  projectId: { type: "objectId" },
  reason: { type: "string", required: true, trim: true, minLength: 5, maxLength: 1200 },
  evidence: { type: "string", trim: true, maxLength: 1200 },
});

const disputeResolveSchema = validateBody({
  decision: { type: "string", required: true, enum: ["UPHELD", "DISMISSED"] },
  resolutionNote: { type: "string", trim: true, maxLength: 800 },
});

router.get("/definitions", getProofDefinitions);
router.get("/public/:slug", getPublicProofProfile);
router.get("/verify/:receiptCode", verifyReceiptByCode);
router.post("/profile/share", authMiddleware, sensitiveWriteLimiter, shareProofProfile);
router.post("/profile/revoke", authMiddleware, sensitiveWriteLimiter, revokeProofProfile);
router.get("/receipts/:id", getProofReceipt);
router.post(
  "/receipts/:id/reverse",
  authMiddleware,
  sensitiveWriteLimiter,
  validateObjectIdParams("id"),
  reverseSchema,
  reverseReceiptController
);
router.get("/user/:userId", authMiddleware, validateObjectIdParams("userId"), getUserProofHistory);
router.get("/disputes", authMiddleware, listDisputes);
router.post("/disputes", authMiddleware, sensitiveWriteLimiter, disputeCreateSchema, createDispute);
router.put(
  "/disputes/:id/resolve",
  authMiddleware,
  sensitiveWriteLimiter,
  validateObjectIdParams("id"),
  disputeResolveSchema,
  resolveDispute
);
router.get("/reciprocal-flags", authMiddleware, getReciprocalFlags);

module.exports = router;
