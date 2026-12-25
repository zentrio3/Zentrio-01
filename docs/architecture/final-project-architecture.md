# Zentrio — Final Project Architecture & Standardization Plan

> **Audit Date:** 2026-12-02  
> **Repository:** `C:\Users\sanan\Desktop\zentrio`  
> **Platform Identity:** Unified Zentrio company platform (Public Website, Client/Worker Portal, Admin Dashboard, and Express/Firestore Backend).

---

## 1. Current Architecture (Observed State)

### 1.1 Entry Points
- **Public Website (`apps/website/`):** Static HTML/CSS/Vanilla JS (`apps/website/index.html` + `apps/website/pages/*.html`, `css/*.css`, `js/*.js`). Served statically by Express (`server/server.js`), Vercel (`vercel.json`), and Netlify (`netlify.toml`).
- **Portal SPA (`apps/portal/`):** React 19 + Vite 8 + TypeScript (`apps/portal/src/main.tsx` -> `App.tsx`, `base: '/portal/'`). Currently serves authentication & onboarding routes (`/login`, `/register`, `/signup`, `/client-login`, `/worker-login`, `/admin-login`, `/client-register`, `/google-register`, `/portal-selector`, `/reset-password`, `/verify-email`) and redirects authenticated dashboard states (`client-dashboard`, `worker-dashboard`, `admin-dashboard`) to `/admin/`.
- **Admin & Operations SPA (`apps/admin/`):** React 19 + Vite 8 + TypeScript (`apps/admin/src/main.tsx` -> `App.tsx`, `base: '/admin/'`). Currently hosts `ClientDashboard`, `WorkerDashboard`, and `AdminDashboard` (including Owner tabs `OwnerDeliveryReviewsTab`, `OwnerWorkAssignmentsTab`) behind `ProtectedRoute`, plus auth pages.
- **Backend Server (`server/server.js`):** Main Express application (also wrapped by root `server.js`, `api/index.js`, `server/api/index.js`, and `netlify/functions/api.js`). Mounts 19 route modules (`server/routes/*`) and 6 service modules (`server/services/*`).

### 1.2 Workspaces & Lockfiles
- **Root `package.json`:** `"name": "zentrio-ai-startup"`, `"workspaces": ["apps/admin", "apps/portal", "packages/*"]`.
- **Shared Packages (Already Extracted):**
  - `packages/shared/` (`@zentrio/shared`): `registration-validation.ts`, `api-client.ts`, `cookie-consent.ts`.
  - `packages/ui/` (`@zentrio/ui`): `CookieConsent.tsx`, `CookiePreferences.tsx`, `CookieSettings.tsx`, `RightSideVideoPanel.tsx`, `ThemeToggle.tsx`.
- **Nested Lockfile Issue:** `apps/admin/package-lock.json` and `apps/portal/package-lock.json` still exist alongside root `package-lock.json` (violating the single root `package-lock.json` standard).

### 1.3 Duplicate, Obsolete & Misplaced Files Still Present
- **Scheduled in `scripts/cleanup_obsolete_files.ps1` (24 files + 6 empty dirs, verified unused):** `clean-pages-theme.js`, `fix-app.js`, `remove-theme.js`, `js/app.js`, `portal-login/`, `assets/`, `apps/portal/public/REMOVE_THE_LOGIN_PORTAL_FROM_T.mp4`, `apps/portal/public/Pushparaj photo.png`, space-named `background video.mp4` copies, `apps/*/.env.example.txt`, `apps/website/css/*.txt`, `Thumbs.db`, and unrouted `apps/portal/src/pages/{AdminDashboard,ClientDashboard,WorkerDashboard,LandingPage}.tsx`.
- **Manual Review Media:** Root `REMOVE_THE_LOGIN_PORTAL_FROM_T.mp4` and `background-video wm.mp4`, plus `apps/admin/src/pages/LandingPage.tsx`.
- **Remaining Code Duplication:** `apps/portal/src` and `apps/admin/src` still maintain separate copies of `config/firebase.ts`, `config/google.ts`, `context/AuthContext.tsx`, `components/GoogleAuthButton.tsx`, `components/ProtectedRoute.tsx`, `services/AuthService.ts`, and `AppContext.tsx` (2,308 vs 2,718 lines).
- **Files That Must Remain in Current Locations:**
  - `.env`, `.env.example`, `.gitignore`, `package.json`, `package-lock.json`, `nodemon.json`
  - `vercel.json`, `api/index.js`, `netlify.toml`, `netlify/functions/api.js`
  - `server.js`, `server/server.js`, `server/api/index.js`
  - `background-video.mp4` (root, referenced directly by `vercel.json`)
  - `database/backups/*.json` (used for local fallback & Vercel `/tmp` seeding)

