# Forge System Design Viva Q&A (65 Project-Specific Questions)

> **Risk Legend:**
> - **Easy**: Core design you implemented cleanly and can explain directly.
> - **Tricky**: Requires connecting two files/layers or explaining a nuanced trade-off.
> - **Danger**: Touches an honest weakness, bug, or scaling limit in the current codebase — acknowledge it cleanly and state the exact fix.

---

## Group 1: Requirements & Product Scope (Q1–Q7)

### Q1. What core problem does Forge solve compared to GitHub Issues + Slack? `[Easy]`
- **Model Answer:** Generic tools track activity, not *verifiable trust*. Forge binds team formation (`Application` + `hiringGate`), task execution (`Task` + Monaco/Yjs + GitHub PR/CI), and an immutable `ProofReceipt` ledger (`backend/models/ledger.model.js`) so startups can verify why a candidate's score is trustworthy in one click (`/verify/:receiptCode`).
- **Follow-up:** How is a candidate's score protected from inflation by friends?
- **Risk:** Easy

### Q2. Why did you remove separate Citizen, Leader, and Startup login portals? `[Easy]`
- **Model Answer:** In Phase 2 we moved to one unified account model (`/api/auth/register`, `/api/auth/login`) where permissions come from project/team/org context via `can(user, action, context)` in `backend/utils/rbac.js`, because one real developer can contribute on one project while leading or hiring on another.
- **Follow-up:** Do any legacy fields from the old portal model still exist in MongoDB? *(Yes, `accountType` in `user.model.js` and `project.model.js` — explain why it is no longer used for access control.)*
- **Risk:** Easy

### Q3. How do startups enforce hiring criteria without blocking all newcomers? `[Easy]`
- **Model Answer:** Projects embed a `hiringGate` (`backend/models/project.model.js:47-65`) evaluated server-side by `computeCandidateReadiness()` (`backend/utils/hiringBlueprints.js`). If `strictMode` is `false`, `BELOW_GATE` candidates still submit with visible `failedReasons` and `gateChecks`; if `strictMode` is `true`, `applyToProject` rejects `403` with exact unmet criteria.
- **Follow-up:** How does a brand-new user earn their first proof? *(Starter Challenges in `challenge.routes.js` & `ChallengesPage.jsx`.)*
- **Risk:** Easy

### Q4. How does the hiring gate filter proof quality? `[Easy]`
- **Model Answer:** Projects configure `allowedProofLevels` (`PEER_REVIEWED`, `MACHINE_CHECKED`, `INDEPENDENTLY_VERIFIED`). In `applyToProject` (`application.controller.js:97-102`), `loadCitizenProofSnapshot(req.user, allowedLevels)` counts only matching receipts.
- **Follow-up:** What prevents a user from submitting a challenge after applying? *(The snapshot is frozen into `Application.proofSnapshot` at apply time.)*
- **Risk:** Easy

### Q5. Why require trial terms (`scope`, `durationDays`, `PAID`/`UNPAID`)? `[Easy]`
- **Model Answer:** Accepted contributors join as `TRIAL` members (`team.model.js:19-33`). Storing explicit `trialTerms` on `Project`, `Application`, and `Team` plus supporting two-step `trial_offered` -> `PUT /api/applications/:id/respond-trial` prevents bait-and-switch expectations.
- **Follow-up:** What happens when a trial expires? *(Honest answer: there is no automated trial-expiry cron job yet — a Lead manually confirms `ACTIVE` or extends via `manageTrialMember`.)*
- **Risk:** Tricky

### Q6. Why add "Explain your diff" + AI disclosure instead of banning AI? `[Easy]`
- **Model Answer:** Real engineers use AI tools; what matters is comprehension. When moving a task to `REVIEW` (`workspace.controller.js:365-377`), `getExplainDiffQuestions` extracts code symbols into 2–3 prompts, enforces >=10-char answers when provided/required, and stores `aiUsed` + `aiDisclosure` permanently on the `ProofReceipt`.
- **Follow-up:** Are "Explain your diff" answers always mandatory in the Kanban UI right now?
- **Risk:** Tricky

### Q7. Notice your original spec asked about `reports` moderation — does report status work end-to-end? `[Danger]`
- **Model Answer:** Partially — there is a real enum mismatch we spotted in review: `admin.routes.js:17` validates `status` against `["pending", "resolved", "dismissed"]`, whereas `report.model.js:29` defines `["pending", "reviewed", "dismissed"]`. Updating `status: "resolved"` hits a Mongoose `ValidationError` (`400`)! Aligning both enums fixes it immediately.
- **Follow-up:** Does `Report` have an index on `status`? *(No, missing.)*
- **Risk:** Danger

---

## Group 2: Schema & Data Modeling (Q8–Q16)

### Q8. Why MongoDB instead of PostgreSQL for Forge? `[Tricky]`
- **Model Answer:** Forge combines document-heavy payloads (`hiringGate`, `gateChecks`, `proofSnapshot`, `FileNode.comments`, binary `YjsDocState`) with embedded bounded rosters (`Team.members`, capped `2–400`). We compensated for lack of foreign keys with replica-set transactions, partial unique indexes, and tombstoning.
- **Follow-up:** Which part of Forge *would* be easier in PostgreSQL? *(Strong relational constraints on `ScoreEvent` + `User.reputation`, joins across `Project`/`Team`/`Application`, and SQL migrations.)*
- **Risk:** Tricky

### Q9. How do you prevent duplicate join requests from the same user to the same project? `[Easy]`
- **Model Answer:** Two layers: `Application.findOne({ project, applicant })` in `applyToProject` (`application.controller.js:87-90`) plus a DB-level unique compound index `applicationSchema.index({ project: 1, applicant: 1 }, { unique: true })` (`application.model.js:118`). Duplicate concurrent inserts return `11000` mapped to HTTP `409` in `error.middleware.js:15-18`.
- **Follow-up:** Can a rejected applicant re-apply? *(Yes — line 146 resets `existingApp` to `pending` and bumps `version`.)*
- **Risk:** Easy

