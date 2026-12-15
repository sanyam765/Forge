# Forge — Evidence-Backed Collaborative Engineering & Hiring Platform

Forge turns real team collaboration into a verifiable, append-only work history. Every reputation point traces to a concrete **Proof Receipt** capturing acceptance criteria, code diff, CI/test outcome, reviewer sign-off, and contributor understanding.

---

## Architecture Diagram

```mermaid
flowchart LR
  UI["React 19 + Vite + CSS Modules + Monaco"]
  WS["Browser Worker Sandbox (Starter Challenges)"]
  API["Express 5 REST API"]
  SIO["Socket.IO + Server Yjs CRDT"]
  RBAC["Single Policy Layer (rbac.js)"]
  PROOF["Proof Engine + Append-Only Ledger"]
  GH["GitHub Webhooks (HMAC-SHA256) + PR Check Reader"]
  MAIL["Nodemailer SMTP / Dev Outbox"]
  DB["MongoDB (forge_dev / forge_test / forge_prod)"]

  UI -->|HTTPS + JWT + Idempotency-Key| API
  UI -->|WebSocket + JWT| SIO
  UI --> WS
  API --> RBAC
  SIO --> RBAC
  RBAC --> DB
  API --> PROOF
  PROOF --> DB
  SIO -->|Persist Y.Doc state| DB
  GH -->|Signed check_run / pull_request| API
  API --> MAIL
```

---

## Core Guarantees

### 1. Security & Environment Separation
- **Database isolation:** `NODE_ENV` separates `forge_dev`, `forge_test`, and `forge_prod` (`backend/config/db.js`).
- **Seed lockdown:** `/api/seed` is never mounted when `NODE_ENV=production` (`404`) and requires an Admin JWT or `DEV_SEED_SECRET` in non-production.
- **Socket authorization & eviction:** Every Socket.IO event (`join-project`, `send-message`, `typing`, `editor:*`) re-checks live membership and `tokenVersion`, validates `targetSocketId` belongs to the target room, and evicts sockets immediately when a member or project is removed.
- **Auth hardening:** Email verification (`verify-email`), password reset rotating `tokenVersion`, Admin RFC 6238 TOTP MFA, strict schema validation (`validate.middleware.js`), broad route rate limiting, and zero client-controlled privilege fields.

### 2. One Identity & Single RBAC Policy
- Unified `/api/auth/register` and `/api/auth/login` with no account-type portals.
- Permissions derive exclusively from `Platform Admin`, `OrgMembership` (`OWNER`, `MANAGER`, `MEMBER`, `VIEWER`), and `Project`/`Team` membership (`creator`, `LEAD`, `MEMBER`), enforced through `can(user, action, context)` in `backend/utils/rbac.js`.

### 3. Proof Engine & Receipts
- **Append-only ledger:** `ScoreEvent` entries (`AWARD`, `REVERSAL`) are idempotent per `(task, contributor)` or `(challengeKey, contributor)`. Corrections append negative `REVERSAL` rows without mutating history.
- **Proof Levels:**
  - `PEER_REVIEWED`: Signed off by a distinct reviewer with rubric feedback.
  - `MACHINE_CHECKED`: Peer-reviewed plus passing CI check or test report attached to snapshot/PR diff.
  - `INDEPENDENTLY_VERIFIED`: Machine-checked plus independent challenge suite or non-reciprocal verified external attestation.
- **Anti-collusion:** Self-approval is blocked (`403`); points halve after every 3 approvals between the same `(reviewer, contributor)` pair (`1x -> 0.5x -> 0.25x`); reciprocal pairs (`A <-> B`) are automatically flagged for Admin moderation.
- **Deletion safety:** Deleting a user or project tombstones references while preserving all surviving contributors' `ProofReceipt` and ledger records.

### 4. Real Workflow & Hiring
- **Never execute user code on the API server:** Starter challenges run assertions inside an isolated browser Web Worker; the backend performs static contract checks and Explain Your Diff verification only.
- **Explain Your Diff:** 2–3 diff-aware prompts + optional AI usage disclosure per submission.
- **Shareable & Revocable Proof:** `/verify/profile/:slug` and `/verify/:receiptCode` let reviewers inspect receipts publicly until revoked.
- **Transparent Hiring & Trials:** Applicants see passed/failed gate checks before applying, and trial offers state scope, duration, and `PAID`/`UNPAID` terms before confirmation.

---

## Threat Model

| Asset / Surface | Threat | Mitigation | Residual Risk / Operational Control |
| --- | --- | --- | --- |
| Proof Reputation & Receipts | Collusion rings, reciprocal point farming, self-approval, duplicate credit | Server blocks `reviewer === contributor`, unique `(task, contributor)` partial index, pairwise `2^-n` decay every 3 approvals, reciprocal pair admin flags | Independent external verification still depends on repo CI/team review integrity; admin audit queue monitors reciprocal alerts |
| API & Untrusted Code Execution | RCE via user-submitted code on backend | Zero `eval`/`new Function`/`vm`/`child_process` in API server; starter challenge checks run strictly in browser Web Worker | Browser sandbox protects server host; malicious browser code only affects the user's own tab |
| WebSocket Collaboration | Ex-member lingering in `project:` room or cross-room `targetSocketId` spoofing | Per-event membership & `tokenVersion` check, `io.sockets.adapter.rooms` target check, synchronous `evictUserFromProject` | Multi-node scaling in future requires Socket.IO Redis adapter for cross-instance eviction |
| GitHub Webhooks & PR Links | Spoofed CI pass payloads | `crypto.timingSafeEqual` over raw wire body HMAC-SHA256 (`GITHUB_WEBHOOK_SECRET`), `api.github.com` strict URL allowlist | Requires configuring `GITHUB_WEBHOOK_SECRET` and `GITHUB_TOKEN` in production env |
| Authentication & Admin Powers | Unverified accounts, stolen old JWTs, admin takeover | Mandatory email verification, `tokenVersion` rotation on password reset/change, RFC 6238 TOTP MFA (`purpose: "admin-mfa"` tokens blocked from general APIs) | Dev convenience `/api/auth/dev-outbox` must stay disabled by setting `NODE_ENV=production` |

---

## Running Locally & Verification

### Backend
```bash
cd backend
npm install
npm run dev
```

Run automated suites (`NODE_ENV=test`, isolated `forge_test` DB):
```bash
cd backend
npm run test:security
npm run test:identity
npm run test:proof
npm run test:workflow
npm run test:hiring
npm run test:e2e
```

### Frontend
```bash
cd frontend
npm install
npm run lint
npm run typecheck
npm run build
npm run dev
```
