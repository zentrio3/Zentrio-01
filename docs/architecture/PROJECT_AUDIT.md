# Zentrio Platform — Complete Project Audit & Migration Plan

> **Audit Date:** 2026-12-02  
> **Project Root:** `C:\Users\sanan\Desktop\zentrio`  
> **Scope:** Full-stack audit of root configuration, frontend applications, backend API, database layer, authentication/RBAC, deployment setup, duplicate/obsolete files, security findings, and phased migration plan.

---

## 1. Existing Folder Structure

```text
zentrio/
├── .env                          # Local environment variables (never committed / never exposed)
├── .env.example                  # Environment variable template
├── .gitignore
├── .npmrc
├── .vercelignore
├── api/
│   └── index.js                  # Vercel serverless entrypoint -> delegates to server/server.js
├── apps/
│   ├── website/                  # Public marketing website (pure static HTML/CSS/JS)
│   ├── portal/                   # Client/Worker/Admin auth & portal entry SPA (React 19 + Vite 8 + TS)
│   └── admin/                    # Unified Client/Worker/Admin/Owner workspace SPA (React 19 + Vite 8 + TS)
├── assets/                       # Root-level duplicated video assets
├── database/
│   └── backups/                  # 15 JSON backup/fallback files for local/offline & Vercel /tmp seeding
├── docs/
│   └── architecture/             # Previously empty; now hosts PROJECT_AUDIT.md
├── js/
│   └── app.js                    # Legacy unreferenced copy of apps/website/js/app.js
├── netlify/
│   └── functions/api.js          # Netlify serverless wrapper (serverless-http -> server/server.js)
├── netlify.toml                  # Netlify build & redirect configuration
├── nodemon.json                  # Watches server/**/*.js -> node server/server.js
├── package.json                  # Root monorepo config (workspaces: apps/admin, apps/portal)
├── package-lock.json
├── portal-login/                 # Legacy leftover folder containing 1 duplicated 7.3 MB video
├── scripts/                      # Ad-hoc verification/test scripts (6 scripts)
├── server/
│   ├── api/index.js              # Re-exports ../server.js
│   ├── database/db.js            # Firebase Admin SDK + Firestore + local JSON fallback layer
│   ├── middleware/security.js    # CORS, Origin, Rate Limiting, XSS, CSRF, JWT Auth, RBAC, Audit Logs
│   ├── routes/                   # 19 Express route modules
│   ├── services/                 # 6 backend service modules (AI, Email, SEO, Telegram, Workflow, Zenora)
│   └── server.js                 # Main Express application & static/SPA server
├── server.js                     # Root shim -> delegates to ./server/server.js
├── vercel.json                   # Primary production deployment & rewrite configuration
├── clean-pages-theme.js          # Legacy one-off script (hardcoded Z:/ path, unreferenced)
├── fix-app.js                    # Legacy one-off script (hardcoded Z:/ path, unreferenced)
├── remove-theme.js               # Legacy one-off script (hardcoded Z:/ path, unreferenced)
└── jsconfig.json                 # Legacy editor config
```

---

## 2. Frontend Applications Discovered

### 2.1 `apps/website` (Public Company Website)
- **Tech Stack:** Pure static HTML, CSS, and Vanilla JS (no `package.json`, no bundler).
- **Pages (`apps/website/pages/`):** `contact.html`, `feedback.html`, `preview-bg.html`, `pricing.html`, `privacy-policy.html`, `project.html`, `refund-policy.html`, `terms-of-service.html`, plus root `index.html` and `manifest.json`.
- **Styles (`apps/website/css/`):** 12 CSS files (`global.css`, `home.css`, `navbar.css`, `animations.css`, `chatbot.css`, `contact.css`, `cookie-consent.css`, `legal-interactive.css`, `neural-bg.css`, `new.css`, `pricing.css`, `project.css`) + 4 leftover `.txt` snippet files.
- **Scripts (`apps/website/js/`):** 10 JS files (`app.js`, `animation.js`, `chatbot.js`, `contact.js`, `cookie-consent.js`, `legal-interactive.js`, `navbar.js`, `neural-bg.js`, `pricing.js`, `project.js`).
- **Assets:** Contains marketing images/videos and `publicity/` assets, with heavy duplication (5 copies of the 7.3 MB `background-video.mp4` and multiple copies of logos/team photos).