### Q10. Wait — look at `applyToProject` line 135–150 (`application.controller.js`). What if `existingApp.status` is `trial_offered` and the user hits `POST /api/applications`? `[Danger]`
- **Model Answer:** Good catch: lines 136–145 only guard `status === "pending"` and `status === "accepted"`. If status is `"trial_offered"`, re-calling `POST /api/applications` falls through to line 147 and resets it back to `"pending"`. We should block `"trial_offered"` with `409` just like `"pending"`.
- **Follow-up:** What happens after a member is removed (`removeTeamMember`)? *(`team.controller.js:186-189` deletes their `accepted` `Application`, allowing a future fresh application.)*
- **Risk:** Danger

### Q11. Why embed `members[]` inside `Team` instead of a separate `TeamMembers` collection? `[Tricky]`
- **Model Answer:** `validateTeamSize` caps teams at `2–400` members (`rbac.js:5`), well under MongoDB's 16 MB BSON limit, and every workspace view reads the entire team roster at once (`getTeamByProject`). However, querying "all my teams" (`getMyTeams` in `team.controller.js:32`) scans `members.user` and currently lacks a multikey index on `{"members.user": 1}`.
- **Follow-up:** When would you split `TeamMember` into its own collection? *(If teams grew >1,000 members or members needed independent pagination/high-frequency writes.)*
- **Risk:** Tricky

### Q12. Why keep both `Project.memberCount` AND `Team.members.length`? Isn't that denormalized duplication? `[Tricky]`
- **Model Answer:** Yes, intentionally — `acceptApplication` needs an atomic single-document conditional update (`$expr: { $lt: ["$memberCount", "$maxTeamSize"] }`) inside the transaction (`application.controller.js:395-402`). The trade-off is drift risk if any code mutates `Team.members` without updating `Project.memberCount`. Right now `getProjects` reads `memberCount` (`project.controller.js:246`), while `getProjectById` reads `team.members.length` (`project.controller.js:286`)!
- **Follow-up:** How do you keep both synchronized? *(Wrap every team mutation in a transaction as done in `removeTeamMember` and `acceptApplication`.)*
- **Risk:** Tricky

### Q13. Explain the partial unique indexes in `ledger.model.js`. Why not normal unique indexes? `[Tricky]`
- **Model Answer:** Both `ScoreEvent` and `ProofReceipt` support *either* a project `task` OR a standalone `challengeKey` (for Starter Challenges, where `task` is `null`), plus multiple `REVERSAL` rows per task. A plain unique index on `{ task: 1, user: 1 }` would collide on `null`. Using `partialFilterExpression: { task: { $type: "objectId" }, entryType: "AWARD" }` (`ledger.model.js:38-44`) allows unlimited `REVERSAL`s and `null`-task challenge rows while strictly guaranteeing at most 1 `AWARD` per `(task, user)`.
- **Follow-up:** How is duplicate challenge credit prevented? *(Second partial unique index `{ challengeKey: 1, contributor: 1 }` where `challengeKey` is string.)*
- **Risk:** Easy

### Q14. What happens if a User or Project is deleted after earning Proof Receipts? `[Tricky]`
- **Model Answer:** `ProofReceipt` denormalizes `taskTitle`, `projectTitle`, `contributorName`, `reviewerName`, diff, criteria, and `explainAnswers` directly into the receipt (`ledger.model.js:54-95`). Deletion calls `tombstoneProofForDeletedUser` or `tombstoneProofForDeletedProject` (`proof.service.js`), flipping `contributorDeleted`/`reviewerDeleted`/`projectDeleted = true` instead of deleting other people's receipts.
- **Follow-up:** What *does* fail on `deleteProject` concurrency-wise? *(See Workflow Q31 — `deleteProject` runs `Promise.all` without a transaction and misses `YjsDocState`.)*
- **Risk:** Tricky

### Q15. Which important indexes are currently missing from your schema? `[Danger]`
- **Model Answer:** Four main gaps: (1) `Application`: missing `{ project: 1, status: 1, readinessScore: -1 }` and `{ applicant: 1, createdAt: -1 }`; (2) `Team`: missing multikey `{ "members.user": 1 }`; (3) `Task`: missing `{ assignee: 1, column: 1 }` for Today inbox; (4) `Project`: `$text` index exists (`project.model.js:114`) but `getProjects` runs `$regex` `$or` scans instead.
- **Follow-up:** How do you check if a query uses an index in MongoDB? *(`.explain("executionStats")` looking for `IXSCAN` vs `COLLSCAN`.)*
- **Risk:** Danger

### Q16. Do you have database migration scripts? `[Danger]`
- **Model Answer:** No migration runner is implemented (`[PROPOSED]`). Schema evolution relies on Mongoose schema defaults (e.g., `version: { default: 1 }`) when documents are saved. If a strict constraint or backfill is needed (like backfilling `memberCount` across legacy projects), we would write an idempotent Node migration script before deploying schema changes.
- **Follow-up:** What happens when Mongoose creates indexes in production? *(`autoIndex` creates indexes at boot, which can lock/stress big collections unless disabled in prod and created with `background: true` / rolling builds.)*
- **Risk:** Danger

---

## Group 3: System Architecture (Q17–Q24)

### Q17. Why choose a modular monolith over microservices? `[Easy]`
- **Model Answer:** Two developers, shared MongoDB transactions across Projects/Teams/Applications/Outbox, and low launch QPS. A monolith (`backend/app.js`) avoids RPC latency, distributed sagas, and multi-service deployment overhead while still keeping domain boundaries (`routes/`, `controllers/`, `services/`, `utils/rbac.js`).
- **Follow-up:** Which part would you extract into a separate process first? *(The `OutboxEvent` poller, then the stateful Socket.IO/Yjs collaboration tier.)*
- **Risk:** Easy

