# Forge — Complete Start-to-End Viva Walkthrough (Beginner Friendly)

This guide walks through **every single feature in Forge from Register to Proof Receipt** in the exact order a user uses the app.

For each stage, you get:
1. **What happens** (plain English)
2. **Where it lives in your code** (exact frontend + backend files)
3. **The System Design Concept explained deeply & simply** (no confusing textbook talk)
4. **Questions a professor can ask at that exact stage + easy answers**

---

## Stage 1: Registering an Account & Verifying Email

### 1. What happens
You open `/register`, type your name, email, college/company, and password, and click Register. Instead of letting you log in immediately with a fake email, Forge creates your user as `emailVerified: false`, sends a verification token email, and waits for you to verify it.

### 2. Where it is in code
- **Frontend UI:** `frontend/src/features/auth/RegisterPage.jsx`
- **Backend Route:** `POST /api/auth/register`, `POST /api/auth/verify-email`, `GET /api/auth/dev-outbox` in `backend/routes/auth.routes.js`
- **Backend Logic:** `registerUser()` and `verifyUserEmail()` in `backend/services/auth.service.js`
- **Database Model:** `backend/models/user.model.js`

### 3. System Design Concepts Explained Simply

#### Concept A: Password Hashing (`bcryptjs`)
- **What is it?** Turning a readable password (`"MyPass123"`) into an irreversible scrambled string (`"$2b$10$..."`) before saving it to MongoDB.
- **Why not encryption?** Encryption has a key to *unlock* it back to plain text. Hashing is a one-way blender — you can never un-blend it back to `"MyPass123"`. When logging in, we blend the typed password the same way and see if the hashes match.
- **Extra protection in Forge:** In `user.model.js`, `password` has `select: false` (so database queries never fetch it by mistake) and `stripSensitive` deletes it from any JSON sent back to React.

#### Concept B: Email Verification Token Hashing (`SHA-256`)
- **What is it?** When sending you a verification token by email, we do **not** store the raw token in the database. We hash it with `crypto.createHash("sha256")` (`hashToken()` in `auth.service.js`), save the hash + a 24-hour expiry (`emailVerifyExpiresAt`), and email you the raw token.
- **Why?** If anyone ever leaks or reads the database, they still can't verify fake accounts because they only see the hash, not the secret token!

#### Concept C: Blocking "Privilege Escalation" on Signup
- **What is it?** A hacker could open DevTools and send `{ name: "Bob", role: "admin", reputation: 9999 }` in the signup JSON.
- **How Forge stops it:** In `registerUser()` (`auth.service.js`), the server ignores anything extra and hardcodes `role: "student"`, `reputation: 0`, `mfaEnabled: false`.

### 4. What the Professor Can Ask
- **Q:** *"Why did you only build ONE register page for Candidates, Leads, and Startups?"*
  - **Answer:** "Because in real life, one person can be a contributor on one team and a project lead or startup manager on another. Instead of duplicate accounts, we keep one `User` record and check permissions per project or organization."
- **Q:** *"How do you stop someone from registering with someone else's email?"*
  - **Answer:** "We mark `emailVerified: false` until they prove they own the inbox using a hashed, expiring verification token — plus MongoDB enforces `unique: true` on `email`."

---

## Stage 2: Logging In, JWT Sessions, Password Reset & Admin 2FA (MFA)

### 1. What happens
- A normal user logs in at `/login` → backend checks password & `emailVerified` → gives back a **JWT token** valid for 7 days.
- If an **Admin** (`role === "admin"`) logs in → backend does **not** give a full session yet! It checks TOTP 2-Factor Authentication (`/admin/mfa/setup` & `/admin/mfa/verify`) first.

### 2. Where it is in code
- **Frontend UI:** `frontend/src/features/auth/LoginPage.jsx`, `frontend/src/app/providers/AuthProvider.jsx`
- **Login Logic:** `backend/services/login.service.js`
- **JWT Verification Middleware:** `backend/middleware/auth.middleware.js`
- **TOTP 2FA Helper:** `backend/utils/totp.js`
- **Rate Limiter:** `authStrictLimiter` & `sensitiveResetLimiter` in `backend/middleware/rateLimit.middleware.js`

### 3. System Design Concepts Explained Simply

