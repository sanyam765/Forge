# Forge Database Schema & Index Justification

Forge uses **MongoDB** via **Mongoose 9** (`backend/models/`). Separate databases (`forge_dev`, `forge_test`, `forge_prod`) are selected by `NODE_ENV` in `backend/config/db.js`.

---

## 1. Entity-Relationship Diagram `[IMPLEMENTED]`

```mermaid
erDiagram
  USER ||--o{ ORG_MEMBERSHIP : joins
  ORGANIZATION ||--o{ ORG_MEMBERSHIP : has_members
  USER ||--o| ORGANIZATION : owns
  USER ||--o{ PROJECT : creates
  ORGANIZATION ||--o{ PROJECT : owns
  PROJECT ||--|| TEAM : owns_roster
  USER ||--o{ APPLICATION : applies
  PROJECT ||--o{ APPLICATION : receives
  PROJECT ||--o{ TASK : contains
  PROJECT ||--o{ FILE_NODE : contains
  FILE_NODE ||--o{ FILE_SNAPSHOT : checkpoints
  FILE_NODE ||--|| YJS_DOC_STATE : persists_crdt
  PROJECT ||--o{ MESSAGE : hosts_chat
  TASK ||--o| PROOF_RECEIPT : produces
  USER ||--o{ PROOF_RECEIPT : earns
  PROOF_RECEIPT ||--o{ SCORE_EVENT : posts_ledger
  PROOF_RECEIPT ||--o{ DISPUTE_APPEAL : contested_by
  USER ||--o{ NOTIFICATION : receives
  USER ||--o{ IDEMPOTENCY_KEY : deduplicates
  ORGANIZATION ||--o{ AUDIT_LOG : audits
  PROJECT ||--o{ REPORT : reported_by

  USER {
    ObjectId _id PK
    string email UK
    string role
    number reputation
    number tokenVersion
    boolean emailVerified
    boolean mfaEnabled
  }
  ORGANIZATION {
    ObjectId _id PK
    string name
    ObjectId owner UK
    array departments
  }
  ORG_MEMBERSHIP {
    ObjectId _id PK
    ObjectId organization FK
    ObjectId user FK
    string role
  }
  PROJECT {
    ObjectId _id PK
    string title
    string status
    number maxTeamSize
    number memberCount
    object hiringGate
    object trialTerms
    ObjectId creator FK
    ObjectId organization FK
  }
  APPLICATION {
    ObjectId _id PK
    ObjectId project FK
    ObjectId applicant FK
    string status
    number version
    number readinessScore
    string qualificationStatus
    object proofSnapshot
    array gateChecks
  }
  TEAM {
    ObjectId _id PK
    ObjectId project UK
    array members
  }
  TASK {
    ObjectId _id PK
    ObjectId project FK
    string column
    number rank
    number version
    object prLink
    object testResult
  }
  PROOF_RECEIPT {
    ObjectId _id PK
    string receiptCode UK
    ObjectId task FK
    ObjectId contributor FK
    ObjectId reviewer FK
    string proofLevel
    number awardedPoints
    number netPoints
    string status
  }
  SCORE_EVENT {
    ObjectId _id PK
    ObjectId user FK
    ObjectId task FK
    string entryType
    number points
    string dayKey
  }
```

---

## 2. Collection-by-Collection Justification (`20` Collections) `[IMPLEMENTED]`

### A. Identity & Organizations
1. **`users` (`backend/models/user.model.js`)**
   - Purpose: Unified single-identity account store (no separate citizen/startup tables).
   - Sensitive field protection: `password`, `mfaSecret`, `emailVerifyTokenHash`, `passwordResetTokenHash` marked `select: false` and stripped by `stripSensitive` `toJSON`/`toObject` transform.
   - Index: `email` (`unique`).
2. **`organizations` (`backend/models/organization.model.js`)**
   - Purpose: Company/startup entity linked to departments.
   - Index: `owner` (`unique` — one primary owner per organization; co-managers sit in `orgmemberships`).
3. **`orgmemberships` (`backend/models/organization.model.js`)**
   - Purpose: Many-to-many org RBAC (`OWNER`, `MANAGER`, `MEMBER`, `VIEWER`).
   - Index: `{ organization: 1, user: 1 }` (`unique` — guarantees 1 role per user per org).

### B. Project Listing, Hiring & Team Roster
4. **`projects` (`backend/models/project.model.js`)**
   - Purpose: Project metadata, embedded `hiringGate` rules, embedded default `trialTerms`, denormalized `memberCount` counter for atomic slot reservation (`$lt: ["$memberCount", "$maxTeamSize"]`), and `chatSeq`.
   - Indexes:
     - `{ title: "text", description: "text", category: "text" }` (supports `$text`, though `getProjects` currently falls back to regex!)
     - `{ status: 1, category: 1, createdAt: -1 }` (Explore filter + newest sort).
5. **`applications` (`backend/models/application.model.js`)**
   - Purpose: Join requests including frozen `proofSnapshot`, `gateChecks`, `failedReasons`, `readinessScore`, `trialTerms`, and optimistic lock `version`.
   - Index: `{ project: 1, applicant: 1 }` (`unique`) — database-level guarantee against duplicate active applications per user per project.
   - Missing index `[PROPOSED]`: `{ project: 1, status: 1, readinessScore: -1, createdAt: -1 }` (for lead triage) and `{ applicant: 1, createdAt: -1 }` (for `/api/applications/my`).
