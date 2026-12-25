# Zentrio Website — Full Content Extraction & Framework Migration Blueprint

> **Extracted:** 2026-12-04  
> **Source:** `apps/website/` + `server/` configuration & routes  
> **Structured Data File:** [website-data.json](./website-data.json)

This document packages every piece of copy, structured data, design token, interactive behavior, asset, legal disclosure, and API contract from the existing static `apps/website` site so you can rebuild it cleanly in any modern framework (e.g., Next.js, Astro, Remix, SvelteKit, or React + Vite).

---

## 1. Site Architecture & Route Map

| Route | Source File | Purpose | Sitemap Priority |
|---|---|---|---|
| `/` | `apps/website/index.html` | Landing page (Hero, About, Stats, Timeline, 6 Services, Newsletter) | `1.0` |
| `/projects` | `apps/website/pages/project.html` | 9-card case study showcase + detail modal | `0.9` |
| `/pricing` | `apps/website/pages/pricing.html` | 9 fixed-fee service tiers + 5 special offers + quote CTA | `0.9` |
| `/feedback` | `apps/website/pages/feedback.html` | Public client reviews feed + star-rating submission form | `0.8` |
| `/contact` | `apps/website/pages/contact.html` | 4-member team directory (hover/click modals) + inquiry form | `0.8` |
| `/privacy` | `apps/website/pages/privacy-policy.html` | 24-section Privacy Policy (DPDP Act 2023 aligned, `v2026-12-01`) | `0.4` |
| `/terms` | `apps/website/pages/terms-of-service.html` | 29-section Terms & Conditions (`v2026-12-01`) | `0.4` |
| `/refund-policy` | `apps/website/pages/refund-policy.html` | 8-section Refund & Cancellation Policy + eligibility table | `0.4` |
| `/preview-bg` | `apps/website/pages/preview-bg.html` | Internal background animation preview console | — |
| `/publicity` | `apps/website/publicity/index.html` | Social campaign copy & Reel storyboard | — |
| `/portal/*` | `apps/portal` | Auth SPA (`/portal/client-login`, `/portal/client-register`, etc.) | `0.6` |
| `/admin/*` | `apps/admin` | Authenticated Client/Worker/Admin workspace SPA | Disallowed in `robots.txt` |

---

## 2. Brand & Design System Tokens

Extracted from [apps/website/css/global.css](../../apps/website/css/global.css) and [apps/website/site.webmanifest](../../apps/website/site.webmanifest):

- **Theme Aesthetic:** Deep Midnight Cyber AI (`#040711` primary background, `#0a0f24` secondary, glassmorphism cards with `backdrop-filter: blur(16px)`).
- **Accent Palette:**
  - Indigo: `#6366F1`
  - Violet: `#A855F7`
  - Cyan: `#00DFD8`
  - Blue: `#3B82F6`
  - Primary Gradient: `linear-gradient(135deg, #6366F1 0%, #A855F7 50%, #00DFD8 100%)`
- **Text Colors:** `#FFFFFF` (primary), `#F1F5F9` (secondary), `#94A3B8` (muted).
- **Fonts:** `Outfit` (headings, 400–800) & `Inter` (body, 300–700) via Google Fonts.
- **Layout:** Sticky navbar (`72px`), max container `1280px` (`1440px` on `>=1600px`), radii `8px` / `14px` / `22px`.
- **Interactive Motion & Effects:**
  - **Splash Screen:** 650ms welcome splash (`#splashScreen`).
  - **Backgrounds:** Procedural hero canvas (`ZentrioNeuralBackground`), desktop-only constellation canvas (`initGlobalConstellation`), and global muted looping `/background-video.mp4` (disabled on legal pages).
  - **Scroll & Hover:** `Lenis` smooth scrolling, `GSAP` / `IntersectionObserver` scroll reveals (`.reveal-init`), and 3D perspective card tilt (max `8deg`) with cursor-tracking radial glow.

---

## 3. Extracted Content Summary (Full Values in `website-data.json`)

1. **Home Page (`/`):**
   - **Hero:** *"Build AI Solutions For The Future"* + CTAs to `/projects` and `/feedback`.
   - **About & Stats:** `2+` Years Exp, `15+` Projects Done, `99%` Happy Clients.
   - **Timeline:** `Q1 2024` (Zentrio Founded), `Q3 2025` (V2 Architecture Release), `Active` (Enterprise CRM & Vector Solutions).
   - **6 Core Services:** Web Application, Mobile Application, Chatbot & AI Assistant, Machine Learning, Data Analytics, UI & UX Design.