---

## 2. Proposed Final Directory Tree

```text
zentrio/
├── api/
│   └── index.js                      # Vercel serverless adapter -> server/server.js
├── apps/
│   ├── website/                      # Public company website (static HTML/CSS/JS)
│   │   ├── assets/                   # Website images, videos, publicity media
│   │   ├── css/
│   │   ├── js/
│   │   ├── pages/
│   │   ├── index.html
│   │   └── manifest.json
│   ├── portal/                       # Client & Worker portal + auth/onboarding SPA (base: /portal/)
│   │   ├── public/
│   │   ├── src/
│   │   │   ├── components/
│   │   │   ├── config/
│   │   │   ├── context/
│   │   │   ├── pages/
│   │   │   ├── services/
│   │   │   ├── types/
│   │   │   └── utils/
│   │   ├── package.json
│   │   ├── tsconfig.app.json
│   │   └── vite.config.ts
│   └── admin/                        # Administration & Owner dashboard SPA (base: /admin/)
│       ├── public/
│       ├── src/
│       │   ├── components/
│       │   ├── config/
│       │   ├── context/
│       │   ├── pages/
│       │   ├── services/
│       │   ├── types/
│       │   └── utils/
│       ├── package.json
│       ├── tsconfig.app.json
│       └── vite.config.ts
├── packages/
│   ├── shared/                       # @zentrio/shared (validation, apiClient, cookieConsent, config helpers)
│   └── ui/                           # @zentrio/ui (shared React components)
├── server/                           # Main Express backend
│   ├── api/index.js                  # Serverless re-export
│   ├── database/db.js                # Firestore + local JSON backup persistence
│   ├── middleware/security.js        # JWT auth, RBAC, CSRF, CORS, rate limiting, XSS, audit logs
│   ├── routes/                       # Express REST API routes
│   ├── services/                     # AI, Email, SEO, Telegram, Workflow, Zenora services
│   └── server.js                     # Express entrypoint
├── database/
│   └── backups/                      # JSON backup/seed files for offline & serverless /tmp mode
├── docs/
│   └── architecture/                 # Architecture, audit, structure, and cleanup docs
├── netlify/
│   └── functions/api.js              # Netlify Functions adapter (serverless-http)
├── scripts/                          # Maintenance, cleanup, and automated test suites
├── .env                              # Local secrets (gitignored)
├── .env.example                      # Safe placeholder template
├── .gitignore
├── netlify.toml
├── nodemon.json
├── package.json                      # Single root package.json (workspaces: apps/*, packages/*)
├── package-lock.json                 # Single root package-lock.json
├── README.md
├── server.js                         # Root shim -> server/server.js
└── vercel.json                       # Primary Vercel deployment configuration
```

---

## 3. Directory Responsibilities