### 2.2 `apps/portal` (Auth & Portal Entry SPA)
- **Tech Stack:** React `^19.2.7`, Vite `^8.1.1`, TypeScript `5.9.2`, Tailwind CSS v4 (`@tailwindcss/vite`), Firebase Client SDK `^10.8.0`, `lucide-react`.
- **Vite Base Path:** `/portal/` (proxies `/api` to `http://localhost:3000`).
- **Role:** Serves `/login`, `/register`, `/signup`, `/client-login`, `/worker-login`, `/admin-login`, `/client-register`, `/google-register`, `/portal-selector`, `/reset-password`, `/verify-email`. Redirects authenticated dashboard views (`client-dashboard`, `worker-dashboard`, `admin-dashboard`) to `/admin/`.
- **Structural Issue:** Contains full copies of `AdminDashboard.tsx` (3,080 lines), `ClientDashboard.tsx` (892 lines), `WorkerDashboard.tsx` (844 lines), and `LandingPage.tsx` (620 lines) that are **never rendered** in `apps/portal/src/App.tsx`. `AdminDashboard.tsx` also has pre-existing JSX closing-tag TypeScript errors (`TS17008`/`TS1381`/`TS1005`).

### 2.3 `apps/admin` (Unified Workspace & Operations SPA)
- **Tech Stack:** Identical dependencies and TypeScript/Vite setup to `apps/portal` (`base: '/admin/'`).
- **Role:** Renders `ClientDashboard`, `WorkerDashboard`, and `AdminDashboard` (which includes Owner views) inside `ProtectedRoute`, alongside login/registration pages (`ClientLogin`, `WorkerLogin`, `AdminLogin`, `ClientRegister`, `GoogleCompleteRegister`).
- **Workspace Modules:** `ChatWorkspace.tsx`, `ClientFinalDeliveriesTab.tsx`, `OwnerDeliveryReviewsTab.tsx`, `OwnerWorkAssignmentsTab.tsx`, `WorkerDeliveriesTab.tsx`, `ControlRoomWorkspace.tsx`, `PdfInvoiceModal.tsx`, `services/zipWriter.ts`.
- **Structural Issue:** `AppContext.tsx` is a 2,718-line monolith (2,308 lines in `portal`) mixing auth, routing, projects, tasks, deliveries, payments, chat, notifications, and local/mock state.

---

## 3. Backend Architecture

- **Entry Point:** `server/server.js` (also wrapped by root `server.js`, `api/index.js`, `server/api/index.js`, and `netlify/functions/api.js`).
- **Middleware Pipeline:**
  1. Production HTTPS redirect (`x-forwarded-proto !== 'https'`)
  2. SEO/Security headers (`X-Robots-Tag`, `X-Content-Type-Options`) & `helmet` (CSP & COEP disabled; `COOP: same-origin-allow-popups`)
  3. `corsMiddleware` on `/api` and `/admin`
  4. Global `express-rate-limit` (5,000 req / 15 min on `/api/`)
  5. `express.json` (with `req.rawBody` capture for webhooks) + `cookieParser`
  6. `xssSanitizer` + `csrfInit`
- **Route Modules (`server/routes/`, 19 files):**
  - `/api/auth` (`auth.js` — 1,420 lines)
  - `/api/projects` (`projects.js`)
  - `/api/payments` (`payments.js`) & `/api/payment` (`payment_api.js`) — **duplicate payment routes**
  - `/api/messages` (`messages.js`)
  - `/api/email` (`email.js`)
  - `/api/chat` (`chat.js`) & `/api/ai` (`ai.js`)
  - `/api/contact` (`contact.js`), `/api/feedback` (`feedback.js`), `/api/subscribe` (`subscribe.js`)
  - `/api/users` (`users.js`)
  - `/api/tasks` & `/api/assignments` (`tasks.js`)
  - `/api/deliveries` (`deliveries.js`)
  - `/api/notifications` (`notifications.js`)
  - `/api/leaves` (`leaves.js`), `/api/payroll` (`payroll.js`)
  - `/api/upload` (`upload.js`)
  - `/` (`admin_api.js` -> `/admin/payments`, `/admin/revenue`, `/admin/refunds`, `/admin/subscriptions`)
