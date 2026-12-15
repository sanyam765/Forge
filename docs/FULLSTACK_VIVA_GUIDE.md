# Forge — Complete Simple & Detailed Full-Stack Viva Guide

> **For:** Backend & Full-Stack Viva Prep (`React 19 + Vite` Frontend ⇄ `Express 5 + Socket.IO + MongoDB` Backend)  
> **How to use this file:** Written in **simple everyday English** with **step-by-step full detail**—showing what the user sees on the **Frontend**, how the **Connection** sends it across the wire, and what the **Backend + Database** actually do.

---

## 1. The Big Picture (How Everything Connects)

```
┌─────────────────────────────────────────────────────────────────────────┐
│ BROWSER (React 19 + Vite SPA — frontend/src/)                           │
│                                                                         │
│  Pages & UI  ──▶  TanStack Query Cache  ──▶  src/api/client.js (REST)   │
│                        ▲                                  │             │
│                        │ auto-refresh                     │ HTTPS JSON  │
│                        │                                  ▼             │
│               RealtimeProvider.jsx ◀── Socket.IO (src/utils/realtime.js)│
│               + TeamChat.jsx       ◀── Chat + Typing                    │
│               + useProjectIdeSession ◀▶ Yjs CRDT Live Code Sync         │
└───────────────────────────────────────────────────────────┬─────────────┘
                                                            │ Port 5001
┌───────────────────────────────────────────────────────────▼─────────────┐
│ BACKEND SERVER (Node.js + Express 5 + Socket.IO — backend/)             │
│                                                                         │
│  HTTP Request Pipeline (app.js):                                        │
│   CORS ─▶ rawBody ─▶ X-Request-Id ─▶ Rate Limit ─▶ validateBody ─▶      │
│   authMiddleware (JWT + tokenVersion) ─▶ idempotencyMiddleware ─▶       │
│   Controllers & Services ─▶ MongoDB Replica Set (20 collections)        │
│                                                                         │
│  Socket.IO Server (socket/chat.js):                                     │
│   JWT Handshake ─▶ authorizeProjectSocket (2s cache) ─▶ Rooms:          │
│   user:<id> & project:<id> ─▶ Chat seq / YjsDocState / Eviction         │
│                                                                         │
│  Background Timer (every 5s): processOutboxBatch() ─▶ Notifications/Pts │
└─────────────────────────────────────────────────────────────────────────┘
```

---

## 2. How the Frontend Works (`frontend/src/`)

### A. App Root Wrappers (`frontend/src/app/App.jsx`)
When the browser loads Forge, `App.jsx` wraps the entire app in these layers (from outside to inside):
1. **`MotionConfig reducedMotion="user"`** — Smooth animations (`motion/react`), automatically turned down if the user enables "Reduce Motion" in Windows/OS.
2. **`ThemeProvider`** — Switches light/dark theme via CSS variables in `tokens.css` (all CSS modules use tokens, zero raw hex colors).
3. **`QueryClientProvider`** — Sets up **TanStack Query** (`retry: 1`, `refetchOnWindowFocus: false`) so API data is cached in memory instead of re-fetching on every tab click.
4. **`ToastProvider` & `TooltipProvider`** — Pop-up success/error toast banners.
5. **`AuthProvider`** (`app/providers/AuthProvider.jsx`) — Holds the logged-in `user` in React state and syncs it with `localStorage`.
6. **`RealtimeProvider`** (`app/providers/RealtimeProvider.jsx`) — Listens to Socket.IO events and automatically refreshes stale TanStack Query caches in the background.
7. **`BrowserRouter` + `AppRoutes`** (`app/routes.jsx`) — Renders pages lazily (`React.lazy` + `Suspense`) so heavy bundles like **Monaco Editor** are only downloaded when you open the Code tab.