| Directory | Responsibility |
|---|---|
| `apps/website/` | Public marketing pages, pricing, project showcase, contact/feedback forms, and legal pages (`/privacy-policy`, `/terms-of-service`, `/refund-policy`). |
| `apps/portal/` | Authentication entry (`/login`, `/register`, `/google-register`, `/reset-password`) and client/worker portal entry. |
| `apps/admin/` | Operational dashboards (`AdminDashboard`, `WorkerDashboard`, `ClientDashboard`), delivery reviews, work assignments, chat, and invoicing. |
| `packages/shared/` | Shared TypeScript validation (`registrationValidation`), CSRF fetch interceptor (`installSecureApiFetch`), and cookie consent helpers. |
| `packages/ui/` | Shared React UI components (`CookieConsent`, `CookiePreferences`, `CookieSettings`, `RightSideVideoPanel`, `ThemeToggle`). |
| `server/` | Express REST API, authentication/RBAC, Razorpay verification, file uploads, AI/email/Telegram integrations, and static/SPA fallback serving. |
| `api/` | Vercel serverless function adapter exporting `server/server.js`. |
| `netlify/` | Netlify Functions adapter wrapping `server/server.js` via `serverless-http`. |
| `database/` | Local JSON backups and Vercel `/tmp` seed data for 16 Firestore collections. |
| `docs/` | Architecture, audit, structure, and cleanup documentation. |
| `scripts/` | Automated security/auth regression tests (`test_security_hardening.js`, `test_registration_auth.js`) and safe cleanup scripts (`cleanup_obsolete_files.ps1`). |

---

## 4. Application-to-Backend Communication

- **Local Development:** `apps/portal` and `apps/admin` run Vite dev servers and proxy `/api/*` requests to `http://localhost:3000` (`vite.config.ts`).
- **Production:** Both SPAs issue same-origin relative requests (`/api/...` and `/admin/payments|revenue|refunds|subscriptions`), routed by `vercel.json` / `netlify.toml` to the Express API.
- **CSRF & Cookie Transport:** `installSecureApiFetch()` (in `@zentrio/shared`) ensures `credentials: 'include'` on all API calls, fetches `/api/auth/csrf-token` before mutating requests when `csrfToken` cookie is absent, and attaches the `X-CSRF-Token` header.
- **CORS & Origin Enforcement:** `corsMiddleware` and `originCheck` (`server/middleware/security.js`) validate `Origin`/`Referer` against `APP_URL`, `CORS_ALLOWED_ORIGINS`, Vercel URLs, and localhost dev origins.

---

## 5. Authentication and Authorization Flow

1. **Session Mechanism:** Backend issues an `httpOnly` JWT cookie (`token`, 7-day expiry, `SameSite` + production `Secure`) signed with `JWT_SECRET` (validated on startup; no hardcoded production fallback).
2. **Manual Registration (`POST /api/auth/register`):** Validates name, email, phone, password policy, account type, organization, optional `photoURL`, and separate unchecked Terms & Privacy consent checkboxes; records consent in `consents` collection; enforces `role: 'client'`.
3. **Google Sign-Up (`POST /api/auth/google` + `POST /api/auth/google-onboard`):**
   - Verifies Google ID token via `OAuth2Client.verifyIdToken` (`iss`, `aud`, `exp`, `email_verified`).
   - Existing client accounts sign in safely without overwriting `role` or `password`.
   - New accounts receive a 15-minute, single-use, SHA-256-hashed `registrationToken` (`pending_registrations`) and must complete profile fields + explicit consent on `GoogleCompleteRegister` before user creation.
4. **Google Sign-In (`mode: 'signin'`):** Rejects unknown accounts with `404 ACCOUNT_NOT_FOUND` (`"No account found. Please sign up first."`).
5. **Email/Password Login (`POST /api/auth/login`) & Session (`GET /api/auth/me`):** Validates bcrypt hash (with optional Firebase fallback) and enforces portal role matching.
6. **RBAC:** `authenticate`, `requireRole(...)`, `isAdminUser`, and `matchesWorkerIdentity` enforce `admin` (owner/admin), `worker`, and `client` isolation across projects, tasks, deliveries, leaves, payroll, payments, users, and messages.