- **Services (`server/services/`, 6 files):** `aiService.js`, `emailService.js`, `seoService.js`, `telegramService.js`, `workflowService.js`, `zenoraAgent.js`.
- **Architectural Gap:** Business logic, validation, and data access are embedded directly inside route handlers rather than separated into `controllers/`, `services/`, `repositories/`, and `validators/`.

---

## 4. Database Architecture (`server/database/db.js`)

- **Engine:** Dual-mode Firebase Firestore + local JSON backup persistence (`database/backups/`, or `/tmp/` on Vercel serverless).
- **Startup Sync:** `initializeFirestoreSync()` loads Firestore collections into module-level arrays (`localUsers`, `localProjects`, etc.) and mirrors them to JSON files. Reads mostly hit in-memory arrays (with Firestore fallback on `users` and `pendingRegistrations`), while writes update memory, JSON, and async Firestore.
- **Collections (16):**
  `users`, `otps`, `resets`, `pending_registrations`, `consents`, `projects`, `payments`, `messages`, `enquiries`, `tasks`, `leaves`, `payslips`, `feedbacks`, `deliveries`, `notifications`, `audit_logs`.
- **Architectural Issues:**
  - `db.js` (930 lines) mixes Firebase Admin initialization, default system account seeding (with hardcoded passwords), and CRUD helpers for all 16 collections in one file.
  - `pending_registrations_db_backup.json` is referenced in `db.js` but not present in `database/backups/` until created at runtime.
  - `admin_api.js` and `users.js` (`/audit-logs`) bypass `dbHelper` and query `db.collection(...)` directly.

---

## 5. Authentication Architecture

- **Primary Auth:** Express `/api/auth` issuing `httpOnly` JWT cookies (`token`, 7-day expiry) + double-submit CSRF cookie (`csrfToken`) + `X-CSRF-Token` header.
- **Manual Registration (`POST /api/auth/register`):** Collects full name, email, phone, password/confirmPassword, accountType, organization, country, optional photoURL, and explicit unchecked-by-default Terms & Privacy consent. Records consent in `consents` collection and enforces `role: 'client'`.
- **Google Identity Services (`POST /api/auth/google` & `POST /api/auth/google-onboard`):**
  - Verifies Google ID token on backend (`OAuth2Client.verifyIdToken`).
  - Existing client accounts sign in safely without overwriting `role` or `password`.
  - Unknown accounts in `signin` mode return `404 ACCOUNT_NOT_FOUND` (`"No account found. Please sign up first."`).
  - New accounts in `signup` mode receive a short-lived (15 min), single-use SHA-256-hashed `registrationToken` (`pending_registrations`) and complete profile + consent on `GoogleCompleteRegister` before user creation.
- **Firebase Fallback:** `apps/portal` and `apps/admin` also initialize Firebase Client SDK (`config/firebase.ts`) and exchange tokens via `POST /api/auth/firebase-session` (which now rejects unknown users with `404`).

---

## 6. Deployment Architecture

- **Primary Platform — Vercel (`vercel.json` + `api/index.js`):**
  - `buildCommand`: `npm run build` (`npm run build --workspaces`)
  - Serverless function `api/index.js` bundles `{apps/**,server/**,database/**}` and handles `/api/(.*)`, `/sitemap.xml`, `/robots.txt`, and `/admin/(payments|revenue|refunds|subscriptions)`.
  - Static rewrites serve `apps/website/` for marketing pages, `apps/portal/dist/index.html` for auth/portal routes, and `apps/admin/dist/index.html` for `/admin*`, `/client*`, `/worker*`.
- **Secondary Platform — Netlify (`netlify.toml` + `netlify/functions/api.js`):**
  - Wraps `server/server.js` with `serverless-http` and mirrors static/SPA redirects. Should be retained separately while keeping Vercel as primary.

---

## 7. Duplicate & Unused Files