2. **Portfolio / Case Studies (`/projects`):**
   - 9 items (`Web Application`, `Mobile Application`, `Chatbot & AI Assistant`, `Data Analytics`, `Logo Design`, `Invitation Design`, `Project Report`, `UI & UX`, `Machine Learning`) complete with long descriptions, tech stacks, 4 key features each, 3 use cases each, timelines, reference clients, and impact metrics.
3. **Pricing Catalog (`/pricing`):**
   - 9 fixed-fee tiers in `INR` ranging from **₹999** (Invitation Design) to **₹20,000** (Machine Learning), plus 5 value guarantees (*Free Consultation*, *Fast Delivery*, *10% OFF on Second Project*, *Free Technical Support*, *Custom Solutions Available*).
   - Backend quotation engine in `server/database/db.js` (`DEFAULT_PRICING_CONFIG`) also defines 8 add-on features (₹2,000–₹5,000), 4 optional services (₹1,500–₹5,000), complexity multipliers (`basic: 0%`, `intermediate: +20%`, `advanced: +40%`), bundle discount (`BUNDLE10`), promo code (`ZENTRIO500`), and 40/30/30 milestone billing.
4. **Team Directory (`/contact`):**
   - 4 profiles (`Syed Rashid S`, `Gowri Sankar V S`, `Pushparaj B`, `Rishigesh K`) with bios, quotes, skill percentages, contact fields, and photos.
5. **Legal & Compliance (`/privacy`, `/terms`, `/refund-policy`, Cookie Consent):**
   - Versioned legal policies (`2026-12-01`) aligned with Indian law (DPDP Act 2023, IT Act 2000, Indian Contract Act 1872), Razorpay refund eligibility matrix, and a 3-category cookie consent manager (`necessary`, `analytics`, `marketing` — 180-day storage).
6. **Virtual Assistant / Chatbot (`chatbot.js` & `server/routes/chat.js`):**
   - Keyword KB (`greetings`, `about`, `services`, `pricing`, `team`, `contact`, `login_signup`, `capabilities`, `technologies`, `history_timeline`) + LLM system prompt.

---

## 4. API & Integration Contracts Needed in the New Framework

If you keep the existing Express backend (`server/server.js`) behind a new frontend framework, preserve these endpoints:

- **Auth & Session:** `GET /api/auth/me`, `GET /api/auth/csrf-token`, `POST /api/auth/logout` (cookie + `X-CSRF-Token`).
- **Lead & Review Capture:** `POST /api/contact`, `POST /api/subscribe`, `GET /api/feedback`, `POST /api/feedback`.
- **Assistant & SEO:** `POST /api/chat`, `GET /sitemap.xml`, `GET /robots.txt`.
- **Portal / Workspace Handoff:** Links to `/portal/client-login`, `/portal/client-register`, and `/admin/`.

---

## 5. Required Fixes Before Importing Data Into the New Framework

Do **not** blindly copy the flawed values from the old site into your new framework. Fix these items (also listed under `dataCleanupFlagsBeforeMigration` in [website-data.json](./website-data.json)):

1. **Unify brand identity & contact details:** Pick one official domain (`zentrio.ai` vs `zentrio-3.vercel.app`), one official contact email (`zentrio3.contact@gmail.com` vs `zentriotechnology3@gmail.com`; team uses real Gmail addresses), and replace dummy `+1 (555)` numbers and `href="#"` social links.
2. **Fix team roles & incomplete profile:** Differentiate titles instead of labeling all 4 founders `"Co-Founder & CEO"`, populate `Gowri Sankar V S`'s missing fields (`N/A` / `skills: []`), and include him in the chatbot KB.
3. **Fix stats & tech stack contradictions:** Reconcile `"15+ Projects Done"` vs `"over 80 clients"`, and update the chatbot's `technologies` answer from `"MongoDB Atlas / Mongoose"` to **Firebase Firestore**.
4. **Complete legal placeholders:** Fill in the `[Owner Confirmation Required]` brackets in Privacy Policy & Terms of Service (legal entity name, CIN/GSTIN, physical address, Grievance Officer, and Indian court jurisdiction city).
5. **Fix guest navigation UX:** In `app.js`, `initLoginInterceptor()` currently blocks unauthenticated visitors from opening `/contact`, `/feedback`, and `/signup` — in the new framework, allow guests to visit `/contact` and `/feedback` freely.
6. **Unify newsletter submission:** `pricing.html`, `project.html`, `contact.html`, and `feedback.html` had inline fake-success handlers instead of calling `POST /api/subscribe` like `index.html`. Use a single shared Newsletter component calling `POST /api/subscribe`.
7. **Bundle images locally:** Download or replace the 9 external `images.unsplash.com` URLs and remove duplicated media files before deploying.
