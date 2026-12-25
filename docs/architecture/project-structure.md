# Zentrio — Project Structure & Architecture

## 1. Repository Directory Tree

```text
zentrio/
├── api/
│   └── index.js                          # Vercel serverless API entrypoint -> server/server.js
├── apps/
│   ├── website/                          # Public company website (static HTML/CSS/JS)
│   │   ├── assets/                       # Website images, videos, publicity media
│   │   ├── css/                          # Modular stylesheets
│   │   ├── js/                           # Vanilla JS modules (app, chatbot, cookie-consent, etc.)
│   │   ├── pages/                        # Subpages (contact, pricing, project, feedback, legal)
│   │   ├── index.html
│   │   └── manifest.json
│   ├── portal/                           # Auth & Portal Entry SPA (React 19 + Vite 8 + TS, base: /portal/)
│   │   ├── public/                       # Static public assets for /portal/
│   │   ├── src/
│   │   │   ├── components/               # Portal UI components (re-exports shared UI from @zentrio/ui)
│   │   │   ├── config/                   # Firebase & Google Identity config
│   │   │   ├── context/                  # AppContext & AuthContext
│   │   │   ├── pages/                    # Login, Register, GoogleCompleteRegister, ResetPassword, VerifyEmail
│   │   │   ├── services/                 # AuthService
│   │   │   ├── types/                    # TypeScript interfaces
│   │   │   └── utils/                    # Re-exports shared utilities from @zentrio/shared
│   │   ├── tsconfig.app.json
│   │   └── vite.config.ts
│   └── admin/                            # Unified Client/Worker/Admin/Owner Workspace SPA (base: /admin/)
│       ├── public/                       # Static public assets for /admin/
│       ├── src/
│       │   ├── components/               # Workspace tabs, ChatWorkspace, PdfInvoiceModal, @zentrio/ui re-exports
│       │   ├── config/                   # Firebase & Google Identity config
│       │   ├── context/                  # AppContext & AuthContext
│       │   ├── pages/                    # ClientDashboard, WorkerDashboard, AdminDashboard, auth pages
│       │   ├── services/                 # AuthService, zipWriter
│       │   ├── types/                    # TypeScript interfaces
│       │   └── utils/                    # Re-exports shared utilities from @zentrio/shared
│       ├── tsconfig.app.json
│       └── vite.config.ts
├── packages/
│   ├── shared/                           # @zentrio/shared — Shared validation, API client, cookie consent
│   │   ├── src/
│   │   │   ├── utils/
│   │   │   │   ├── api-client.ts         # CSRF-aware fetch interceptor (installSecureApiFetch)
│   │   │   │   └── cookie-consent.ts     # Cookie consent storage, runtime enforcement & modal trigger
│   │   │   ├── validation/
│   │   │   │   └── registration-validation.ts  # Shared form & password strength validators
│   │   │   └── index.ts
│   │   └── package.json
│   └── ui/                               # @zentrio/ui — Shared React UI components
│       ├── src/
│       │   ├── components/
│       │   │   ├── CookieConsent.tsx
│       │   │   ├── CookiePreferences.tsx
│       │   │   ├── CookieSettings.tsx
│       │   │   ├── RightSideVideoPanel.tsx
│       │   │   └── ThemeToggle.tsx
│       │   └── index.ts
│       └── package.json
├── server/                               # Node.js + Express REST API
│   ├── api/index.js                      # Serverless re-export
│   ├── database/db.js                    # Firebase Admin/Firestore + local JSON backup layer
│   ├── middleware/security.js            # JWT auth, RBAC, CSRF, CORS, rate limiting, XSS, audit logs
│   ├── routes/                           # 19 REST API route modules
│   ├── services/                         # AI, Email, SEO, Telegram, Workflow, Zenora services
│   └── server.js                         # Express app setup, middleware, static mounts, SPA fallbacks
├── database/
│   └── backups/                          # Local JSON fallback & Vercel /tmp seed files
├── docs/
│   └── architecture/                     # Audit, structure, and cleanup documentation
├── netlify/
│   └── functions/api.js                  # Netlify serverless wrapper
├── scripts/                              # Automated test suites, cleanup script, & verification helpers
├── .env.example                          # Environment variable template (placeholders only)
├── netlify.toml                          # Netlify deployment configuration
├── nodemon.json                          # Backend dev watcher configuration
├── package.json                          # Root npm workspaces & scripts
├── server.js                             # Root entry shim -> server/server.js
└── vercel.json                           # Primary Vercel deployment & rewrite configuration
```

---

## 2. Folder & Package Responsibilities

- **`apps/website`**: Public marketing pages, legal pages (`/privacy-policy`, `/terms-of-service`, `/refund-policy`), chatbot widget, and cookie consent banner. Served statically by Express and Vercel/Netlify rewrites.
- **`apps/portal`**: Lightweight authentication & onboarding SPA (`/login`, `/register`, `/signup`, `/client-login`, `/worker-login`, `/admin-login`, `/google-register`, `/reset-password`, `/verify-email`). Redirects authenticated dashboard routes to `/admin/`.
- **`apps/admin`**: Full operational workspace SPA for Clients, Workers, Admins, and Owners (`ClientDashboard`, `WorkerDashboard`, `AdminDashboard`, deliveries, assignments, chat, and invoices).
- **`packages/shared` (`@zentrio/shared`)**: Framework-agnostic TypeScript utilities (`registrationValidation`, `apiClient`, `cookieConsent`) shared across `portal` and `admin`.
- **`packages/ui` (`@zentrio/ui`)**: Shared React UI components (`CookieConsent`, `CookiePreferences`, `CookieSettings`, `RightSideVideoPanel`, `ThemeToggle`) with zero app-context coupling.
- **`server/`**: Express REST API handling authentication, RBAC, project/task/delivery workflows, Razorpay payments, file uploads, and Firestore/JSON persistence.

---

## 3. Naming & Import Conventions

- **Directories**: lowercase `kebab-case` (e.g., `packages/shared`, `docs/architecture`).
- **React Components**: `PascalCase.tsx` (e.g., `GoogleCompleteRegister.tsx`, `CookieConsent.tsx`).
- **Shared Package Modules**: lowercase `kebab-case.ts` inside `packages/shared/src/` and `PascalCase.tsx` inside `packages/ui/src/components/`.
- **Imports**: Frontend apps resolve `@zentrio/shared` and `@zentrio/ui` via Vite `resolve.alias` and TypeScript `paths` in `tsconfig.app.json`. Existing relative imports (`../utils/*`, `../components/*`) re-export from the shared packages to preserve backward compatibility.