### Q18. Why store `Yjs` CRDT binary state (`YjsDocState`) in addition to `FileNode.content`? `[Tricky]`
- **Model Answer:** Raw text overwrites cause last-writer-wins conflicts if two teammates edit concurrently. Yjs merges concurrent character operations deterministically as CRDT binary deltas. `yjs.service.js` hydrates a server `Y.Doc` from `YjsDocState` (falling back to `FileNode.content`), persists updates, and catches up reconnecting clients via `editor:sync-request` or `/yjs-state`.
- **Follow-up:** What happens in `yjs.service.js` under heavy typing? *(`applyServerYjsUpdate` calls `persistYjsDocNow` on every update instead of debouncing, which spikes MongoDB writes — a real optimization point.)*
- **Risk:** Tricky

### Q19. Why use TanStack Query on the frontend alongside Socket.IO? `[Easy]`
- **Model Answer:** `App.jsx` configures `QueryClient` (`retry: 1`, `refetchOnWindowFocus: false`) for caching, deduplicating HTTP reads, and optimistic rollbacks, while Socket.IO pushes invalidations (`useRealtimeSync`) and low-latency CRDT/chat streams.
- **Follow-up:** Why disable `refetchOnWindowFocus`? *(Prevents redundant refetches while switching between tabs or IDE windows when Socket.IO is already keeping state fresh.)*
- **Risk:** Easy

### Q20. Why run Starter Challenge tests in a Web Worker instead of on the Express backend? `[Easy]`
- **Model Answer:** Executing untrusted user JavaScript on the Node API server creates a critical Remote Code Execution (`RCE`) vulnerability (`eval`, `vm`, `child_process`). Running challenge test assertions inside an isolated browser `Worker` (`ChallengesPage.jsx`) keeps user code sandboxed in their own browser tab. Phase 4 test #1 explicitly asserts zero execution primitives in `backend/`.
- **Follow-up:** If the challenge runs in the browser, couldn't a user fake the API `submit` payload? *(Yes! `submitStarterChallenge` does static checks + Explain Your Diff on the backend, which we classify accurately as a client-trusted limitation unless a remote sandbox container like Firecracker/Judge0 is added later.)*
- **Risk:** Tricky

### Q21. How do health checks distinguish "process alive" from "ready for traffic"? `[Easy]`
- **Model Answer:** `GET /healthz` (`app.js:63-65`) always returns `200` with uptime (liveness probe), whereas `GET /readyz` (`app.js:67-73`) checks `mongoose.connection.readyState === 1` and returns `503` (`degraded`) if MongoDB is disconnected (readiness probe for load balancers).
- **Follow-up:** What else should `/readyz` check in production? *(Outbound SMTP/Redis health once Redis is added, or disk/memory thresholds.)*
- **Risk:** Easy

