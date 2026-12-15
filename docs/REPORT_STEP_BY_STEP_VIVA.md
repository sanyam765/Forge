# Forge — Project Features & Common Viva Questions

---

## Part 1: List of Features in Forge

1. **Unified Auth & Security:** Single signup/login (`/register`, `/login`), email verification, password reset (`tokenVersion` cancels old JWTs), and 2-step authenticator security (TOTP MFA) for Admins.
2. **Context-Based Roles (RBAC):** One user account can be a **Contributor** in one project, a **Team Lead** in another, and an **Org Owner/Manager** in a startup organization.
3. **Starter Coding Challenges:** New users with 0 reputation solve JavaScript challenges in a safe browser **Web Worker** (never executed on our server) to earn their first verified Proof Receipt.
4. **Projects & Organizations:** Create projects (`2` to `400` members max), manage startup organizations/departments, and auto-create starter files (`README.md`, `src/index.js`).
5. **Criteria Hiring Gates & Trials:** Leads set entry requirements (`minProofScore`, proof levels, screening questions) and transparent `TRIAL` terms (`PAID`/`UNPAID`, duration). Candidates preview eligibility before applying.
6. **Team Workspace (`/projects/:id/*`):**
   - **Kanban Board:** `TODO -> IN_PROGRESS -> REVIEW -> DONE` with task review, snapshots, and `"Explain your diff"`.
   - **Real-Time Chat:** Ordered messages (`seq`) over Socket.IO with catch-up after reconnect.
   - **Live Code Editor:** Collaborative **Monaco Editor + Yjs** (Google-Docs style) synced over Socket.IO and saved in MongoDB.
   - **GitHub Integration:** Sync repo commits, link PRs, and verify GitHub CI webhooks.
7. **Proof Engine & Public Verification:** Approving a task (`DONE`) mints a verifiable **Proof Receipt** (`/verify/:receiptCode`) + reputation points, with anti-cheating checks, dispute appeals, and shareable public profiles.
8. **Admin Moderation:** Review abuse reports, audit suspicious mutual approvals (`reciprocalFlagged`), and handle disputes.

---

## Part 2: Common Questions Sir Can Ask (Simple Answers)

### Concurrency & Double Clicks

- **Q1: What if a user clicks "Submit" or "Accept" 2 times quickly (double-click or slow Wi-Fi)?**  
  **Answer:** *"The frontend sends a unique **`Idempotency-Key`** in the request header (`idempotency.middleware.js`). When the server sees the same key a second time, it does NOT run the action again—it just returns the saved response. Also, for applications, MongoDB has a unique index `{ project, applicant }` so a user can never create 2 applications for the same project."*

- **Q2: What if 2 managers click "Accept" at the exact same time for the last 1 remaining seat?**  
  **Answer:** *"Inside a MongoDB transaction (`application.controller.js:395`), we run one single atomic check-and-update: increment `memberCount` **only if** `memberCount < maxTeamSize`. Because MongoDB locks that document for one update at a time, the first manager gets the seat and the second manager gets a **`409 Conflict` ('Team is already at maximum capacity')** error and rolls back. No overbooking happens."*

- **Q3: What if Manager A clicks "Accept" and Manager B clicks "Reject" on the same applicant at the same time?**  
  **Answer:** *"Every application has a `version` number (**Optimistic Locking**). When Manager A updates it, `version` increases (`1 -> 2`). When Manager B's request arrives still carrying `version: 1`, it matches nothing in MongoDB and fails cleanly with **`409 Conflict`** instead of overwriting Manager A's decision."*

---

### Scaling, Sharding, Caching & Architecture

- **Q4: What is Scaling? Did you do Vertical Scaling or Horizontal Scaling?**  
  **Answer:** *"Scaling means handling more users without slowing down or crashing.*
  - ***Vertical Scaling** = upgrading ONE server with more CPU and RAM (easy at first, like our current campus setup of ~500 daily users, but hits a hardware limit and has a single point of failure).*
  - ***Horizontal Scaling** = running multiple backend servers behind a Load Balancer.*
  *Right now Forge runs on **1 Express + Socket.IO server** (Vertical setup for MVP), and our HTTP JWT APIs are stateless so they are ready for **Horizontal Scaling**—when we run 3+ servers later, we just plug in **Redis** (`@socket.io/redis-adapter` + Redis rate limits) so all servers share live Socket rooms and counters."*

