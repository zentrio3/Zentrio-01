# Zentrio — Project Cleanup & Deduplication Report

> **Date:** 2026-12-02  
> **Scope:** Repository-wide audit, security hardening, shared package extraction, and obsolete/duplicate file identification.

---

## 1. Duplicate Code Consolidated

Extracted identical duplicated modules from `apps/portal/src` and `apps/admin/src` into workspace packages:

- **`@zentrio/shared` (`packages/shared/src/`)**:
  - `validation/registration-validation.ts` — Centralized `COUNTRIES`, `AccountType`, `RegistrationValidationErrors`, email/phone/password validators, `getPasswordStrength`, `validateManualRegistrationForm`, and `validateGoogleCompletionForm` (supporting both `name` in `portal` and `firstName`/`lastName`/`country` in `admin`).
  - `utils/api-client.ts` — Centralized `installSecureApiFetch` (CSRF cookie initialization + `X-CSRF-Token` header + `credentials: 'include'`).
  - `utils/cookie-consent.ts` — Centralized cookie consent storage, runtime script/cookie gating, and modal event dispatch.
- **`@zentrio/ui` (`packages/ui/src/components/`)**:
  - `CookieConsent.tsx`, `CookiePreferences.tsx`, `CookieSettings.tsx`, `RightSideVideoPanel.tsx`, `ThemeToggle.tsx`.

Both `apps/portal/src/{utils,components}` and `apps/admin/src/{utils,components}` now re-export from `@zentrio/shared` and `@zentrio/ui`, eliminating ~800+ lines of duplicated code while preserving all existing relative imports.

---

## 2. Configuration Changes

- [package.json](file:///C:/Users/sanan/Desktop/zentrio/package.json): Added `"packages/*"` to `"workspaces"`.
- [apps/portal/vite.config.ts](file:///C:/Users/sanan/Desktop/zentrio/apps/portal/vite.config.ts) & [apps/admin/vite.config.ts](file:///C:/Users/sanan/Desktop/zentrio/apps/admin/vite.config.ts): Added `resolve.alias` for `@zentrio/shared` and `@zentrio/ui`.
- [apps/portal/tsconfig.app.json](file:///C:/Users/sanan/Desktop/zentrio/apps/portal/tsconfig.app.json) & [apps/admin/tsconfig.app.json](file:///C:/Users/sanan/Desktop/zentrio/apps/admin/tsconfig.app.json): Added `baseUrl` and `paths` for `@zentrio/shared` and `@zentrio/ui`.

---

## 3. Duplicate Media & Obsolete Files Identified

SHA-256 hashing across the repository identified:
- **17 copies** of `background-video.mp4` (`7,302,140` bytes, SHA-256 prefix `E8DEFCE40E4E`).
- **11 copies** of `LOGOO.png` / `logo.png` (`507,179` bytes, SHA-256 prefix `CEA68A252047`).
- **10 copies** of `robot-auth-bg.jpg` / `robot-auth-bg.webp` (`744,395` bytes, SHA-256 prefix `11AE0A530166`).
- **6 copies each** of `rishi.png`, `rishigesh.jpeg`, `syed.jpg`, `mobile_app.jpg`; **5 copies** of `pushparaj.png` (including `Pushparaj photo.png`).
- **Unreferenced legacy files**: `clean-pages-theme.js`, `fix-app.js`, `remove-theme.js`, `js/app.js`, `portal-login/`, `assets/`, `REMOVE_THE_LOGIN_PORTAL_FROM_T.mp4`, `background-video wm.mp4`, `apps/website/css/*.txt`, `apps/website/assets/**/Thumbs.db`, `apps/*/.env.example.txt`, and unrouted `LandingPage.tsx` / `portal` dashboard copies (`AdminDashboard.tsx`, `ClientDashboard.tsx`, `WorkerDashboard.tsx`).

**Sandbox Note:** File deletion (`Remove-Item`) is blocked with `Access to the path is denied` inside this execution sandbox. All 26 verified-unused paths have been placed in [scripts/cleanup_obsolete_files.ps1](file:///C:/Users/sanan/Desktop/zentrio/scripts/cleanup_obsolete_files.ps1) for safe one-command execution locally. Canonical assets referenced by `vercel.json` (`/background-video.mp4`, `apps/website/assets/*`, `apps/portal/public/*`, `apps/admin/public/*`) are preserved.

---

## 4. Security Improvements Preserved & Verified

- HTTP-only JWT session cookies (`token`) + double-submit CSRF (`csrfToken` + `X-CSRF-Token`), verified in `server/middleware/security.js` and `server/routes/auth.js`.
- No hardcoded `JWT_SECRET` in production; no static `'4012'`/`'123456'` OTP bypasses; no startup password overwrites in `db.js`.
- Razorpay `create-order`, `verify`, and `webhook` require authentication/HMAC-SHA256 signatures with `timingSafeEqualStrings`.
- RBAC & ownership enforced on `leaves`, `payroll`, `email`, `users`, and `messages`.
- `.html`, `.htm`, `.svg` blocked in `upload.js` and GCS `makePublic()` replaced with signed URLs.

---

## 5. Tests Executed & Actual Results

| Check | Result | Notes |
|---|---|---|
| `node scripts/test_security_hardening.js` | **15/15 passed** | Offline mode; tested payment auth/HMAC/webhooks, RBAC, OTP bypass removal, upload blocking. |
| `node scripts/test_registration_auth.js` | **18/18 passed** | Offline mode with mocked `OAuth2Client.verifyIdToken`; tested manual & Google registration, consent, single-use tokens, login. |
| `tsc -p apps/admin/tsconfig.app.json --noEmit` | **0 errors** | Passed after `@zentrio/shared` & `@zentrio/ui` migration. |
| `tsc -p apps/portal/tsconfig.app.json --noEmit` | **0 errors in active files** | Only pre-existing JSX errors in unused `apps/portal/src/pages/AdminDashboard.tsx` (scheduled for removal in `cleanup_obsolete_files.ps1`). |
| `node -e "require('./server/server.js')"` | **Loaded & booted** | Express app initialized and listened on port 3001. |
| `npm.cmd run build` (Vite production builds) | **Blocked in sandbox** | Vite fails in sandbox with `EPERM` writing `node_modules/.vite-temp/*`. Run locally outside sandbox to verify production bundles. |

---

## 6. Outstanding Issues

1. Run `.\scripts\cleanup_obsolete_files.ps1` locally to delete the 26 unreferenced/obsolete files that were blocked from deletion in the sandbox.
2. Run `npm run build` locally outside the sandbox to verify `apps/admin` and `apps/portal` Vite production bundles.
3. Deduplicate remaining Vite `public/` media copies only if `vercel.json` rewrites are updated simultaneously; current canonical paths are preserved for zero-downtime deployment compatibility.
4. Backend medium-severity items (AI endpoint auth/rate-limiting, recursive nested-object sanitization in `xssSanitizer`, and modularizing `server/routes/` into `controllers/` & `repositories/`) remain ready for the next approved phase.