### 7.1 Frontend Duplication (`apps/portal/src` vs `apps/admin/src`)
- **21 byte-for-byte identical files** (including `config/firebase.ts`, `config/google.ts`, `context/AuthContext.tsx`, `components/CookieConsent.tsx`, `CookiePreferences.tsx`, `CookieSettings.tsx`, `ProtectedRoute.tsx`, `RightSideVideoPanel.tsx`, `ControlRoomWorkspace.tsx`, `ThemeToggle.tsx`, `pages/ClientRegister.tsx`, `utils/apiClient.ts`, `utils/cookieConsent.ts`, `utils/registrationValidation.ts`, `index.css`).
- **15 diverged copies** (`AppContext.tsx`, `GoogleAuthButton.tsx`, `ClientLogin.tsx`, `WorkerLogin.tsx`, `AdminLogin.tsx`, `GoogleCompleteRegister.tsx`, `PortalSelector.tsx`, `AuthService.ts`, `PdfInvoiceModal.tsx`, `types/index.ts`, etc.).
- **Dead pages in `apps/portal/src/pages/`:** `AdminDashboard.tsx`, `ClientDashboard.tsx`, `WorkerDashboard.tsx`, `LandingPage.tsx` (also unused in `apps/admin`).

### 7.2 Duplicated Media Assets
- `background-video.mp4` (7.3 MB) is duplicated across root, `assets/`, `assets/videos/`, `portal-login/public/videos/`, `apps/website/`, `apps/portal/public/`, and `apps/admin/public/` (~15+ copies).
- `LOGOO.png`, `syed.jpg`, `rishi.png`, `rishigesh.jpeg`, `pushparaj.png`, `mobile_app.jpg`, `robot-auth-bg.*` are duplicated across `apps/website/`, `apps/portal/public/`, and `apps/admin/public/`.

### 7.3 Obsolete / Unreferenced Root Files
- `clean-pages-theme.js`, `fix-app.js`, `remove-theme.js` (one-off migration scripts with hardcoded `Z:/` paths, unreferenced anywhere).
- `js/app.js` (stale 754-line copy of `apps/website/js/app.js`, unreferenced).
- `portal-login/` (contains only a single 7.3 MB video file).
- `apps/website/css/*.txt` (4 leftover snippet files) & `apps/website/assets/**/Thumbs.db`.

---

## 8. Security Problems Identified (Priority Order)

### Critical / High
1. **Unauthenticated Payment Verification & Signature Bypass (`server/routes/payment_api.js`, `server/routes/payments.js`):**
   - `POST /api/payment/create-order`, `/verify`, and `/webhook` lack `authenticate` and `csrfCheck`.
   - `POST /api/payment/verify` skips HMAC verification if `razorpay_signature` or `razorpay_order_id` is omitted, allowing unauthenticated subscription privilege escalation.
   - `POST /api/payments` allows any authenticated user to insert arbitrary `payments` records with `status: 'success'`, and `POST /api/payments/verify` performs no cryptographic signature verification.
   - Webhook handlers skip signature verification when `x-razorpay-signature` is absent.
2. **Hardcoded Fallback Secrets & Default Passwords:**
   - `JWT_SECRET` falls back to a static string in `security.js` and `auth.js`.
   - Razorpay keys/webhook secrets fall back to static strings in `payment_api.js` and `payments.js`.
   - `server/database/db.js` seeds hardcoded plaintext passwords for `admin_owner`, workers, and `client@company.com`, and `initializeFirestoreSync` overwrites Firestore `role` and `password` on mismatch.
3. **Missing Role / Ownership Authorization on Authenticated Routes:**
   - `server/routes/leaves.js`: Any authenticated user can list all leaves (`GET /`) and overwrite any leave (`PUT /:id`).
   - `server/routes/payroll.js`: `GET /` does not scope payslips to `req.user` when called by a `worker`.
   - `server/routes/email.js`: `POST /notify` has no `requireRole`, allowing any authenticated client/worker to send arbitrary system/admin emails.
   - `server/routes/users.js`: `GET /` returns all users (minus password) to any authenticated user, exposing PII.
   - `server/routes/messages.js`: `GET /` returns all messages globally; `POST /` trusts `req.body.senderId` without binding to `req.user`.