- **Q5: What is Sharding? Do you use it?**  
  **Answer:** *"Sharding means splitting one huge database across multiple servers so no single server holds everything (for example, splitting data by `projectId` so Projects 1–500 live on Server A and 501–1000 live on Server B). Not needed yet at ~500 users, but if our chat messages and tasks grow huge (`50,000+` users), we would shard workspace collections (`tasks`, `messages`, `yjsdocstates`) by **`projectId`** so every team's data stays together on one shard."*

- **Q6: What is the difference between Replication and Sharding?**  
  **Answer:** *"**Replication** makes exact backup copies of the same database (`Primary` + `Secondaries`) so the app stays up if one DB crashes—we ALREADY use a MongoDB Replica Set so transactions (`withTransaction`) work. **Sharding** splits different rows across different servers to handle huge data volume."*

- **Q7: What is Caching, and where do you use it?**  
  **Answer:** *"Caching means keeping frequently read data in fast memory (RAM) instead of querying the database every time. Right now our React frontend caches API reads using **TanStack Query** and refreshes via Socket.IO. At 10x scale, we add **Redis cache (60s TTL)** for public `Explore` and `/verify/:receiptCode` pages—while always keeping seat counts on live Primary MongoDB so we never accept based on stale cache."*

- **Q8: Why did you build a Monolith instead of Microservices?**  
  **Answer:** *"Because our users (~500/day) don't need 6 separate servers, and features like accepting an applicant update `Project`, `Application`, `Team`, and `OutboxEvent` inside **one ACID transaction**. Keeping one modular codebase (`controllers/` + `services/`) is faster and simpler, and we can easily extract Notifications or Socket.IO into separate workers later."*

- **Q9: Why MongoDB instead of SQL (MySQL/PostgreSQL)?**  
  **Answer:** *"Forge stores lots of nested JSON objects—like hiring gate rules, score snapshots, file comments, and team lists (`<= 400`). MongoDB stores nested JSON cleanly without heavy table joins, while still supporting ACID transactions and unique indexes."*

---

### Security, Real-Time & Reliability

- **Q10: What stops a logged-in student from editing someone else's project by changing the URL ID (IDOR)?**  
  **Answer:** *"Every workspace route and Socket.IO event calls `verifyProjectMemberAccess()` (`teamAccess.js`), which checks MongoDB via `can()` (`rbac.js`) to confirm the user actually belongs to that project or organization. Otherwise it blocks with **`403 Forbidden`**."*

- **Q11: What if a user writes `while(true){}` in your Starter Coding Challenge to crash the server?**  
  **Answer:** *"Our Express backend never runs challenge code. User JavaScript runs strictly inside an isolated **Web Worker** in their own browser with a timeout, so our backend server is completely safe."*

- **Q12: How do 2 users edit the same code file together without overwriting each other?**  
  **Answer:** *"We use **Monaco Editor + Yjs (CRDT)** over Socket.IO. Just like Google Docs, concurrent keystrokes merge mathematically without conflicts and save in MongoDB (`YjsDocState`)."*

- **Q13: How do you stop two friends from cheating for fake reputation points?**  
  **Answer:** *"(1) You cannot approve your own task (`403`), (2) points **cut in half** every 3 approvals between the same two people (`proof.service.js`), and (3) mutual approvals back-and-forth set `reciprocalFlagged: true` for Admin review."*

- **Q14: What happens if you remove a member while their Live Chat / Editor tab is open?**  
  **Answer:** *"Removing a member calls `evictUserFromProject()` in `socket/chat.js`, which immediately forces their Socket out of the project room so they can't listen or edit anymore."*

- **Q15: What happens if MongoDB goes down or a server crashes?**  
  **Answer:** *"We have `/healthz` (checks if Node is alive) and `/readyz` (checks if MongoDB is connected, returning `503` if disconnected so traffic pauses cleanly). And if an older project or user is deleted, existing teammate Proof Receipts stay valid by marking them as deleted (**tombstoning**)."*
