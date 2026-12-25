# Zentrio Platform

Production monorepo for the Zentrio AI company website, client/worker authentication portal, unified operations workspace, and Express/Firestore REST API.

---

## Repository Structure

```text
zentrio/
├── apps/
│   ├── website/          # Public company website (static HTML, CSS, Vanilla JS)
│   ├── portal/           # Auth & onboarding SPA (React 19, Vite 8, TypeScript, base: /portal/)
│   └── admin/            # Client, Worker, Admin & Owner workspace SPA (base: /admin/)
├── packages/
│   ├── shared/           # @zentrio/shared (validation, CSRF fetch client, cookie consent)
│   └── ui/               # @zentrio/ui (shared React UI components)
├── server/               # Node.js + Express REST API + Firebase/Firestore + JSON fallback
├── api/                  # Vercel serverless entrypoint
├── netlify/              # Netlify serverless wrapper
├── database/backups/     # Local JSON fallback & Vercel /tmp seed files
├── scripts/              # Automated security/auth test suites & maintenance scripts
└── docs/architecture/    # Audit, project structure, and cleanup reports
```

See [docs/architecture/project-structure.md](docs/architecture/project-structure.md) for full details.

---

## Setup & Installation

1. **Prerequisites**: Node.js `>=18.0.0` and npm.
2. **Install dependencies**:
   ```bash
   npm install
   ```
3. **Environment variables**:
   Copy `.env.example` to `.env` and fill in your credentials (never commit `.env`):
   - **Server**: `PORT`, `NODE_ENV`, `APP_URL`, `JWT_SECRET` (required in production, min 16 chars)
   - **Firebase Admin**: `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY`, `FIREBASE_STORAGE_BUCKET`, `FIREBASE_API_KEY`
   - **Google Auth**: `GOOGLE_CLIENT_ID`, `VITE_GOOGLE_CLIENT_ID`
   - **Payments**: `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`
   - **Email / AI**: `EMAIL_USER`, `EMAIL_PASS`, `NVIDIA_API_KEY`, `GROQ_API_KEY`

---

## Development, Build & Test Commands

```bash
# Start backend API + static website server (port 3000)
npm start
npm run dev

# Start frontend dev servers (in separate terminals)
npm --workspace=apps/portal run dev
npm --workspace=apps/admin run dev

# Build portal and admin workspaces
npm run build

# Run automated security and authentication test suites
node scripts/test_security_hardening.js
node scripts/test_registration_auth.js
```

---

## Deployment

- **Vercel (Primary)**: Configured via `vercel.json` and `api/index.js`. Runs `npm run build`, serves `apps/website`, `apps/portal/dist`, and `apps/admin/dist`, and routes `/api/*` to the serverless Express app.
- **Netlify (Secondary)**: Configured via `netlify.toml` and `netlify/functions/api.js`.