### B. Route Guards (`frontend/src/app/guards.jsx`)
- **`ProtectedRoute`:** Checks `isTokenValid()` (JWT exists and isn't expired) + `readAuthUser()`. If missing, redirects to `/login` and saves `state={{ from: location }}` so after login you go straight back to the page you wanted.
- **`AdminRoute`:** Same check + verifies `user.role === 'admin'`; non-admins are sent to `/app/today`.
- **`GuestRoute`:** Wraps `/login` and `/register`. If you are **already signed in**, visiting `/register` or `/login` (unless clicking an email verify/reset link) immediately redirects you to `/app/today` or `/app/admin`.

### C. The 4 Layout Shells (`frontend/src/app/layouts/`)
1. **`PublicLayout` (`/`, `/login`, `/register`):** Top public navbar + footer. Both dynamically switch between *Log In / Get Started* (for guests) and *Open Workspace / Profile / Sign out* (for signed-in users).
2. **`AppShellLayout` (`/app/*`):** Persistent left sidebar + mobile bar + notification bell modal + **`Ctrl/Cmd + K` Command Palette** (`CommandPalette.jsx`). Also shares `/explore`, `/verify/*`, and `/projects/:id/*` with `PublicLayout` when logged in.
3. **`ProjectShellLayout` (`/projects/:id/*`):** Sticky project header + role-aware tabs:
   - **Project Lead / Org Manager sees:** `Overview` · `Mission Control` (with pending review count badge) · `Team Board` · `Code Viewer (Read-Only)` · `Applicants` · `Team Chat`.
   - **Contributor sees:** `Overview` · `My Tasks` (with assigned count badge) · `Team Chat` · `Open Full Code Editor` (`/projects/:id/editor`).
4. **`FullscreenIdeLayout` (`/projects/:id/editor`):** Full-screen VS Code-like Monaco editor (`ProjectEditorPage.jsx` + `VsCodeWorkbench.jsx`).

---

## 3. How Frontend Connects to Backend (The 3 Bridges)

This is a **very common viva question**: *"How do your React frontend and Node backend stay connected and synced?"*

### Bridge 1: REST API + JWT Session (`frontend/src/api/client.js` & `shared/api/queries.js`)
1. Every API call (`authApi`, `projectsApi`, `applicationsApi`, `workspaceApi`, `proofApi`, `adminApi`, etc.) goes through one helper function `request()` in `client.js` pointing to `http://localhost:5001`.
2. It reads `forgeToken` from `localStorage` and attaches header:  
   `Authorization: Bearer <token>`
3. On startup, `AuthProvider.jsx` calls `GET /api/users/me` once per session to fetch fresh `role`, `organizations`, `ledProjectsCount`, and `isLeadOrAdmin` from the server.
4. **If backend returns `401 Unauthorized`** (for example, the user changed password on another device so `tokenVersion` bumped), `client.js` automatically calls `clearAuthSession()`, removes `forgeToken` + `forgeUser`, and fires `forge-auth-changed`.
5. **TanStack Query hooks (`queries.js` + `queryKeys.js`)** wrap those API calls (`useProjectsQuery`, `useProjectTasksQuery`, `useNotificationsQuery`, etc.) with clean loading skeletons and caching (`staleTime` 10s–60s).

### Bridge 2: Live Socket.IO -> Auto Cache Refresh (`utils/realtime.js` + `RealtimeProvider.jsx`)
Instead of polling the server every 5 seconds with HTTP requests:
1. `ensureRealtimeSocket()` (`utils/realtime.js`) opens **one shared Socket.IO connection** to `:5001` passing `{ auth: { token } }` (or `{ guest: true }` on public pages).
2. Whenever `forge-auth-changed` fires (login, logout, password reset), `realtime.js` automatically disconnects and reconnects the socket with the new token.
3. On the server, controllers call helpers (`emitToUsers`, `emitPublic`, `emitToAdmin`) which emit `forge:update` events carrying a `scope` (`projects`, `teams`, `applications`, `tasks`, `notifications`, `profile`, `users`).
4. `RealtimeProvider.jsx` listens to `forge:update` at the root of the app and calls `queryClient.invalidateQueries(...)` on matching `queryKeys`.  
   *Example:* Lead clicks Accept → Backend emits `{ scope: 'applications', projectId }` → Applicant's browser sees `forge:update` → `RealtimeProvider` invalidates `myApplications` + `myTeams` → Applicant's screen updates live with zero page refresh!
5. **Instant Kick-Out (`project:evicted`):** If a Lead removes a member, `socket/chat.js` kicks their socket out of the `project:<id>` room and emits `project:evicted`, triggering immediate UI eviction.

### Bridge 3: Live Workspace Sessions (Chat + Yjs CRDT Code Editor)
1. **Chat (`features/chat/TeamChat.jsx`):**
   - Loads initial history via `GET /api/messages/project/:id`.
   - Emits `join-project` over Socket.IO, listens for `new-message` and typing indicators.
   - If Wi-Fi drops and reconnects, sends `GET /api/messages/project/:id?afterSeq=<lastSeq>` to download only the missed messages in exact order.
2. **Live Code (`hooks/useProjectIdeSession.js`):**
   - Keeps one **Yjs `Y.Doc`** per file inside `yDocsRef`.
   - When a contributor types in Monaco, `applyStringDiffToYText` turns the keystroke into a small **binary Yjs update**, emits `editor:yjs-update` over Socket.IO, plus emits `editor:cursor` (so Lead's **Follow Mode** jumps to the exact file and line!).
   - When a Lead or late joiner opens a file, the client emits `editor:sync-request` and receives the server-persisted `YjsDocState`.

---

## 4. How the Backend Works (`backend/`)

### Server Pipeline (`backend/server.js`, `backend/app.js`, `backend/config/db.js`)
1. `server.js` loads `.env` (`../.env`), connects to MongoDB (`forge_dev`, `forge_test`, or `forge_prod` via `config/db.js`), creates HTTP + Socket.IO server (`createApp()`), and starts listening on port `5001`.
2. Every HTTP request goes through:
   - **`cors()`** — Allows only trusted frontend origins.
   - **`express.json({ verify })`** — Captures `req.rawBody` bytes before JSON parsing (needed for GitHub HMAC signature validation).
   - **`logger.middlware.js`** — Attaches a UUID `X-Request-Id` header to every request & response; stays silent on terminal unless `LOG_REQUESTS=true`.
   - **Rate Limiters (`rateLimit.middleware.js`)** — 5 sliding/fixed window tiers (`authStrictLimiter`, `sensitiveResetLimiter`, `workspaceWriteLimiter`, `sensitiveWriteLimiter`, `globalReadLimiter`) returning `429` + `Retry-After`.
   - **Schema Validator (`validate.middleware.js`)** — `validateObjectIdParams` checks MongoDB IDs (`400`); `validateBody` validates field types/lengths/enums before controllers run.
   - **`authMiddleware`** — Verifies JWT, blocks incomplete `purpose` tokens, checks `decoded.tv === user.tokenVersion`.
   - **`errorHandler` + `errorTracker.js`** — Returns clean JSON `{ success: false, message, requestId }`, strips stack traces in production, and captures `5xx` crashes.
3. **Health Probes:** `GET /healthz` returns `200 { status: "up" }`; `GET /readyz` checks `mongoose.connection.readyState === 1` (`200 ready` or `503 degraded`).

---

## 5. Every Feature End-to-End (Click -> Network -> Backend -> DB)

### Feature 1: Signup, Email Verification, Login & Admin MFA
- **Pages:** `RegisterPage.jsx`, `LoginPage.jsx`
- **Endpoints:** `POST /api/auth/register`, `/verify-email`, `/resend-verification`, `/login`, `/forgot-password`, `/reset-password`, `/admin/mfa/setup`, `/admin/mfa/verify`
- **Backend Flow (`auth.service.js`, `login.service.js`, `totp.js`):**
  1. Register ignores any client-sent role and forces `role: "student"`, hashes password with `bcryptjs`, and stores a `SHA-256` hashed verification token (`emailVerified: false`, `tokenVersion: 0`).
  2. Login checks password (selecting `+password +mfaSecret`), blocks unverified emails (`403 EMAIL_NOT_VERIFIED`), and returns a 7-day JWT `{ sub, role, tv }`.
  3. **If `role === "admin"`:** Returns `{ mfaRequired: true, mfaChallengeToken }` with `{ purpose: "admin-mfa" }`. That challenge token is rejected everywhere except `/admin/mfa/setup` & `/verify`. Verifying the 6-digit TOTP code swaps it for a full Admin JWT.
  4. **Password Reset / Change:** Increments `User.tokenVersion` (`0 -> 1`), instantly killing all old stolen JWTs on both HTTP (`auth.middleware.js`) and WebSockets (`socket/chat.js`).

### Feature 2: Unified Role-Based Access Control (RBAC) & Organizations
- **Pages:** `AppShellLayout`, `StartupPage.jsx` (`/app/startup`)
- **Endpoints:** `/api/startup/organizations`, `/members`, `/departments`, `/talent-pool`, `/hiring-templates`
- **Backend Flow (`rbac.js`, `teamAccess.js`, `startup.controller.js`):**
  - Instead of separate student/startup accounts, `can(user, action, { project, team, orgMembership })` computes permissions per resource from:
    - Platform role (`admin`)
    - Organization membership (`OWNER`, `MANAGER`, `MEMBER`, `VIEWER`)
    - Project/Team membership (`creator`, `LEAD`, `MEMBER`)
  - Every workspace call runs `verifyProjectMemberAccess(projectId, user, action)`, stopping cross-project URL tampering (**IDOR**) with `403`.

### Feature 3: Starter Coding Challenges (Zero-Server-RCE)
- **Page:** `ChallengesPage.jsx` (`/app/challenges`)
- **Endpoints:** `GET /api/challenges`, `POST /api/challenges/:key/submit`
- **Backend & Browser Flow (`challenge.controller.js`):**
  1. New developers with `0` reputation write JS inside Monaco and click Run.
  2. Code runs inside an isolated **browser Web Worker** with timeout control—the Express server has **zero** `eval`, `vm`, or `child_process`, so infinite loops (`while(true){}`) or `.env` attacks can never touch the backend.
  3. Submitting checks expected symbols + comprehension answers server-side and mints 1 `INDEPENDENTLY_VERIFIED` `ProofReceipt`. A partial unique index `{ challengeKey: 1, contributor: 1 }` prevents farming the same challenge twice.

### Feature 4: Project Creation, Explore & Criteria Hiring Gates
- **Pages:** `CreateProjectPage.jsx`, `ExplorePage.jsx`, `ProjectDetailPage.jsx`
- **Endpoints:** `POST /api/projects`, `GET /api/projects`, `GET /api/projects/:id`, `GET /api/citizen/qualification/:projectId`, `POST /api/applications`
- **Backend Flow (`project.controller.js`, `hiringBlueprints.js`, `application.controller.js`):**
  1. **Create Project:** `validateTeamSize()` forces `maxTeamSize` to integer `2..400` (so embedded `Team.members[]` stays safely under MongoDB's 16 MB doc limit). Inside `session.withTransaction()`, Express atomically creates `Project` (`memberCount: 1`), `Team`, and starter `FileNode`s (`README.md`, `src/index.js`).
  2. **Qualification Preview:** `computeCandidateReadiness()` checks the user's active `ProofReceipt` score, approved task count, proof levels (`PEER_REVIEWED` / `MACHINE_CHECKED` / `INDEPENDENTLY_VERIFIED`), experience tier, portfolio URL, and screening answers against `project.hiringGate`.
  3. **Apply:** Server re-checks eligibility (`403` if `strictMode` fails), blocks duplicates (`{ project: 1, applicant: 1 }` unique index + `pending`/`accepted`/`trial_offered` guards), and **freezes** `proofSnapshot`, `gateChecks`, `failedReasons`, and `trialTerms` onto the `Application` document.

### Feature 5: Application Decisions, Trials & Concurrency Protection
- **Pages:** `ProjectApplicationsPage.jsx`, `MyApplicationsPage.jsx`, `MyTeamsPage.jsx`
- **Endpoints:** `PUT /api/applications/:id/accept`, `/reject`, `/respond-trial`, `PUT /api/teams/:projectId/members/:userId/trial`, `DELETE /api/teams/:projectId/members/:userId`
- **Backend Flow (`application.controller.js`, `idempotency.middleware.js`, `outbox.js`):**
  1. **`Idempotency-Key` Middleware:** Hashes `SHA-256(method + path + body)` (24h TTL in `IdempotencyKey`). If the user double-clicks or Wi-Fi retries, Express returns the cached answer without executing Accept twice (`422` if body mismatches).
  2. **Inside `session.withTransaction()` on Accept (`acceptApplication`):**
     - **Atomic Seat Reservation:** `Project.findOneAndUpdate({ _id, $expr: { $lt: ["$memberCount", "$maxTeamSize"] } }, { $inc: { memberCount: 1 } })` guarantees 2 simultaneous Accepts for the last 1 seat **cannot overbook** (2nd gets `409 Conflict`).
     - **Optimistic Locking (`version`):** Matches `{ _id, status: "pending", version: expectedVersion }` and increments `version`, preventing concurrent Accept + Reject overwrites (`409`).
     - **Trial Onboarding:** Adds the candidate onto `Team.members[]` with `TRIAL` status and explicit `trialTerms` (`durationDays`, `PAID`/`UNPAID`), or sends a 2-step `trial_offered` offer first.
     - **Transactional Outbox:** Writes `OutboxEvent("MEMBER_ACCEPTED")` inside the **same transaction**. Every 5s, `processOutboxBatch()` claims `PENDING -> PROCESSING` atomically and creates the notification + `+10` join score idempotently via `ScoreEvent.sourceOutboxId`.
  3. **Removing a Member:** Decrements `memberCount` transactionally and calls `evictUserFromProject()` (`socket/chat.js`) to kick the user's open WebSockets out of `project:<id>` immediately.

### Feature 6: Kanban Board, Chat, Live Editor & GitHub Webhooks
- **Pages:** `WorkspaceController.jsx`, `MissionControlView.jsx`, `KanbanBoardView.jsx`, `AssignTaskDialog.jsx`, `ProjectEditorPage.jsx`, `VsCodeWorkbench.jsx`, `TeamChatPage.jsx`
- **Endpoints:** `/api/workspace/:projectId/tasks*`, `/files*`, `/github-sync`, `/analytics`, `/api/messages/project/:projectId`, `POST /api/github/webhook`
- **How it works:**
  - **Compact Kanban + Drawer:** Cards show compact summaries; clicking any card opens a right-side `<Drawer>` with full description, submission note, snapshot link, Lead feedback, Assignee/Status controls, and scrollable columns (10+ cards scroll cleanly per column).
  - **Admin Choice on Task Points (`awardPoints`):** When assigning a task (`AssignTaskDialog`) or approving `REVIEW -> DONE` (`KanbanBoardView`, `MissionControlView`, `WorkspaceController` review bar), the Lead/Admin chooses whether to award difficulty points (`+5`/`+10`/`+20`) or approve with **`0 pts`** (`awardPoints: false`). Contributors are blocked (`403`) from changing `awardPoints`.
  - **Task Submission (`REVIEW`) & Snapshots:** Submitting to `REVIEW` snapshots the linked `FileNode` into `FileSnapshot` and stores `"Explain your diff"` answers + AI disclosure.
  - **Real-Time Editor & Chat (`socket/chat.js`, `yjs.service.js`):**
    - Chat increments `Project.chatSeq` (`$inc: { chatSeq: 1 }`) for strict ordering and uses `clientMsgId` (sparse unique index) for retry deduplication.
    - Yjs binary updates (`editor:yjs-update`, `256 KB` max, `150` events/`5s` cap) merge without conflict and persist into `YjsDocState` in MongoDB; `authorizeProjectSocket()` re-checks DB access at least every 2 seconds.
    - Inline line comments post notifications + award `+3` review points via Outbox (capped at `45/day`).
  - **GitHub Integration (`github.service.js`):** Fetches repo commits/PR checks with a `4000ms` `AbortController` timeout, checks author match against `User.githubLogin`, and authenticates webhooks using `crypto.timingSafeEqual()` on `req.rawBody` (`HMAC-SHA256`).

### Feature 7: Proof Receipts, Anti-Collusion, Public Verification & Admin Console
- **Pages:** `ProfilePage.jsx`, `ProofReceiptPage.jsx` (`/verify/:receiptCode`), `PublicProofProfilePage.jsx` (`/verify/profile/:slug`), `AdminPage.jsx` (`/app/admin`)
- **Endpoints:** `/api/proof/*`, `/api/admin/*`, `/api/reports`
- **Backend Flow (`proof.service.js`, `proof.controller.js`, `admin.controller.js`):**
  1. **Minting Proof (`DONE`):** Runs in its own transaction, blocks self-approval (`403`), classifies `PEER_REVIEWED`, `MACHINE_CHECKED` (passing CI + linked PR), or `INDEPENDENTLY_VERIFIED`, and writes an immutable `ProofReceipt` (`PRF-...`) + append-only `ScoreEvent` (`AWARD`). Partial unique index `{ task: 1, user: 1, entryType: "AWARD" }` prevents double-minting.
  2. **Anti-Collusion:**
     - **Exponential Decay:** Every 3 point-bearing approvals between the same `(reviewer, contributor)` pair cuts awarded points in half (`2^-floor(n/3)`).
     - **Reciprocity Detection:** If A approved B and B approves A back, sets `reciprocalFlagged: true` for Platform Admin audit (`/api/proof/reciprocal-flags`).
  3. **Reversals, Disputes & Tombstones:** Mistakes append negative **`REVERSAL`** ledger entries instead of deleting rows; `DisputeAppeal`s resolve `UPHELD`/`DISMISSED`; deleting a user or project sets `contributorDeleted` / `projectDeleted` tombstones so teammates' verification links stay valid forever.
  4. **Admin Console:** MFA-protected Platform Admin views platform KPIs, moderates reports (`pending` / `reviewed` / `dismissed`), audits reciprocal flags, and safely removes abusive users or projects (cascading cleanup + socket eviction + proof tombstoning).

---

## 6. Quick Viva Checkpoints (Common Questions & Short Answers)

1. **How does the frontend stay updated live without refreshing the page?**  
   *Socket.IO emits `forge:update` events by scope (`tasks`, `applications`, `teams`, `notifications`). `RealtimeProvider.jsx` catches them and invalidates the matching TanStack Query keys.*
2. **How do you prevent double submits and slot overbooking on Accept?**  
   *`Idempotency-Key` middleware deduplicates retries (24h TTL), and `acceptApplication` runs inside `session.withTransaction()` with an atomic conditional update (`memberCount < maxTeamSize`) + optimistic `version` check (`409` on race).*
3. **Why does MongoDB use a Replica Set here?**  
   *Because multi-document ACID transactions (`createProject`, `acceptApplication`, `mintTaskProofReceipt`) require MongoDB's replica-set oplog.*
4. **How do you make sure a removed user stops seeing live chat/code immediately?**  
   *`removeTeamMember` invokes `evictUserFromProject()` in `socket/chat.js`, booting their socket out of `project:<id>`, and `authorizeProjectSocket` re-checks MongoDB membership every 2 seconds.*
5. **What protects the challenge runner and GitHub webhooks from attacks?**  
   *Challenge JS runs only inside an isolated browser **Web Worker** (never on Express), and GitHub webhooks verify `HMAC-SHA256` over raw HTTP bytes (`req.rawBody`) using `crypto.timingSafeEqual()`.*