### Medium
4. **Unauthenticated AI Endpoints (`server/routes/ai.js`, `server/routes/chat.js`):** No `authenticate` or dedicated AI rate limiter; `zenora-generate` triggers 4 parallel LLM calls per request.
5. **Static OTP Bypass (`server/routes/auth.js`):** `POST /verify-mobile-otp` accepts `'4012'` unconditionally (even in production) and stores OTPs in unbounded `global.mockMobileOtps`.
6. **File Upload Risks (`server/routes/upload.js`):** Allows `.svg` and `.html` (Stored XSS risk), calls `firebaseFile.makePublic()` (bypassing `/uploads` auth), and writes unconditionally to local disk before Firebase (breaks on read-only Vercel `/var/task`).
7. **Shallow XSS Sanitizer & Mass Assignment:** `xssSanitizer` only sanitizes top-level properties; multiple `POST`/`PUT` routes spread `...req.body` directly into DB records.
8. **Error & Health Information Disclosure:** Route `catch` blocks return raw `error.message`; `/health` exposes `process.memoryUsage()`.

---

## 9. Missing Functionality & Architectural Gaps

1. **Shared Workspace Packages (`packages/shared`, `packages/ui`, `packages/config`):** No shared package exists yet; 21+ files are copy-pasted between `apps/portal` and `apps/admin`.
2. **Modular Backend Layers (`server/src/`):** Backend lacks `controllers/`, `services/`, `repositories/`, `validators/`, and `modules/` separation.
3. **Environment Validation:** Missing startup validation for required secrets (`JWT_SECRET` in production, Firebase/Google config warnings).
4. **Testing & Documentation:** Only `scripts/test_registration_auth.js` is structured as an automated test suite; `tests/` and `docs/` (`SYSTEM_ARCHITECTURE.md`, `API_DOCUMENTATION.md`, `FIRESTORE_SCHEMA.md`, `SECURITY.md`, `DEPLOYMENT_GUIDE.md`, `PROJECT_WORKFLOW.md`) do not exist yet.

---

## 10. Proposed Phased Migration Plan

To preserve 100% of existing functionality, URLs, Vercel/Netlify routing, and user data, migration will execute in **small, verifiable, Git-checkpointed phases**:

| Phase | Scope | Key Actions | Verification |
|---|---|---|---|
| **Phase 2** | **Root Cleanup & Shared Packages** | Archive obsolete root scripts (`clean-pages-theme.js`, `fix-app.js`, `remove-theme.js`, `js/app.js`, `portal-login/`) into `scripts/archive/` (after verifying zero refs). Create `packages/shared` (validation, cookieConsent, apiClient, constants, types) and `packages/ui` (ThemeToggle, CookieConsent, CookiePreferences, CookieSettings, RightSideVideoPanel, GoogleAuthButton, ProtectedRoute) and wire into `package.json` workspaces. | `npm run build` + TypeScript checks |
| **Phase 3** | **Frontend Modularization** | Remove dead dashboard pages from `apps/portal` (fixes `AdminDashboard.tsx` TS errors in portal). Reorganize `apps/portal/src` and `apps/admin/src` into feature modules (`features/authentication`, `features/client`, `features/worker`, `features/deliveries`, etc.) and split monolithic `AppContext.tsx`. Keep `apps/website` static HTML/CSS/JS intact while cleaning `.txt`/`Thumbs.db` junk. | `tsc --noEmit`, Vite builds for `portal` & `admin`, route/asset checks |
| **Phase 4** | **Backend Modularization & Security Hardening** | Reorganize `server/` into `server/src/{config,middleware,modules,repositories,services,utils,app.js,index.js}` while keeping `server/server.js` as a thin compatibility shim for `api/index.js` & `netlify/functions/api.js`. Fix all Critical/High security issues: secure `payment_api.js` & `payments.js`, enforce RBAC/ownership on `leaves`, `payroll`, `email`, `users`, `messages`, remove static `'4012'` OTP bypass, harden `upload.js` (remove `.svg`/`.html`, use `/tmp` or memory buffer on Vercel), and add centralized error/env validation. | `scripts/test_registration_auth.js` + new API/RBAC/payment security tests |
| **Phase 5** | **Database & Config Organization** | Split `server/database/db.js` into `server/src/config/firebase.js` + repositories, document Firestore collections/indexes/rules under `database/`, and centralize env validation in `server/src/config/env.js`. | Startup & offline/Firestore sync tests |
| **Phase 6** | **Testing, Docs & Deployment Verification** | Organize automated tests under `tests/` (`authentication/`, `api/`, `unit/`), verify `vercel.json` & `netlify.toml` rewrites, and write all documentation under `docs/` and `README.md`. | Full test suite + production builds |