#### Concept A: Authentication (JWT vs Server Sessions)
- **What is a JWT (JSON Web Token)?** Like a **signed movie wristband**. When you log in, the server prints `{ sub: userId, role: "student", tv: 0 }` on a wristband and stamps it with a secret signature (`JWT_SECRET`). Every time your browser calls an API (`Authorization: Bearer <token>`), the server checks the stamp without needing a separate "sessions" database table.
- **Big Problem with Normal JWTs:** Normally, you *can't* cancel a JWT before it expires in 7 days!
- **How Forge fixes it (`tokenVersion`):** Every user has `tokenVersion` (starts at `0`, written inside the token as `tv`). Whenever you change or reset your password, MongoDB increases `tokenVersion` to `1`. Next time an old stolen token (`tv: 0`) tries to enter `auth.middleware.js`, `0 !== 1`, so it gets kicked out immediately (`401`)!

#### Concept B: Admin MFA / TOTP (6-Digit Code)
- **What is TOTP (Time-based One-Time Password)?** An algorithm (RFC 6238, implemented in `backend/utils/totp.js`) where both Google Authenticator and our backend share one secret (`mfaSecret`) and the current time (30-second windows). Both compute the same 6 digits independently without SMS!
- **Token Purpose Guard (`auth.middleware.js`):** During step 1 of Admin login, the admin only gets a temporary token marked `purpose: "admin-mfa"`. `authMiddleware` explicitly blocks any token that has `decoded.purpose` so a half-logged-in Admin cannot call `/api/admin/*` APIs.