### Q22. How does the `OutboxEvent` pattern work in Forge? `[Easy]`
- **Model Answer:** Inside `acceptApplication`'s MongoDB transaction (`application.controller.js:458-468`), we write an `OutboxEvent` row (`PENDING`). After commit, `processOutboxBatch()` (`utils/outbox.js:81`) claims `PENDING` -> `PROCESSING` atomically using `findOneAndUpdate`, processes up to 25 events, writes `ScoreEvent` & `ActivityEvent` using unique sparse `sourceOutboxId` for idempotency, then marks `PROCESSED`.
- **Follow-up:** What happens if the server crashes *after* `findOneAndUpdate` sets `PROCESSING`? *(Good trap — `outbox.js` doesn't have a visibility-timeout reaper to reset stale `PROCESSING` rows back to `PENDING`.)*
- **Risk:** Tricky

### Q23. Is your controller/service layering consistent across the backend? `[Danger]`
- **Model Answer:** Honestly, `PARTIAL`. Auth, Login, Proof, Yjs, and GitHub have thin controllers + dedicated `services/`, whereas `application.controller.js` (741 lines) and `workspace.controller.js` (1265 lines) mix HTTP parsing, auth checks, DB transactions, and socket emissions directly inside controllers.
- **Follow-up:** How would you refactor them? *(Extract `application.service.js` and `task.service.js` cleanly testable without Express `req`/`res` objects.)*
- **Risk:** Danger

### Q24. Why separate `forge_dev`, `forge_test`, and `forge_prod` databases in `db.js`? `[Easy]`
- **Model Answer:** Test suites call `mongoose.connection.dropDatabase()` in `after()` cleanup (`tests/phase*.test.js`). Checking `NODE_ENV` in `backend/config/db.js:3-21` ensures tests only ever touch `forge_test`, while `/api/seed` is completely unmounted when `NODE_ENV=production` (`app.js:83`).
- **Follow-up:** What happens in production if `JWT_SECRET` isn't set? *(`db.js:28-30` fails fast on startup.)*
- **Risk:** Easy

---

## Group 4: API Design & Validation (Q25–Q30)

### Q25. Explain the `applySchema` validation mismatch bug in `application.routes.js`. `[Danger]`
- **Model Answer:** In `application.routes.js:17-25`, `applySchema` validates `preferredRole`, `portfolioLink`, `proofNote`, `experienceSummary`, whereas `applyToProject` (`application.controller.js:16-25`) reads `requestedRole`, `portfolioUrl`, `experienceLevel`, `availability`, `relevantSkills`, `screeningAnswers`. Because `rejectUnknown` defaults to `false` in `validate.middleware.js:107`, all those actual fields pass unvalidated to the controller! Fix: align `applySchema` to the real fields and enable `rejectUnknown: true`.
- **Follow-up:** Where *did* you enable `rejectUnknown: true`? *(On `updateProfileSchema` and `changePasswordSchema` in `user.routes.js:23,31`.)*
- **Risk:** Danger

### Q26. How do you protect ID parameters across Express routes? `[Easy]`
- **Model Answer:** Every route taking `:id`, `:projectId`, `:taskId`, `:fileId`, etc. runs `validateObjectIdParams(...)` (`validate.middleware.js:12-22`) calling `mongoose.isValidObjectId`, returning a clean `400` before hitting MongoDB instead of leaking `CastError` internals (with `error.middleware.js` also handling `CastError` -> `400`).
- **Follow-up:** Does Express `5` still require manual `try/catch` around `async` route handlers? *(Express 5 automatically forwards rejected async promises to `errorHandler`, though our controllers still explicitly `try/catch` + `next(err)` for consistency.)*
- **Risk:** Easy

### Q27. How does `Idempotency-Key` work on `POST /api/applications` and `PUT /accept`? `[Easy]`
- **Model Answer:** `idempotencyMiddleware()` (`backend/middleware/idempotency.middleware.js`) hashes `method + path + body` (`SHA-256`) and creates an `IdempotencyKey` (`{ key, user }` unique). A retry with the same key & body returns the cached `responseBody` & `statusCode`; same key with *different* body returns `422`; concurrent in-flight retry returns `409`. Keys auto-expire in 24h via MongoDB TTL (`expireAfterSeconds: 0`).
- **Follow-up:** What if the first request fails with a `500`? *(Line 69 deletes the `IdempotencyKey` for `>= 500` so clients can safely retry.)*
- **Risk:** Easy

### Q28. Why does `error.middleware.js` return `requestId` in JSON responses? `[Easy]`
- **Model Answer:** `logger.middlware.js` attaches a UUID (`req.requestId`) and `X-Request-Id` response header on every request, then emits structured JSON logs with duration, status, and `userId`. Returning `requestId` in `error.middleware.js:30` lets a user or support engineer correlate any client error with server logs and `errorTracker.js`.
- **Follow-up:** Are stack traces returned in production responses? *(No — `errorTracker.js:12` strips `stack` when `NODE_ENV === "production"`, and `error.middleware.js` never puts `err.stack` in HTTP JSON.)*
- **Risk:** Easy

### Q29. Look at `GET /api/teams/project/:projectId` and `GET /api/projects/:id`. Are private project teams public? `[Danger]`
- **Model Answer:** In `team.routes.js:19`, `GET /api/teams/project/:projectId` has **no `authMiddleware`**, and populates members' `"name college skills bio accountType"`. Similarly `GET /api/users/:id` is public. While emails/passwords are excluded, an evaluator might ask if internal startup team rosters should require authentication (`[PARTIAL]`).
- **Follow-up:** What *is* gated behind membership? *(Workspace tasks, files, Yjs state, project chat, analytics, and `GET /api/applications/project/:projectId`.)*
- **Risk:** Danger

### Q30. Why did `GET /api/projects` return both `total` and `totalPages` instead of cursor tokens? `[Tricky]`
- **Model Answer:** Because `getProjects` (`project.controller.js:231-261`) implements classic offset pagination (`page`, `limit` clamped `1..100`, `skip/limit` + `countDocuments`). It makes numbered page UI simple today, at the cost of `O(skip)` scan degradation and `countDocuments` overhead on large datasets.
- **Follow-up:** How do you migrate that to keyset/cursor pagination? *(Sort by `{ createdAt: -1, _id: -1 }` and pass `cursor=<ts>_<id>` using `$lt` filter instead of `.skip()`.)*
- **Risk:** Tricky

---

## Group 5: Workflow & Concurrency (Q31–Q40)

### Q31. Walk through what happens when two Project Leads click "Accept" on the last remaining slot at the exact same millisecond. `[Easy]`
- **Model Answer:** Inside `acceptApplication`'s MongoDB transaction (`application.controller.js:395-426`), Lead A's `Project.findOneAndUpdate({ _id, $expr: { $lt: ["$memberCount", "$maxTeamSize"] } }, { $inc: { memberCount: 1 } })` acquires the MongoDB write lock on that `Project` doc and increments `memberCount` from `3` to `4` (`maxTeamSize = 4`). Lead B's update either hits MongoDB's `WriteConflict` or evaluates `$lt: [4, 4]` as `false` (`null` returned -> `409 Team is already at maximum capacity`). Only one slot is ever granted.
- **Follow-up:** What if two Leads click Accept on the *same* application when 2 slots are open? *(Step 3 filters `{ _id, status: "pending", version: expectedVersion }` — the second gets `null` -> `409 Application was already decided or updated concurrently`.)*
- **Risk:** Easy

### Q32. What happens if someone sends an old `version` or double-clicks "Approve" on a Kanban task? `[Easy]`
- **Model Answer:** `updateTask` (`workspace.controller.js:260-261, 411-415`) uses optimistic locking `{ _id: taskId, project: projectId, version: expectedVersion }` with `$inc: { version: 1 }`. Even if a stale request somehow slips through to `mintTaskProofReceipt` (`proof.service.js:143-149`), `ProofReceipt` enforces idempotency via DB unique partial index `{ task: 1, contributor: 1 }` and `ScoreEvent` enforces `{ task: 1, user: 1, entryType: "AWARD" }`.
- **Follow-up:** Look at `updateTask` line 261: what if the client *omits* `req.body.version`? *(Danger! Line 261 falls back to `currentTask.version`, bypassing optimistic conflict detection unless the client actually sends `version`!)*
- **Risk:** Tricky

### Q33. Check `respondToTrialOffer` (`application.controller.js:642-712`). Are there any concurrency or state bugs compared to `acceptApplication`? `[Danger]`
- **Model Answer:** Two subtle gaps compared to `acceptApplication`: (1) `respondToTrialOffer` does **not** set `project.status = "in-progress"` when `reservedProject.memberCount >= reservedProject.maxTeamSize`; (2) it does not guard `alreadyMember` before pushing onto `team.members` (if an edge case added the user beforehand), nor check `version` on the `trial_offered` -> `accepted` update.
- **Follow-up:** Does `respondToTrialOffer` still prevent slot overbooking? *(Yes — line 665 runs the exact `$expr: { $lt: ["$memberCount", "$maxTeamSize"] }` `$inc` check inside the transaction.)*
- **Risk:** Danger

### Q34. What happens when a project is deleted while users have open workspaces, sockets, and earned Proof Receipts? `[Danger]`
- **Model Answer:** In `deleteProject` (`project.controller.js:447-470`): (1) It calls `evictProject` to kick live Socket.IO clients out of `project:<id>` immediately; (2) It calls `tombstoneProofForDeletedProject` so earned `ProofReceipt` records are preserved with `projectDeleted: true`; (3) **Honest bug:** the 11 delete calls run via `Promise.all` *outside* a transaction (so a mid-flight failure can leave orphan docs), and `YjsDocState.deleteMany({ project })` was omitted from that `Promise.all`!
- **Follow-up:** Why not delete `ProofReceipt` when the project is deleted? *(Core product invariant: deleting a user or project must never erase other contributors' verifiable work history.)*
- **Risk:** Danger

### Q35. How do you prevent race conditions in project chat message ordering? `[Easy]`
- **Model Answer:** Every message atomically increments `Project.chatSeq` via `$inc: { chatSeq: 1 }` before inserting `Message` with `seq`, and deduplicates client retries with a sparse unique index `{ project: 1, clientMsgId: 1 }` (`message.model.js:34-35`).
- **Follow-up:** Can a removed member keep sending chat messages or Yjs updates on an existing WebSocket? *(No — `removeTeamMember` calls `evictUserFromProject`, AND every socket event re-queries membership and `tokenVersion` on the server.)*
- **Risk:** Easy

### Q36. Does `applyToProject` wrap its checks in a transaction? Could someone create 2 applications in parallel? `[Tricky]`
- **Model Answer:** `applyToProject` doesn't use a transaction for its pre-reads, so two parallel requests could pass `Application.findOne` — *however*, the database unique index `{ project: 1, applicant: 1 }` guarantees only one document can be inserted (the second fails with `11000` -> `409`), and `Idempotency-Key` deduplicates identical retries before the controller even runs.
- **Follow-up:** What about re-applying when already `pending` concurrently with Lead accepting? *(`acceptApplication` atomically filters `{ status: "pending", version }`, so they serialize safely.)*
- **Risk:** Tricky

### Q37. What happens if Lead extends or shortens `maxTeamSize` while applications are being accepted? `[Tricky]`
- **Model Answer:** `updateProject` (`project.controller.js:390-400`) validates `maxTeamSize` against `currentMembers` via `validateTeamSize(maxTeamSize, currentMembers)`. However, because `updateProject` does not use a transaction or optimistic lock, concurrent `updateProject` shrinking `maxTeamSize` to equal `memberCount` while `acceptApplication` reads `project` is ultimately resolved by `acceptApplication`'s atomic `$lt: ["$memberCount", "$maxTeamSize"]` predicate — unless `updateProject` sets `maxTeamSize` *below* an already-committed concurrent accept!
- **Follow-up:** How would you harden `updateProject`? *(Run `findOneAndUpdate({ _id, $expr: { $lte: ["$memberCount", parsedMax] } })`.)*
- **Risk:** Tricky

### Q38. How does anti-collusion work when Team Lead A approves Contributor B repeatedly? `[Easy]`
- **Model Answer:** `mintTaskProofReceipt` (`proof.service.js:153-170`) counts prior non-reversed receipts for that `(reviewer, contributor)` pair (`priorPairCount`), calculates `diminishingTier = Math.floor(priorPairCount / 3)`, and scales points by `1 / 2^diminishingTier` (minimum `1` point). If `B` has also previously reviewed/approved `A`, `reciprocalFlagged = true` is set so it surfaces in `/api/proof/reciprocal-flags` for Admin audit.
- **Follow-up:** Can a Lead approve their own task if they assign it to themselves or leave `assignee` null? *(Blocked by `targetContributorId === String(req.user._id)` -> `403` in both `workspace.controller.js:352` and `proof.service.js:134`.)*
- **Risk:** Easy

### Q39. How does reversing a mistaken Proof Receipt update user reputation? `[Tricky]`
- **Model Answer:** History is never deleted (`proof.service.js` `reverseProofReceipt`). Reversal sets receipt `status: "REVERSED"`, appends a negative `ScoreEvent` (`entryType: "REVERSAL"`, `reversalOf: originalEvent._id`, negative `points`), and decrements `User.reputation` inside a transaction.
- **Follow-up:** What if the Lead and Contributor disagree on a review? *(Contributor files a `DisputeAppeal` via `POST /api/proof/disputes`, resolved `UPHELD`/`DISMISSED` by Admin.)*
- **Risk:** Tricky

### Q40. What happens if `ProofReceipt` minting fails after `Task` moves to `DONE`? `[Danger]`
- **Model Answer:** Look closely at `workspace.controller.js:411` vs `425+`: `Task.findOneAndUpdate` runs *outside* `mintTaskProofReceipt`'s MongoDB transaction! So if `mintTaskProofReceipt` throws (for example, a transient error), the task could be marked `DONE` without a receipt (or `mintTaskProofReceipt` throws and returns `500` after `Task` already committed!). Fix: pass the `mongoose.ClientSession` into `mintTaskProofReceipt` so task completion + receipt + score event commit atomically.
- **Follow-up:** What saves it from double-minting on retry right now? *(Partial unique index `{ task: 1, contributor: 1 }`.)*
- **Risk:** Danger

---

## Group 6: Auth & Security (Q41–Q50)

### Q41. How are passwords stored and verified? `[Easy]`
- **Model Answer:** Hashed via `bcryptjs` (`backend/utils/password.js`), stored with `select: false` on `user.model.js:31`, and stripped in `toJSON` / `toObject` transforms (`stripSensitive`). Notice `backend/package.json` actually lists both `bcrypt` and `bcryptjs` (unused dependency cleanup opportunity).
- **Follow-up:** What happens to existing JWTs when a user resets or changes their password? *(`User.tokenVersion` increments; `auth.middleware.js:45-49` rejects any token whose `tv` claim doesn't match `user.tokenVersion` -> `401`.)*
- **Risk:** Easy

### Q42. How do you enforce Admin MFA without blocking normal routes or letting half-logged-in admins hit APIs? `[Easy]`
- **Model Answer:** Admins with MFA enabled (or enrolling via `/admin/mfa/setup`) receive a short-lived challenge token containing `purpose: "admin-mfa"` verified by RFC 6238 TOTP (`backend/utils/totp.js`). `authMiddleware` (`auth.middleware.js:31-35`) explicitly rejects ANY JWT with `decoded.purpose` (`401`), so an MFA challenge token can never access normal API endpoints until exchanged at `/admin/mfa/verify`.
- **Follow-up:** Can a regular user pass `role: "admin"` or `reputation: 9999` in `POST /api/auth/register` or `PUT /api/users/me`? *(No — `registerSchema`, `auth.service.js`, and `updateProfileSchema` with `rejectUnknown: true` prevent setting privileged fields.)*
- **Risk:** Easy

### Q43. How are IDOR (Insecure Direct Object Reference) vulnerabilities prevented on applications, tasks, and files? `[Easy]`
- **Model Answer:** Every route loads the target resource, looks up `OrgMembership` if `project.organization` is present, and checks `can(req.user, action, { project, team, orgMembership })` (`backend/utils/rbac.js`). Applicants can only withdraw/respond to their own applications (`applicant === req.user._id`), and Leads/Org Managers can only manage projects belonging to their project/org.
- **Follow-up:** Are there any routes that load by `:id` without membership checks? *(Public verification routes like `/api/proof/verify/:receiptCode` and `/api/projects/:id` are intentionally public; `/api/teams/project/:projectId` is also currently unauthenticated — see Q29.)*
- **Risk:** Easy

### Q44. How do you authorize WebSocket events, and what stops `targetSocketId` spoofing? `[Easy]`
- **Model Answer:** Every Socket.IO connection verifies JWT + `tokenVersion` (`chat.js`), AND every handler (`join-project`, `send-message`, `editor:yjs-update`, `editor:sync-request`, `editor:sync-state`, `editor:cursor`) re-checks live project/org membership. On `editor:sync-state`, `chat.js` verifies `targetSocketId` actually belongs to `io.sockets.adapter.rooms.get("project:" + pid)` so an attacker cannot push state to a socket in a different project!
- **Follow-up:** How large can a socket payload be? *(Bounded at `256 KB` and `150 events / 5s` per socket.)*
- **Risk:** Easy

### Q45. How do you authenticate GitHub webhooks against spoofed CI results? `[Easy]`
- **Model Answer:** `app.js:52-54` captures the raw wire buffer `req.rawBody` inside `express.json({ verify })`. `github.routes.js` passes `req.rawBody` and `x-hub-signature-256` to `verifyGithubWebhookSignature` (`github.service.js:94-104`), which computes HMAC-SHA256 using `GITHUB_WEBHOOK_SECRET` and compares via constant-time `crypto.timingSafeEqual`.
- **Follow-up:** Why hash `req.rawBody` instead of `JSON.stringify(req.body)`? *(Key reordering or whitespace changes would invalidate the HMAC if re-serialized.)*
- **Risk:** Easy

### Q46. How is rate limiting implemented and where can it be bypassed? `[Tricky]`
- **Model Answer:** `backend/middleware/rateLimit.middleware.js` keys a `Map` by `u:<userId>` (when authenticated) or `ip:<req.ip>` + route path across 5 tiers (`authStrictLimiter` 30/15m, `sensitiveResetLimiter` 10/15m, `sensitiveWriteLimiter` 40/1m, `workspaceWriteLimiter` 180/1m, `seedLimiter` 10/15m). **Weakness:** it is in-memory per process (resets on restart, scales N× across N containers) and trusts `req.ip` without explicit `app.set("trust proxy", 1)` configuration behind a reverse proxy.
- **Follow-up:** Notice `auth.routes.js` only limits by IP before login — how could an attacker still brute-force? *(By rotating IPs behind a proxy unless per-account lockout or Redis distributed limits are added.)*
- **Risk:** Tricky

### Q47. Why use `escapeRegex` in `getProjects`? What security flaw does it prevent? `[Easy]`
- **Model Answer:** `project.controller.js:16` escapes regex metacharacters (`[.*+?^${}()|[\]\\]`) before constructing `new RegExp(search, "i")`, preventing ReDoS (catastrophic backtracking) and regex injection from user search strings.
- **Follow-up:** Why is regex search still bad for performance? *(Case-insensitive unanchored regex forces collection scans instead of B-tree prefix index use.)*
- **Risk:** Easy

### Q48. Where are secrets handled, and are there any risky defaults? `[Tricky]`
- **Model Answer:** Secrets live in `.env` (`MONGO_URI_*`, `JWT_SECRET`, `GITHUB_WEBHOOK_SECRET`, `GITHUB_TOKEN`, SMTP vars). `db.js:28-30` refuses production startup without `JWT_SECRET`, and `auth.routes.js:53` unmounts `/api/auth/dev-outbox` when `NODE_ENV === "production"`. Risky default to watch: if someone accidentally deploys without setting `NODE_ENV=production`, `/api/seed` and `/api/auth/dev-outbox` stay exposed!
- **Follow-up:** Should `/api/seed` be mounted at all if `DISABLE_SEED=true`? *(No, `app.js:83` disables it on either `NODE_ENV === "production"` OR `DISABLE_SEED === "true"`.)*
- **Risk:** Tricky

### Q49. Is CORS locked down cleanly? `[Easy]`
- **Model Answer:** `app.js:34-48` restricts `cors({ origin: [...], credentials: true })` to `process.env.CLIENT_URL` and local Vite ports (`5173–5175`, `4173`). Good practice: strip localhost dev origins when `NODE_ENV === "production"` so only `CLIENT_URL` is allowed.
- **Follow-up:** Why set `credentials: true` if you send JWT in `Authorization: Bearer` headers? *(Allows cookie/CORS preflight cleanly; Bearer headers also resist CSRF because browser forms cannot auto-attach `Authorization` headers.)*
- **Risk:** Easy

### Q50. Could an admin or developer leak `User` secrets via `.populate()`? `[Tricky]`
- **Model Answer:** Protected by two layers: sensitive fields (`password`, `mfaSecret`, reset/verify hashes) have `select: false` in `user.model.js`, AND `toJSON`/`toObject` apply `stripSensitive`. Still, `.lean()` queries bypass `toJSON` transforms, so any `.lean()` usage must explicitly project safe fields.
- **Follow-up:** What about `getProjectApplications` (`application.controller.js:274`)? *(Populates `"name email college skills bio reputation createdAt"` — note that project Leads see applicant emails, which is expected for hiring contact, while public routes never expose `email`.)*
- **Risk:** Tricky

---

## Group 7: Scalability & Performance (Q51–Q56)

### Q51. What breaks FIRST at 10x–100x load in Forge? `[Danger]`
- **Model Answer:** Three bottlenecks break first: (1) **Multi-pod Socket.IO + Yjs `docCache` + in-memory rate limiter** fail as soon as you scale beyond 1 Node instance; (2) **`getProjects` regex `$or` + `skip/limit` + `countDocuments`** degrades into full collection scans as projects grow; (3) **`yjs.service.js:68`** flushes `YjsDocState` to MongoDB on every single `editor:yjs-update` event, causing write amplification during fast concurrent typing.
- **Follow-up:** Which one hits first even on 1 server? *(#2 and #3 — regex scans and un-debounced Yjs DB writes.)*
- **Risk:** Danger

### Q52. Are there N+1 query problems anywhere in the backend? `[Tricky]`
- **Model Answer:** Mostly avoided in list endpoints — e.g., `getMyProjects` (`project.controller.js:309-313`) batches `Team.find({ project: { $in: projectIds } })` and `Application.find({ project: { $in: projectIds } })` into 2 queries instead of looping per project. However, `loadCitizenProofSnapshot` / dashboard aggregators or `outbox.js` (`processOutboxBatch` loops up to 25 times doing sequential `findOneAndUpdate` + `ScoreEvent.aggregate` + `User.findByIdAndUpdate`) issue linear queries per outbox item (`25 * ~4 = ~100` DB round-trips per batch).
- **Follow-up:** Look at `syncGithubCommits` (`workspace.controller.js:950-954`)! *(Runs `ActivityEvent.findOne` + `.create` in a `for` loop — small at 5 commits, but could be 1 `bulkWrite` with `upsert`.)*
- **Risk:** Tricky

### Q53. Why did `FileSnapshot` dominate our 1-year capacity estimate (`~40 GB`)? `[Tricky]`
- **Model Answer:** Each `FileSnapshot` (`fileNode.model.js:22-33`) stores the **full file string** (`maxlength: 200,000` chars) on every manual snapshot and every `REVIEW` submission (`workspace.controller.js:386`), and has no retention cap or TTL. Storing diffs or moving older snapshot blobs to S3/R2 would cut MongoDB storage by 10x.
- **Follow-up:** Why didn't `yjsdocstates` explode like `filesnapshots`? *(One `YjsDocState` document per `(project, file)`, updated in place.)*
- **Risk:** Tricky

### Q54. What happens to `getUserProofHistory` / leaderboard / talent pool queries if a user has 10,000 events? `[Tricky]`
- **Model Answer:** `ScoreEvent` has `{ user: 1, createdAt: -1 }` and `ProofReceipt` has `{ contributor: 1, createdAt: -1 }`, keeping single-user history fast (`IXSCAN`). However, any endpoint scanning `Users` sorted by `reputation` or `talent-pool` without tight pagination/indexes will slow down at high user counts.
- **Follow-up:** Is the global leaderboard still in the app? *(No — intentionally cut to avoid vanity gaming; proof profiles are per-user/shareable.)*
- **Risk:** Easy

### Q55. What limits single-node Socket.IO scaling and how do you fix it cleanly? `[Easy]`
- **Model Answer:** Socket.IO holds room memberships in Node RAM, and `evictUserFromProject` / `emitToUsers` only reach sockets connected to that process. Adding `@socket.io/redis-adapter` broadcasts room messages and kicks across all pods, and sticky load balancing (`projectId` or cookie affinity) keeps Yjs `docCache` warm.
- **Follow-up:** Does Socket.IO reconnect smoothly on network blips? *(Yes — `useProjectIdeSession.js` tracks `socketConnected`, rejoins `join-project`, and issues `editor:sync-request` on `connect`.)*
- **Risk:** Easy

### Q56. How does `rateLimit.middleware.js` avoid memory leaks? `[Easy]`
- **Model Answer:** It runs an unref'd `setInterval` cleanup timer (`rateLimit.middleware.js:5-11`) pruning expired entries from its `hits` `Map` so idle keys don't leak memory indefinitely — though under a distributed spoofed-IP flood, adding a `maxEntries` LRU cap or moving to Redis TTL keys is safer.
- **Follow-up:** Why `.unref()` on timers in `rateLimit.middleware.js` and `app.js`? *(So background timers don't prevent Node from exiting cleanly during tests or graceful shutdown.)*
- **Risk:** Easy

---

## Group 8: Reliability & Observability (Q57–Q61)

### Q57. How does Forge handle unhandled errors, malformed IDs, and duplicate keys? `[Easy]`
- **Model Answer:** Centralized in `backend/middleware/error.middleware.js`: `CastError` -> `400`, Mongoose `ValidationError` -> `400`, Mongo `11000` -> `409`, plus custom `statusCode`/`failedReasons`/`gateChecks` forwarded cleanly with `requestId`. Every `5xx` invokes `captureException` (`utils/errorTracker.js`).
- **Follow-up:** What happens if `captureException`'s webhook URL is down? *(Wrapped in `try/catch` so telemetry failure never breaks user responses.)*
- **Risk:** Easy

### Q58. How reliable is your email delivery (`mailer.js`)? `[Tricky]`
- **Model Answer:** In dev/test, `mailer.js` buffers every message in an in-memory outbox (`/api/auth/dev-outbox`) and supports Ethereal. In production with SMTP configured, `register` / `forgotPassword` await `sendMail` directly — meaning a transient SMTP outage can fail/delay user registration unless moved into the `OutboxEvent` retry queue (`[PARTIAL]`).
- **Follow-up:** How do you prevent email verification link leaks in production? *(`auth.routes.js:53` skips mounting `/dev-outbox` when `NODE_ENV === "production"`.)*
- **Risk:** Tricky

### Q59. What happens if GitHub API hangs for 30 seconds during `syncGithubCommits` or `linkPullRequestToTask`? `[Easy]`
- **Model Answer:** Both `workspace.controller.js:911-912` and `github.service.js:45-46` attach an `AbortController` with a strict `4000ms` timeout, preventing slow third-party responses from tying up Node request handlers (`503` returned cleanly on timeout).
- **Follow-up:** Could webhook verification block the event loop? *(No — `crypto.createHmac` over a small webhook JSON takes microseconds.)*
- **Risk:** Easy

### Q60. How is CI configured and what does it verify? `[Easy]`
- **Model Answer:** `.github/workflows/ci.yml` runs two jobs on push/PR to `main`/`master` using Node 22: (1) `frontend` runs `npm ci`, `npm run lint` (`oxlint`), `npm run typecheck` (`tsc --noEmit`), and `npm run build`; (2) `backend` runs `npm run test:all` sequentially (`node --test --test-concurrency=1 tests/phase*.test.js`) against `MONGO_URI_TEST` (`forge_test`).
- **Follow-up:** Why `--test-concurrency=1`? *(All 6 suites share the `forge_test` database and drop it in `after()` hooks — parallel suites would drop each other's test data!)*
- **Risk:** Tricky

### Q61. Do you have graceful shutdown (`SIGTERM` / `SIGINT`)? `[Danger]`
- **Model Answer:** Honest gap (`[PROPOSED]`): `backend/server.js` calls `server.listen(PORT)` without `SIGTERM`/`SIGINT` handlers to stop accepting HTTP connections, close Socket.IO cleanly, flush dirty Yjs timers, and call `mongoose.disconnect()`. Adding graceful shutdown is a clean 15-line upgrade before Docker/cloud deploys.
- **Follow-up:** Why does `SIGTERM` matter on Render/Railway/Kubernetes? *(Rolling deploys send `SIGTERM` and kill after ~10–30s; draining prevents dropped in-flight transactions.)*
- **Risk:** Danger

---

## Group 9: Design Trade-Offs (Q62–Q65)

### Q62. Trade-off: `hiringGate` embedded on `Project` vs. normalized `ProjectCriteria` table? `[Easy]`
- **Model Answer:** Embedding `hiringGate` directly on `Project` lets Explore cards, `checkCitizenQualification`, and `applyToProject` fetch rules in one read without joins, at the minor cost of needing a migration/update if criteria schemas change globally across projects.
- **Follow-up:** What if criteria become complex boolean expression trees (`(skill == React AND proof >= 20) OR completedChallenge`)? *(A JSON rule AST / `json-logic` subdocument fits right inside `hiringGate` without changing collections!)*
- **Risk:** Easy

### Q63. Trade-off: Computing `readinessScore` in Node vs. MongoDB aggregation? `[Easy]`
- **Model Answer:** `computeCandidateReadiness` (`utils/hiringBlueprints.js`) runs deterministically in JavaScript on apply, freezes `gateChecks`, `failedReasons`, `readinessScore`, and `proofSnapshot` onto the `Application` doc, and lets Leads sort by `readinessScore: -1` directly from the DB without re-evaluating every time they open the Applicants tab.
- **Follow-up:** Downside of snapshotting at apply time? *(If the candidate earns 50 more proof points *after* applying, the existing application snapshot reflects their score at submission unless they re-apply or we add a refresh button.)*
- **Risk:** Tricky

### Q64. Trade-off: Offset pagination (`skip/limit`) vs. Cursor pagination (`_id` / `createdAt`)? `[Easy]`
- **Model Answer:** Offset pagination is simple for `?page=3` URLs on small datasets (<50k docs), whereas cursor pagination stays `O(1)` at any depth (`_id` / `createdAt < cursor`) and avoids skipped/duplicated items when new projects are posted mid-scroll.
- **Follow-up:** When would you switch Explore to cursor pagination? *(As soon as pages beyond ~page 20 show rising p95 latency or Explore moves to infinite scroll.)*
- **Risk:** Easy

### Q65. Trade-off: Client-side JavaScript TypeScript gradual adoption (`allowJs`) vs. Full rewrite? `[Easy]`
- **Model Answer:** `frontend/tsconfig.json` and `frontend/src/shared/types/forge.ts` introduce TypeScript checking (`tsc --noEmit` in CI) incrementally without rewriting all `.jsx` files at once, giving type safety on shared contracts while keeping velocity high.
- **Follow-up:** What did `tsc --noEmit` miss recently? *(Unchecked JSX globals/stale identifiers like `persona` in `.jsx` unless stricter `checkJs` or `oxlint` `no-undef` is enabled in `.oxlintrc.json`!)*
- **Risk:** Tricky