6. **`teams` (`backend/models/team.model.js`)**
   - Purpose: Embedded array of active/trial team members (`membershipStatus: "TRIAL"|"ACTIVE"`, `trialEndsAt`, `trialTerms`).
   - Rationale for embedding: Team sizes are bounded (`<= 400`), always read as a single roster (`getTeamByProject`), and mutated inside the `acceptApplication` transaction.
   - Index: `{ project: 1 }` (`unique`).
   - Missing index `[PROPOSED]`: Multikey index `{ "members.user": 1, updatedAt: -1 }` for `GET /api/teams/my` and Socket.IO room authorization lookups.

### C. Collaborative Workspace & Real-Time IDE
7. **`tasks` (`backend/models/task.model.js`)**
   - Purpose: Kanban work items (`TODO`, `IN_PROGRESS`, `REVIEW`, `DONE`), `rank` ordering, `version`, `prLink`, `testResult`, `explainQuestions`, `aiUsed`/`aiDisclosure`.
   - Index: `{ project: 1, column: 1, rank: 1 }` — covers sorted board queries without in-memory sort.
   - Missing index `[PROPOSED]`: `{ assignee: 1, column: 1 }` for Today inbox ("tasks assigned to me").
8. **`filenodes` (`backend/models/fileNode.model.js`)**
   - Purpose: Source files + embedded line-level `comments[]` review threads (`maxlength: 200000` content cap).
   - Index: `{ project: 1, path: 1 }` (`unique` — prevents duplicate paths in a repo).
9. **`filesnapshots` (`backend/models/fileNode.model.js`)**
   - Purpose: Immutable point-in-time file snapshots (`submissionSnapshotId`) used to compute diffs during review & proof receipt minting.
   - Index: `{ file: 1, createdAt: -1 }`.
10. **`yjsdocstates` (`backend/models/fileNode.model.js`)**
    - Purpose: Persisted binary CRDT buffer (`Y.encodeStateAsUpdate`) + `version` so edits survive disconnects and server restarts.
    - Index: `{ project: 1, file: 1 }` (`unique`).
11. **`messages` (`backend/models/message.model.js`)**
    - Purpose: Project team chat with monotonic per-project `seq` (`$inc: { chatSeq: 1 }`) and client retry dedup `clientMsgId`.
    - Indexes: `{ project: 1, createdAt: 1 }`, `{ project: 1, seq: 1 }`, `{ project: 1, clientMsgId: 1 }` (`unique, sparse`).

### D. Proof Ledger, Reliability & Moderation (`ledger.model.js` + `report.model.js`)
12. **`proofreceipts`** — Immutable evidence snapshot (`receiptCode`, `task`, `contributor`, `reviewer`, diff, CI result, `explainAnswers`, `proofLevel`, tombstone flags `contributorDeleted`/`reviewerDeleted`/`projectDeleted`).
    - Indexes: `receiptCode` (`unique`); partial unique `{ task: 1, contributor: 1 }` (`task` is ObjectId); partial unique `{ challengeKey: 1, contributor: 1 }`; `{ contributor: 1, createdAt: -1 }`; `{ reviewer: 1, contributor: 1 }` (anti-collusion count); `{ reciprocalFlagged: 1, createdAt: -1 }`.
13. **`scoreevents`** — Append-only ledger (`entryType: "AWARD" | "REVERSAL"`, `reversalOf`).
    - Indexes: `{ user: 1, createdAt: -1 }`, `{ user: 1, dayKey: 1, category: 1 }`, `{ sourceOutboxId: 1 }` (`unique, sparse`), partial unique `{ task: 1, user: 1, entryType: 1 }` where `entryType = "AWARD"`.
14. **`disputeappeals`** — Contributor appeals against receipts/decisions (`OPEN`, `UPHELD`, `DISMISSED`). Indexes: `{ status: 1, createdAt: -1 }`, `{ appellant: 1, createdAt: -1 }`.
15. **`activityevents`** — Project activity feed (`GITHUB_COMMIT`, `TASK_MOVED`, etc.). Indexes: `{ project: 1, createdAt: -1 }`, `{ sourceOutboxId: 1 }` (`unique, sparse`).
16. **`outboxevents`** — Transactional async event queue (`PENDING`, `PROCESSING`, `PROCESSED`, `DEAD`). Index: `{ status: 1, createdAt: 1 }`.
17. **`idempotencykeys`** — Request deduplication store with **24h MongoDB TTL cleanup**. Indexes: `{ key: 1, user: 1 }` (`unique`), `{ expiresAt: 1 }` (`expireAfterSeconds: 0`).
18. **`auditlogs`** — Org-scoped audit trail for trial confirmations, removals, org actions. Index: `{ organization: 1, createdAt: -1 }`.
19. **`notifications`** — User inbox alerts. Index: `{ user: 1, read: 1, createdAt: -1 }`.
20. **`reports` (`backend/models/report.model.js`)** — User abuse reports against projects. *(No custom indexes yet; enum bug: model uses `"reviewed"`, while `admin.routes.js` allows `"resolved"`.)*

---

## 3. Recommended Schema & Index Additions `[PROPOSED]`

| Collection | Proposed Index / Constraint | Query It Accelerates |
| --- | --- | --- |
| `applications` | `{ project: 1, status: 1, readinessScore: -1, createdAt: -1 }` | Lead review queue sorted by readiness |
| `applications` | `{ applicant: 1, createdAt: -1 }` | `GET /api/applications/my` |
| `teams` | `{ "members.user": 1, updatedAt: -1 }` | `GET /api/teams/my` & Socket room checks |
| `tasks` | `{ assignee: 1, column: 1 }` | Today dashboard pending tasks |
| `users` | Partial unique on `proofProfileToken` (string) | Fast `/api/proof/public/:slug` lookup |
| `reports` | Align enum `["pending", "reviewed", "resolved", "dismissed"]` + `{ status: 1, createdAt: -1 }` | Fixes validation/enum mismatch in Admin console |