#### Concept C: Rate Limiting (`rateLimit.middleware.js`)
- **What is it?** Putting a speed-breaker on routes so a bot can't guess 10,000 passwords per minute.
- **In Forge:** `authStrictLimiter` allows max `30` attempts per 15 minutes per IP (`10` per 15m for password reset), returning `429 Too Many Requests` + a `Retry-After` header. *(Honest limitation: stored in Node RAM `Map`, so if you ran 3 servers, we'd move it to Redis.)*

### 4. What the Professor Can Ask
- **Q:** *"If JWTs are stateless, how do you log someone out everywhere if their password is stolen or reset?"*
  - **Answer:** "We store `tokenVersion` on the `User` document and embed `tv` inside the JWT. Password reset increments `tokenVersion`, and `authMiddleware` rejects any token whose `tv` doesn't match."
- **Q:** *"How do you prevent brute-force login attacks?"*
  - **Answer:** "We apply `authStrictLimiter` on `/login` and `/register` (30 requests / 15 min) returning HTTP `429`, and verify both email and password before returning a uniform `401` message so attackers can't tell which emails exist."

---

## Stage 3: Organizations & Permissions (RBAC)

### 1. What happens
Any verified user can go to **Organization** (`/app/startup`) and create a startup org (`POST /api/startup/organizations`), add team managers/members/viewers, and create departments. Or they can stay an individual user and lead personal/college projects.

### 2. Where it is in code
- **Backend:** `backend/models/organization.model.js` (`Organization`, `OrgMembership`), `backend/controllers/startup.controller.js`, `backend/utils/rbac.js`
- **Frontend:** `frontend/src/features/startup/StartupPage.jsx`, `frontend/src/app/layouts/AppShellLayout.jsx`

### 3. System Design Concepts Explained Simply

#### Concept: RBAC (Role-Based Access Control) in One Central Place
- **What is it?** Think of building security cards: instead of writing `if (user === owner || user === manager)` randomly inside 50 different controller files (and forgetting a check in one!), you write **one rulebook function**.
- **In Forge (`backend/utils/rbac.js`):** Every HTTP route and Socket.IO event calls `can(user, action, { project, team, orgMembership })`.
  - Org roles (`OWNER`, `MANAGER`, `MEMBER`, `VIEWER`) map to an explicit allowlist of actions (`manage_org`, `triage_applications`, `edit_code`, `read_workspace`, etc.).
  - Project creators and Team Leads (`LEAD` / `Project Lead`) get project management rights without needing a separate "Leader account".
  - `VIEWER` can only read — never edit code or approve tasks ("Principle of Least Privilege").

### 4. What the Professor Can Ask
- **Q:** *"How do you prevent User A from modifying User B's project or viewing private team applicants (IDOR attack)?"*
  - **Answer:** "**IDOR** means Insecure Direct Object Reference — changing `/projects/123` to `/projects/456` in the URL to touch someone else's data. On every request, we fetch the project and membership from MongoDB and pass them into `can(req.user, action, context)`. If you don't belong to that project/org with the right role, the server returns `403 Forbidden`."

---

## Stage 4: Creating a Project (Hiring Gate & Trial Terms)

### 1. What happens
A user or Org Manager fills out `/app/projects/new` (`title`, `maxTeamSize` 2–400, required skills, `hiringGate` criteria like `minProofScore` / `allowedProofLevels` / `strictMode`, and `trialTerms` like 7 days `PAID`/`UNPAID`). Clicking Create creates **3 things together**: the `Project`, the `Team` (with creator as `Project Lead`), and starter workspace files (`README.md`, `src/index.js`).

### 2. Where it is in code
- **Frontend:** `frontend/src/features/projects/CreateProjectPage.jsx`
- **Validation:** `projectCreateSchema` in `backend/routes/project.routes.js`
- **Controller:** `createProject()` in `backend/controllers/project.controller.js`
- **Models:** `backend/models/project.model.js`, `backend/models/team.model.js`

### 3. System Design Concepts Explained Simply

#### Concept A: Embedding vs. Referencing (`hiringGate` & `Team.members`)
- **What is it?** In MongoDB, you decide whether to put data *inside* the same document (**embed**) or in a separate collection linked by ID (**reference**).
- **Why `hiringGate` and `trialTerms` are embedded inside `Project`:** Every time someone views a project or applies, we need those rules immediately. Putting them inside `Project` avoids extra database lookups.
- **Why `members[]` is embedded inside `Team`:** A team has max `400` members (`validateTeamSize` in `rbac.js`), and we always load the whole roster at once.
- **Why `Applications` and `Tasks` are separate collections (referenced):** A popular project could get 5,000 applications or 2,000 tasks! Embedding an ever-growing list inside `Project` would hit MongoDB's 16 MB document size limit and slow down every project fetch.

#### Concept B: Multi-Document Transaction on Project Creation
- Imagine creating the `Project` succeeds, then the server crashes before creating `Team` or `README.md`! Wrapping all three inside `session.withTransaction()` guarantees either **all 3 exist or none exist**.

### 4. What the Professor Can Ask
- **Q:** *"Why did you store `memberCount: 1` on `Project` when `Team` already has a `members` array?"*
  - **Answer:** "Because when someone accepts an application, we want MongoDB to check `memberCount < maxTeamSize` and increment it in **one atomic operation** on the `Project` document. The trade-off is we must keep `memberCount` synced whenever someone joins or leaves inside a transaction."

---

## Stage 5: Starter Challenges (Earning First Proof Without Security Risk)

### 1. What happens
New users who have `0` proof points go to `/app/challenges`, write JavaScript inside Monaco Editor (e.g., `Idempotent Request Guard` or `RBAC Evaluator`), click **Run Tests**, and submit with short explanation answers to earn their very first `ProofReceipt`.

### 2. Where it is in code
- **Frontend Sandbox:** `frontend/src/features/challenges/ChallengesPage.jsx`
- **Backend Verification & Minting:** `backend/controllers/challenge.controller.js`

### 3. System Design Concepts Explained Simply

#### Concept: Browser Web Worker Sandbox (Why Never Run User Code on the Server!)
- **What is the danger?** If a student types `require('fs').readFileSync('.env')` or `while(true){}` and your Express backend runs it with `eval()`, they either steal your database password or crash your entire website for everyone!
- **How Forge solves it:** The test code runs inside a **Web Worker** — a tiny isolated sandbox thread inside the *user's own browser tab*. Even if they write an infinite loop, we set a browser timeout and only their tab sees it. Our API server (`backend/`) stays completely free of `eval`, `new Function`, `vm`, and `child_process` (verified automatically by `phase4-workflow.test.js` test #1!).
- **Honest Trade-off to admit in Viva:** Because tests run in the user's browser, a tech-savvy cheater could inspect HTTP requests unless you later add a server container sandbox like Docker/Judge0. For our 3rd-year scope, preventing Server RCE + adding backend symbol/explanation checks was the right security-first choice.

---

## Stage 6: Exploring Projects & Applying (Eligibility & Snapshots)

### 1. What happens
Users browse `/explore`, filter by category/skill/search (`GET /api/projects`), click a project to see `/api/citizen/qualification/:projectId` (showing green checkmarks or red missing items *before* even applying!), answer screening questions, and click **Apply**.

### 2. Where it is in code
- **Explore Search & Pagination:** `getProjects()` in `backend/controllers/project.controller.js`
- **Eligibility Rule Evaluator:** `computeCandidateReadiness()` in `backend/utils/hiringBlueprints.js`
- **Apply Handler:** `applyToProject()` in `backend/controllers/application.controller.js`
- **Unique Index:** `applicationSchema.index({ project: 1, applicant: 1 }, { unique: true })` in `backend/models/application.model.js`

### 3. System Design Concepts Explained Simply

#### Concept A: Snapshot at Request Time (`proofSnapshot`, `gateChecks`)
- **What happens:** At the exact moment you click Apply, `applyToProject` calculates your `reputationScore` (counting only the `allowedProofLevels` the project trusts!) and saves a **snapshot** inside the `Application` document.
- **Why?** Suppose today you have 30 points and apply; tomorrow the startup changes their rules or you earn/lose points. The Lead reviewing your request still sees the exact eligibility snapshot and `gateChecks` from when you applied.

#### Concept B: Search & Pagination Trade-off (`RegExp` + `skip/limit`)
- **What Forge does right now:** `getProjects()` filters using case-insensitive `RegExp` (after `escapeRegex()` so weird characters can't crash it) and loads pages with `.skip((page - 1) * limit).limit(limit)`.
- **Honest weakness to explain to professor:** `RegExp` searches have to scan documents (`COLLSCAN`), and `skip(10000)` makes MongoDB count past 10,000 rows every time. At high scale (100k+ projects), we'd switch to MongoDB's `$text` index (which is already defined in `project.model.js`!) + **cursor pagination** (remembering the last seen ID instead of skipping).

### 4. What the Professor Can Ask
- **Q:** *"How do you stop a user from applying to the same project 5 times?"*
  - **Answer:** "We check in `applyToProject` AND enforce a unique compound index `{ project: 1, applicant: 1 }` in `application.model.js` at the database level."
- **Q:** *"Wait — what if a user fails `strictMode` rules?"*
  - **Answer:** "Server-side validation (`computeCandidateReadiness`) rejects the request with `403` and returns `failedReasons` so the UI tells the candidate exactly what requirement wasn't met."

---

## Stage 7: Accepting / Rejecting / Trial Offer (Where Most System Design Questions Come From!)

### 1. What happens
The Project Lead (or Startup Owner/Manager) opens `/projects/:id/applicants`. They can either:
1. **Direct Accept** → reserves a slot, flips application to `accepted`, adds member to `Team` on `TRIAL`.
2. **Send Trial Offer** (`requireTrialConfirmation: true`) → sets `trial_offered`, applicant reviews scope/duration/`PAID` vs `UNPAID` and accepts/declines via `PUT /api/applications/:id/respond-trial`.
3. **Reject** → sets `rejected`.

### 2. Where it is in code
- **Middleware:** `idempotencyMiddleware()` in `backend/middleware/idempotency.middleware.js`
- **Controller:** `acceptApplication()`, `respondToTrialOffer()`, `rejectApplication()` in `backend/controllers/application.controller.js`
- **Async Event Worker:** `enqueueOutbox()`, `processOutboxBatch()` in `backend/utils/outbox.js`

### 3. System Design Concepts Explained Simply

#### Concept A: Race Condition & Atomic Conditional Update ("Last Movie Ticket")
- **What is a race condition?** When two actions run at almost the exact same time and fight over the same shared data, producing a wrong result (like adding 5 members to a 4-person team).
- **How Forge solves it (`acceptApplication`):** Inside a MongoDB transaction, we do:
  `Project.findOneAndUpdate({ _id, $expr: { $lt: ["$memberCount", "$maxTeamSize"] } }, { $inc: { memberCount: 1 } })`
  Because checking `< maxTeamSize` and adding `+1` happen in **one single database operation**, two simultaneous accepts can never both squeeze into the last slot.

#### Concept B: Optimistic Locking (`version` field)
- **What is it?** Every `Application` has `version: 1`. When Lead A clicks Accept, the query says: *"Update ONLY IF `status === 'pending'` AND `version === 1`, then set `version = 2`."*
- **Why?** If Lead B (who opened the page earlier when `version` was `1`) clicks Reject a second later, the update matches `0` rows → `409 Conflict`. Neither person silently overwrites the other! *(Compare with pessimistic locking, which locks the whole row while someone is just staring at the screen — optimistic locking lets everyone read freely and only checks at save time.)*

#### Concept C: Idempotency Key ("Slow Wi-Fi Protection")
- **What is it?** When the browser sends a POST/PUT, it attaches a unique `Idempotency-Key` header. `idempotency.middleware.js` hashes the request body and saves `{ key, user, responseBody }` in MongoDB with a **24-hour TTL (auto-delete timer)**. If the request hits twice due to lag or retry, we return the first saved answer without running the database transaction again.

#### Concept D: Transactional Outbox Pattern ("Never Lose Points or Notifications")
- **Problem:** Suppose accepting a user succeeds, and right before sending notifications + giving `+10` joining points, Node crashes. Now the user is on the team without their points or alert!
- **Solution (`OutboxEvent`):** Inside the **same transaction** as adding the team member, we write a tiny task card into the `outboxevents` collection (`type: "MEMBER_ACCEPTED", status: "PENDING"`). A background worker (`setInterval` every 5s in `app.js` / immediate trigger) safely processes `PENDING` → `PROCESSING` → `PROCESSED`, using `sourceOutboxId` unique indexes so even a retry never awards `+10` twice.

### 4. What the Professor Can Ask
- **Q:** *"Wait, doesn't a normal project only have 1 Lead? Why bother with race conditions?"*
  - **Answer:** "Three reasons: (1) Startup organization projects allow multiple `OWNER` and `MANAGER` users to review applications concurrently; (2) A pending two-step `Trial Offer` confirmed by an applicant can race with a Lead accepting someone else directly; (3) Even one Lead clicking twice or having two tabs open can send simultaneous requests."

---

## Stage 8: Inside the Workspace (Kanban Board, Live Chat, Live Yjs Editor, GitHub)

### 1. What happens
Team members collaborate inside `/projects/:id/board`, `/projects/:id/chat`, and `/projects/:id/code`:
- **Kanban:** Leads assign tasks (`TODO` → `IN_PROGRESS`), members submit work (`REVIEW` + code snapshot + Explain Your Diff + AI disclosure), Leads approve (`DONE`) or send back (`IN_PROGRESS`).
- **Chat:** Real-time messages via Socket.IO + MongoDB history.
- **Live Editor:** Monaco editor synced live via `Yjs` + `Socket.IO` (Leads watch read-only + leave inline comments; devs edit).
- **GitHub:** Leads sync repo commits in Mission Control (`/control`); PR linking (`POST .../pr`) + signed GitHub webhooks (`POST /api/github/webhook`) update CI check status (`PASSED` / `FAILED`).

### 2. Where it is in code
- **Tasks, Files, Comments, GitHub Sync, PR:** `backend/controllers/workspace.controller.js`
- **Live Socket.IO Server:** `backend/socket/chat.js`
- **Server Yjs Persistence:** `backend/services/yjs.service.js`, `YjsDocState` in `backend/models/fileNode.model.js`
- **GitHub HMAC & PR Fetch:** `backend/services/github.service.js`, `backend/routes/github.routes.js`
- **Frontend Editor Session:** `frontend/src/hooks/useProjectIdeSession.js`, `frontend/src/features/editor/VsCodeWorkbench.jsx`

### 3. System Design Concepts Explained Simply

#### Concept A: WebSockets (`Socket.IO`) vs Normal HTTP
- **HTTP** is like sending letters: browser asks, server replies, connection closes.
- **WebSockets** keep a continuous two-way phone call open so the server can immediately push new chat messages or code edits to everyone in room `project:<id>`.
- **Security check on every event (`chat.js`):** Every time a socket emits `send-message` or `editor:yjs-update`, the server re-checks that the user is *still* on the team and hasn't been removed (`evictUserFromProject` kicks removed members immediately!).

#### Concept B: CRDT (`Yjs`) for Live Code Editing
- **Problem:** If Dev A and Dev B type on line 10 at the same time and just send the whole text string, whoever arrives last overwrites the other's work.
- **CRDT (Conflict-free Replicated Data Type):** `Yjs` gives every character a unique logical ID so inserts and deletes from different people merge cleanly without conflict—no matter what order packets arrive. Our server also stores the binary Yjs document in MongoDB (`YjsDocState`) so refreshing never loses edits.

#### Concept C: Message Ordering (`seq`) & Retry Dedup (`clientMsgId`)
- Chat messages get an atomic counter (`$inc: { chatSeq: 1 }`) so messages always stay in exact order, plus a unique sparse index on `(project, clientMsgId)` so reconnecting Wi-Fi doesn't duplicate a chat message.

#### Concept D: Webhook HMAC Verification (`x-hub-signature-256`) & Timeouts
- Since GitHub sends `POST /api/github/webhook` from the public internet without a user JWT, how do we know a hacker didn't fake `{ conclusion: "success" }`?
- GitHub hashes the **raw request bytes** (`req.rawBody` saved in `app.js`) using a shared secret (`GITHUB_WEBHOOK_SECRET`). Our server computes the same HMAC-SHA256 hash and compares them using `crypto.timingSafeEqual` (constant-time compare so attackers can't guess characters by timing).
- Outbound fetches to `api.github.com` use an `AbortController` with a **4-second timeout** so a slow GitHub server never hangs our app.

---

## Stage 9: Proof Receipt, Anti-Cheating, Disputes, Verification & Safe Deletion

### 1. What happens
When a Lead approves a task (`REVIEW` → `DONE`), Forge mints an immutable **Proof Receipt** (`PRF-...`), classifies its `proofLevel` (`PEER_REVIEWED`, `MACHINE_CHECKED`, or `INDEPENDENTLY_VERIFIED`), appends a `ScoreEvent`, and lets the user share a public proof profile (`/verify/profile/:slug`) or receipt link (`/verify/:receiptCode`) — and revoke it anytime. Disputed receipts can be appealed (`DisputeAppeal`) and reversed by Admin (`REVERSAL` entry).

### 2. Where it is in code
- **Proof Service:** `mintTaskProofReceipt()`, `reverseProofReceipt()`, `tombstoneProofForDeletedUser()`, `tombstoneProofForDeletedProject()` in `backend/services/proof.service.js`
- **Proof Routes/UI:** `backend/routes/proof.routes.js`, `frontend/src/features/proof/ProofReceiptPage.jsx`, `PublicProofProfilePage.jsx`
- **Deletion:** `deleteProject()` in `backend/controllers/project.controller.js`, `admin.controller.js`
- **Logging & Errors:** `backend/middleware/logger.middlware.js`, `backend/middleware/error.middleware.js`, `backend/utils/errorTracker.js`

### 3. System Design Concepts Explained Simply

#### Concept A: Append-Only Ledger (`ScoreEvent`)
- Instead of editing `user.reputation` directly (`UPDATE users SET rep = rep + 10`), Forge writes an unchangeable row (`entryType: "AWARD"`). If a mistake or cheating is discovered later, we don't erase history — we write a negative row (`entryType: "REVERSAL"`, pointing to `reversalOf`) and subtract the points, like a bank statement.
- Partial unique index on `{ task: 1, user: 1, entryType: "AWARD" }` ensures the same task can never award points twice.

#### Concept B: Anti-Collusion Controls
1. **No self-approval:** `reviewer === contributor` returns `403`.
2. **Diminishing returns (`1 / 2^floor(n/3)`):** Every 3 tasks approved by the exact same reviewer for the same contributor halves the points (`10 → 5 → 2`).
3. **Reciprocal alert:** If A approves B *and* B approves A, `reciprocalFlagged: true` flags it for Admin review.

#### Concept C: Tombstoning (Non-Destructive Deletion)
- Proof Receipts copy the task title, project title, diff, criteria, and answers inside the receipt itself. If a project or reviewer gets deleted later, `tombstoneProofForDeletedProject` simply sets `projectDeleted: true` so the developer keeps their verified work history.

#### Concept D: Observability (`X-Request-Id` + Structured Logs)
- `logger.middlware.js` puts a unique UUID (`X-Request-Id`) on every request and prints structured JSON (`statusCode`, `durationMs`, `userId`). If a 500 error happens, the user sees `requestId` without seeing sensitive code stack traces, and engineers can trace that exact ID in logs.

---

## Honest Gaps You Should Know Before Walking In (Shows Senior Maturity!)
If your professor checks the code closely or asks *"What would you improve next?"*, mention these 3 exact things honestly:
1. **Right now it's a single-server design:** Rate limits (`Map`), Socket.IO rooms, and Yjs `docCache` live in memory. Scaling to multiple servers needs **Redis** (`@socket.io/redis-adapter` + Redis rate limiting).
2. **Small validation & transaction cleanups we spotted:**
   - `applySchema` in `application.routes.js` validates old field names (`preferredRole`/`portfolioLink` instead of `requestedRole`/`portfolioUrl`).
   - `Report.status` enum has `"reviewed"` in `report.model.js` vs `"resolved"` in `admin.routes.js`.
   - `deleteProject` runs multiple deletes via `Promise.all` outside a transaction and misses `YjsDocState` cleanup.
3. **Explore search & pagination:** Uses `RegExp` + offset `skip/limit` today; at 100k+ projects we'd upgrade to `$text` / Atlas Search + cursor pagination.
