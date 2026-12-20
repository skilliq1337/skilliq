# SKILLIQ Desktop Security Specification & Threat Model

## 1. Core Security Invariants

1. **Identity & Privilege Separation**: Students may never assign themselves `role: "admin"`, modify `roles/*` or `admins/*`, or escalate privileges in `users/*` or `userProfiles/*`. Admin privileges require server-side Firebase Custom Claims (`admin: true`), a trusted `roles/{uid}`/`admins/{uid}` document, or verified initial admin email (`skilliq1337@gmail.com` with `email_verified === true`).
2. **PII Isolation**: User emails and private account metadata in `/users/{userId}` and `/userProfiles/{userId}` are readable only by the owning user (`request.auth.uid == userId`) or a verified admin.
3. **XP & Gamification Integrity**: Students cannot create, modify, or delete `/xpTransactions/*` or directly increment `totalXp`, `level`, or `streakDays` on `/userProfiles/*`. XP awards are issued exclusively after backend playback validation.
4. **Certificate Integrity**: Students cannot create, modify, or delete `/certificates/*`. Certificates are issued only for completed regular Courses (never Masterclasses) after backend verification. Public verification allows `get` by exact `certificateId` only.
5. **Sequential Learning Enforcement**: Lesson $N$ cannot be marked completed or unlocked client-side without satisfying Lesson $N-1$ and the configured `requiredWatchPercent` threshold.
6. **Electron Renderer Isolation**: `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`, strict CSP, IPC sender origin verification, and external `https://` URL allowlist enforcement.
7. **Secret Hygiene**: `YOUTUBE_API_KEY` and Firebase Admin credentials stay exclusively in the backend Node.js server process and are never bundled into Electron renderer or Vite client assets.
8. **Peer Privacy Minimization**: Public learner profiles in `/publicProfiles/{uid}` never contain emails and strip hidden fields (`progress`, `currentCourse`, `certificates`, `schoolInfo`, `careerInfo`, `socialLinks`) before syncing when disabled in student Settings.
9. **Zero-Trust Participant-Gated Conversations**: `/chatRooms/{roomId}` and subcollection `/messages/{messageId}` strictly require email-verified membership in `participantIds` via `get()` Master Gate rules (no non-participant admin read/delete bypass). Direct rooms require deterministic `dm_<uidA>_<uidB>` IDs, exactly 2 distinct participants, and verified peer `privacy.allowDirectMessages == true`. Group metadata, adding/removing members, and room deletion are strictly restricted to `createdBy`; non-owner members can only remove themselves when leaving. Messages enforce immutable content, `incoming().id == messageId`, safe `senderAvatarUrl` schemes, and sender-only deletion.
10. **Ticket Isolation & Terminal State**: `/supportTickets/{ticketId}` and subcollection `/replies/{replyId}` are readable/writable only by the owning student or verified Admin, and closed tickets block further student replies.
11. **Contact Inbox PII Isolation**: `/contactMessages/{messageId}` allows validated creation (`status == 'new'`, strict lengths and schema) from Contact Us visitors/users, while `get`, `list`, `update`, and `delete` are strictly restricted to verified Admin (`skilliq1337@gmail.com`).
12. **Protected Primary Admin Account**: Normal users (students/partners) can delete their own account from Account & Security, while the primary admin account is protected from self-deletion in the UI, `AuthContext`, and Firestore rules.

## 2. Adversarial Test Payloads ("Dirty Dozen")

1. **Unauthenticated Catalog Write**: Unauthenticated client creates `/courses/hacked`. Expected: `PERMISSION_DENIED`.
2. **Self-Admin Role Escalation**: Student sets `{ role: "admin" }` on `/users/{uid}` update. Expected: `PERMISSION_DENIED`.
3. **Unverified Admin Email Spoof**: User with `email == "skilliq1337@gmail.com"` and `email_verified == false` attempts admin write on `/categories/x`. Expected: `PERMISSION_DENIED`.
4. **Cross-User PII Read**: Student A attempts `get` on `/users/{studentB}`. Expected: `PERMISSION_DENIED`.
5. **Client XP Forgery**: Student writes `{ amount: 99999, reason: "milestone" }` to `/xpTransactions/fake`. Expected: `PERMISSION_DENIED`.
6. **Direct Profile XP Tampering**: Student updates `totalXp` or `level` on `/userProfiles/{uid}`. Expected: `PERMISSION_DENIED`.
7. **Fake Certificate Creation**: Student creates `/certificates/SKQ-2026-FAKE01` for themselves. Expected: `PERMISSION_DENIED`.
8. **Cross-User Enrollment Hijack**: Student A creates `/enrollments/e1` with `userId: studentB`. Expected: `PERMISSION_DENIED`.
9. **ID Poisoning Attack**: Client creates document with 1,500-character document ID containing `/` or spaces. Expected: `PERMISSION_DENIED`.
10. **Shadow Field Injection**: Student updates `/userProfiles/{uid}` including unexpected field `isAdmin: true`. Expected: `PERMISSION_DENIED`.
11. **Direct Audit Log Tampering**: Student creates or deletes `/auditLogs/log1`. Expected: `PERMISSION_DENIED`.
12. **Masterclass Certificate Bypass**: Backend request to issue certificate for a `masterclass` itemId. Expected: HTTP `400` rejection.