---

## 6. Database and Fallback Strategy

- **Primary Cloud Store:** Firebase Firestore (`getFirestore()`), Firebase Auth (`getAuth()`), and Firebase Storage (`getStorage().bucket()`), initialized in `server/database/db.js` when `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, and `FIREBASE_PRIVATE_KEY` are set.
- **In-Memory Cache + Local JSON Fallback:** `initializeFirestoreSync()` loads Firestore collections into memory and mirrors them to `database/backups/*.json` (or `/tmp/*.json` on Vercel serverless). If Firebase credentials are absent or offline, `dbHelper` operates seamlessly against the local JSON files.
- **16 Collections:** `users`, `otps`, `resets`, `pending_registrations`, `consents`, `projects`, `payments`, `messages`, `enquiries`, `tasks`, `leaves`, `payslips`, `feedbacks`, `deliveries`, `notifications`, `audit_logs`.

---

## 7. Deployment Architecture

- **Vercel (Primary):** `vercel.json` runs `npm run build`, bundles `{apps/**,server/**,database/**}` into `api/index.js`, rewrites `/api/(.*)`, `/sitemap.xml`, `/robots.txt`, and `/admin/(payments|revenue|refunds|subscriptions)` to `/api/index.js`, and serves `apps/website/`, `apps/portal/dist/`, and `apps/admin/dist/` with SPA fallbacks.
- **Netlify (Secondary):** `netlify.toml` runs `npm run build`, deploys `netlify/functions/api.js`, and mirrors static/SPA/API redirects.

---

## 8. Safe Migration Plan (Awaiting Approval)

| Step | Action | Verification |
|---|---|---|
| **Step 1** | Execute `scripts/cleanup_obsolete_files.ps1 -Execute` locally to remove the 24 verified-unused files and 6 empty directories (preserving Category B & canonical assets). | `git status`, `tsc --noEmit`, `node scripts/test_security_hardening.js` |
| **Step 2** | Consolidate lockfiles by removing `apps/admin/package-lock.json` and `apps/portal/package-lock.json` and running `npm install` at root so one `package-lock.json` governs all workspaces. | `npm run build`, `tsc --noEmit` |
| **Step 3** | Optionally consolidate remaining identical config/context/component files (`config/firebase.ts`, `config/google.ts`, `ProtectedRoute.tsx`, `AuthContext.tsx`) into `@zentrio/shared` / `@zentrio/ui` without breaking `portal` or `admin` routing. | `npm run build`, `tsc --noEmit` |
| **Step 4** | Optionally refactor `server/` internals into `config/`, `controllers/`, `services/`, `repositories/` while keeping `server/server.js`, `api/index.js`, and `netlify/functions/api.js` contracts 100% unchanged. | `node scripts/test_security_hardening.js`, `node scripts/test_registration_auth.js`, server boot check |

---

## 9. Risks & Dependencies

1. **Dashboard Routing Dependency:** `apps/portal/src/App.tsx` currently redirects authenticated users to `/admin/`, where `apps/admin` renders `ClientDashboard`, `WorkerDashboard`, and `AdminDashboard`. Moving `ClientDashboard`/`WorkerDashboard` into `apps/portal` later would require updating `vercel.json`, `netlify.toml`, `server/server.js`, `ClientLogin.tsx`, and `GoogleAuthButton.tsx` simultaneously—so keeping `/admin/` as the authenticated workspace URL is the lowest-risk path unless explicitly redesigned.
2. **Vercel Root Asset Rewrites:** `vercel.json` rewrites `/background-video.mp4` and `/logo.png` to root `background-video.mp4` and `apps/website/assets/images/LOGOO.png`. Those canonical files must never be moved without updating `vercel.json`.
3. **Production Build Verification:** Vite production builds (`npm run build`) fail inside the restricted sandbox with `EPERM` on `node_modules/.vite-temp/*` and must be verified locally outside the sandbox after each migration step.
