# MarketPulse — AI-Powered B2B Sales & Marketing Intelligence Platform

> **Project Status**: **Part 15 — Final Security Hardening, End-to-End Verification & Production Readiness Review Complete** — `apps/api` (Express v5 + Mongoose `rs0` + `/api/v1/health` + Swagger + Part 07A–07C auth & RBAC + Part 08 Leads Pipeline API + Part 09 Companies, Contacts & Lead Link/Verify Company APIs + Part 10 Activities Ingestion & Deterministic Intent Scoring Engine + Part 11 Campaigns, `CampaignAccounts`, Manual Lead/ERP Enquiry Attribution & Performance Aggregation APIs + Part 12 RBAC-scoped Analytics Aggregation APIs + Part 13 Tasks CRUD/Completion, In-Process Due-Soon Scheduler, Persistent Notifications API & Cookie-Authenticated Socket.IO `/api/v1/socket.io` + Part 14/14B Optional AI Account Intelligence `POST /api/v1/ai/query` with `none`/`fallback`/`ollama`/`gemini` provider adapter & 5 RBAC-scoped read-only tools + Part 15 CORS/Socket.IO origin isolation & E2E verification), `apps/web` (MarketPulse CRM), and `apps/erp-demo` (NexusERP B2B jewellery ERP website) are implemented, built, and verified against `marketpulse_test`.

**MarketPulse** is an educational, local-first, full-stack MERN application (`JavaScript`) inspired by B2B Account-Based Marketing (ABM), Go-To-Market (GTM), and sales intelligence workflows. It demonstrates modular-monolith backend architecture, MongoDB data modeling with ACID transactions, cookie-based authentication with rotating refresh tokens and CSRF protection, role-based access control, real-time notifications, and optional provider-independent AI integration.

---

## Problem Statement

B2B sales and marketing teams often operate with fragmented account records, disconnected website engagement signals, manual lead qualification, and limited visibility into which target accounts are actively evaluating their product. MarketPulse models a unified revenue intelligence platform that connects prospect website activity, deterministic buying-intent scoring, targeted ABM campaigns, pipeline management, and executive analytics inside one local-first system.

## Project Objectives & Intended Users

### Core Objectives
- Demonstrate a clean **Modular Monolith** MERN architecture with strict layer separation (`Route -> Middleware -> Validation -> Controller -> Service -> Model -> MongoDB`).
- Capture simulated buyer activity from a separate demonstration ERP website (`apps/erp-demo`) and compute deterministic **Buying Intent Scores** (`0–100`).
- Enforce **backend-authoritative security** across authentication, CSRF, RBAC, resource ownership, and strict input validation.
- Deliver **persistent + real-time notifications** via MongoDB and room-scoped Socket.IO.
- Support **optional, provider-independent AI Account Intelligence** while keeping the core platform 100% functional without any AI provider.
- Run **100% locally** with zero mandatory paid databases, cloud hosting, or external APIs.

### Intended Users (4 Backend-Enforced Roles)
- **Admin**: Full platform administration, user provisioning, role assignment, and account activation/deactivation.
- **Sales Manager**: Platform-wide sales visibility, account/lead assignment and reassignment, and team performance analytics.
- **Sales Representative**: Account and lead management scoped strictly to owned companies (`Company.owner`) and assigned leads (`Lead.assignedTo`).
- **Marketing Manager**: ABM campaign creation, criteria-based target account selection, and campaign attribution analytics (read-only access to eligible accounts/contacts).

---

## Planned Features & Implementation Status

| Capability | Status | Summary |
| --- | --- | --- |
| **Account & Contact Management** | Implemented (Part 09) | Company profiles (`prospect`/`customer`/`inactive`), `owner` assignment, soft archival, Company Detail workspace (`/companies/:id`), stakeholder directory (`/contacts`) with atomic single-primary-contact enforcement, and searchable selectors + Link/Verify Company integration in Leads. |
| **ERP Demo & Activity Tracking** | Implemented (Part 10) | Standalone ERP site (`apps/erp-demo`) emitting idempotent visitor events via explicit `demoCompanyId` switcher or verified corporate email-domain matching, with unverified enquiry fallback. |
| **Buying Intent Scoring Engine** | Implemented (Part 10) | All-time deterministic point accumulation (`0–100`, `Low`/`Medium`/`High`) with repeated-visit detection, transactional recalculation, and CRM Company Activity Timeline. |
| **Lead Pipeline** | Implemented (Part 08) | 7-stage canonical pipeline (`new`, `contacted`, `qualified`, `proposal`, `negotiation`, `converted`, `lost`), backend transition validation, RBAC scoping, and `/leads` + `/leads/:id` CRM UI. |
| **ABM Campaigns** | Implemented (Part 11) | Campaign lifecycle (`draft`, `active`, `paused`, `completed`, `archived`), audience filtering, transactional `CampaignAccounts` enrollment, P6/Option B manual Lead & ERP enquiry attribution (`PATCH /api/v1/leads/:id/campaign`), and aggregated performance metrics on `/campaigns` & `/campaigns/:id`. |
| **Analytics Dashboard** | Implemented (Part 12) | On-demand RBAC-scoped MongoDB aggregations (`/api/v1/analytics/*`), UTC date-range filters (`7d`, `30d`, `90d`, `this_year`, `custom`), Recharts visualizations, and paginated recent activity feed on `/analytics`. |
| **Tasks & Real-Time Notifications** | Implemented (Part 13) | Follow-up tasks linked to Companies/Leads (`/api/v1/tasks`), dynamic overdue calculation, 15m/10s-startup in-process due-soon scheduler (`task_due_soon:${taskId}:${dueDateISO}`), persistent recipient-only notifications (`/api/v1/notifications`), and post-commit Socket.IO (`/api/v1/socket.io`) delivery to `/tasks` & `/notifications`. |
| **Optional AI Account Intelligence** | Implemented (Part 14 & 14B) | Provider-independent `POST /api/v1/ai/query` (`none` default, `fallback`, local `ollama`, or `gemini` via server-side `GEMINI_API_KEY` + `x-goog-api-key`), 5 RBAC-scoped read-only tools, prompt-injection & output sanitization, and CRM `AI Assistant` slide-over drawer. |

---

## Technology Stack & Rationale

| Layer | Technology | Rationale |
| --- | --- | --- |
| **Frontend (CRM & ERP Demo)** | React.js, JavaScript, Vite, Tailwind CSS | Fast local HMR, feature-oriented SPA structure, and consistent design tokens (`Inter` + `tabular-nums`). |
| **Data Visualization** | Recharts | Declarative React charts suited for B2B pipeline and campaign analytics. |
| **Backend** | Node.js (LTS), Express.js, JavaScript | Transparent layered modular monolith without premature microservices overhead. |
| **Database** | Local MongoDB Community Edition (`rs0`) + Mongoose | Document model with aggregation pipelines, strict schemas, and ACID multi-document transactions. |
| **Auth & Security** | `HttpOnly` JWT + rotating opaque refresh tokens, `bcrypt`, `helmet`, Signed Double-Submit CSRF | Prevents `localStorage` token theft, enforces token reuse detection, and protects unsafe cookie requests. |
| **Real-Time** | Socket.IO | Authenticated WebSocket push delivery scoped strictly to `user:<id>` rooms. |
| **API Documentation** | OpenAPI 3.0 / Swagger | Interactive, API-first endpoint contract documentation. |
| **Testing** | Vitest, Supertest, React Testing Library | Unified fast test runner across frontend and backend against an isolated `marketpulse_test` DB. |
| **Optional Local AI** | Ollama (`localhost:11434`) or Local Fallback | Zero-cost local LLM option; core platform requires no AI provider. |

---

## High-Level Architecture

MarketPulse is designed as a **Monorepo** (`D:\MarketBase`) with clear trust and origin boundaries:

1. **MarketPulse CRM (`apps/web`, `localhost:5173`)**: Feature-oriented React SPA communicating with `/api/v1` via `HttpOnly` cookies + `X-CSRF-Token` and Socket.IO.
2. **ERP Demo Website (`apps/erp-demo`, `localhost:5174`)**: Separate-origin fictional ERP site sending unauthenticated public events to `/api/v1/activities/ingest` (zero CRM cookies).
3. **Express Modular Monolith (`apps/api`, `localhost:5000`)**: Domain-oriented modules (`auth`, `users`, `companies`, `contacts`, `leads`, `activities`, `intent`, `campaigns`, `analytics`, `tasks`, `notifications`, `ai`) + in-process task scheduler.
4. **Local MongoDB (`localhost:27017`, `rs0`)**: Stores **10 collections** — `Users`, `RefreshTokens`, `Companies`, `Contacts`, `Leads`, `Activities`, `Campaigns`, `CampaignAccounts`, `Tasks`, and `Notifications`.

> **Diagrams**: Full Mermaid system architecture, 10-collection ER diagram, and transactional ERP event-flow sequence diagram are documented in [ARCHITECTURE.md](./ARCHITECTURE.md) (Sections 1.4, 6.4, and 9.3).

---

## Security & Authorization Overview

- **Admin-Controlled Provisioning (No Public Registration)**: Users are created exclusively by an `Admin` (`POST /api/v1/users`). First-Admin setup uses a local CLI bootstrap script with no hardcoded credentials.
- **Cookie Auth, Rotation & Cross-Tab Concurrency *(Approved Design)***: Short-lived `HttpOnly` JWT access tokens (`15m`) pair with SHA-256-hashed rotating opaque refresh tokens (`7d`). Browser-side cross-tab coordination requires the **Web Locks API** (`navigator.locks`) alongside same-tab `refreshPromise` and non-sensitive `BroadcastChannel` timestamps (never tokens or credentials); if `navigator.locks` is unavailable, automatic refresh fails safely with an actionable user message rather than silently falling back to an in-tab-only mutex. Backend security enforcement remains unconditional: atomic rotation and strict token-reuse detection revoke the entire token family with zero grace period, and `iat` (Unix seconds) is normalized against `passwordChangedAt` on verification.
- **CSRF & CORS**: Signed Double-Submit `X-CSRF-Token` + `Origin`/`Referer` validation protect unsafe cookie-authenticated requests. CORS allowlists exact origins with zero wildcard `*` credentials.
- **Strict Validation & NoSQL Defense**: Endpoints reject unexpected fields (`400`) by default, validate strict per-event activity metadata, allowlist filter/sort fields, and construct queries server-side without corrupting legitimate text (`$`, `.`).
- **Socket.IO Authorization**: Handshake cookie auth + personal `user:<userId>` rooms only (no broad role-room broadcasts of sensitive records).

---

## ERP Activity Tracking, Intent Scoring & Campaign Attribution

### ERP Identity & Intent Scoring
- **Honest Demo Identification & Corporate Email Attribution *(Approved Option B)***: IP addresses are never used to guess B2B company identities. Simulated browsing uses a validated `demoCompanyId` switcher (`isDemoAccount: true`, `isVerifiedCompany: true`). On `contact_submission` without `demoCompanyId`, normalized corporate email domains (excluding consumer domains) may **associate** the enquiry Lead with an existing `Companies.domain` (`source: 'erp_enquiry'`, `campaign: null`), **but domain matching alone does not establish email ownership or company verification**: `Lead.isVerifiedCompany` remains `false` and `Contact` creation is deferred until CRM verification. Unmatched and consumer-domain submissions never auto-create fake companies; they create **unverified enquiry leads** (`company: null`, `isVerifiedCompany: false`) routed to a triage Sales Manager.
- **Intent Scoring (`0–100`)**: All-time accumulation of `+5` (Homepage), `+10` (Product), `+20` (Pricing), `+15` (Brochure), `+30` (Contact Submission), and `+10` (Repeated Visit across a new session), capped at `100` (`0–39` Low, `40–69` Medium, `70–100` High).
- **Transactional Consistency & Idempotency**: Multi-document enquiry ingestion runs inside a MongoDB transaction with durable idempotency (`Activities.idempotencyKey`, per-session page-view uniqueness on `(visitorId, company, sessionId, eventType)`, and `Leads.enquiryIdempotencyKey` for both verified and unverified enquiries), `16 KB` payload size limit, `60 req / 1m` general ingest + `10 req / 15m` `contact_submission` rate limits, and targeted `E11000` recovery for primary vs. `repeated_visit` events.
- **Manual Campaign Attribution (`P6 — Approved Option A`)**: New ERP enquiries default to `campaign: null` (`source: 'erp_enquiry'`). The ERP browser never supplies a trusted `campaignId`, and the backend never arbitrarily selects an active campaign. Marketing Managers and Sales Managers manually associate eligible enquiries/leads with campaigns inside the CRM through authorized backend operations.
- **Demo Companies Initialization & Safe Reset**: On API server startup (`apps/api/src/server.js`), `ensureDemoCompanies()` (`apps/api/src/modules/companies/demoCompanies.seed.js`) idempotently initializes **10 predefined demo companies** (matching by canonical `domain`, including pre-existing `Nexus` at `nothing.com` without creating duplicates or overwriting existing CRM fields/owners). If no active `Admin`, `Sales Manager`, or `Sales Rep` user exists yet, initialization skips safely without blocking startup. To manually initialize or reset demo activity timelines and intent scores (`0`, `low`) **without deleting unrelated CRM users or non-demo companies**, run:
  ```powershell
  npm run seed:demo --workspace=apps/api
  npm run seed:demo:reset --workspace=apps/api
  ```

### Campaign Conversion Definitions
- **Account Conversion Rate**: `(distinct target companies with >= 1 converted lead / distinct target companies) × 100`
- **Lead Conversion Rate**: `(distinct converted leads / distinct generated leads) × 100`

---

## Design System & UX Overview

MarketPulse is designed as a **calm, high-signal, analytical B2B workspace** built for daily operational speed—avoiding generic SaaS gradients, glassmorphism, or decorative charts without business meaning.

- **Visual Direction**: **Warm Slate** (`#F6F7F9` canvas, `#FFFFFF` surfaces, `#E2E8F0` `1px` structural borders) paired with **Deep Signal Teal** (`#0F766E`) primary accents and semantic intent indicators (`High` 70–100, `Medium` 40–69, `Low` 0–39). Typography uses **`Inter`** exclusively with `tabular-nums` on all scores, currency figures, and dates.
- **CRM Information Architecture (14 Pages)**: `/login`, `/dashboard`, `/companies`, `/companies/:id` (with Intent Breakdown & Activity Timeline), `/contacts`, `/leads`, `/leads/:id`, `/campaigns`, `/campaigns/:id`, `/analytics` (6 non-duplicative Recharts views), `/tasks`, `/notifications`, `/settings`, and `/admin/users` (plus an optional `AI Assistant` slide-over drawer).
- **Role-Scoped Experiences**: Navigation, dashboard priorities, and UI actions adapt to `Admin`, `Sales Manager`, `Sales Representative`, and `Marketing Manager` for clarity while relying strictly on backend RBAC and ownership enforcement.
- **Standalone ERP Demo Site (`apps/erp-demo`)**: A 6-page B2B ERP vendor website (`Home`, `Product`, `Pricing`, `About`, `Contact`, `Brochure`) with a Demo Company Switcher and honest corporate email-domain matching.

> **Full UX Blueprint**: Detailed component specs, 14-page state matrices, textual wireframes, 8 end-to-end user journeys, and WCAG 2.1 AA / responsive rules are documented in [ARCHITECTURE.md](./ARCHITECTURE.md) (Sections 22–27).

---

## Monorepo Setup & Configuration

> **Note**: `apps/api` (Part 05), `apps/web` (Part 06), and `apps/erp-demo` (Part 06) foundations are implemented with dependencies installed and tests passing. Auth, RBAC, visitor tracking, and CRM domain features are scheduled for Part 07+.

- **Workspace Configuration**: `npm workspaces` (`apps/*`) defined in root [package.json](./package.json) with workspace manifests (`@marketpulse/api`, `@marketpulse/web`, `@marketpulse/erp-demo`).
- **Setup Prerequisites**: Node.js (`>=20.0.0`), npm (`>=10.0.0`), local MongoDB Community Edition (`localhost:27017` initialized as single-node replica set `rs0` for multi-document transactions), and optional Ollama (`localhost:11434`).
- **Frontend Architecture & API Client**:
  - **`apps/web` (MarketPulse CRM, `localhost:5173`)**: React 19, Vite 8, Tailwind CSS 3 (`Inter` font, Warm Slate `#F6F7F9`, Deep Signal Teal `#0F766E`, `tabular-nums`), React Router v7 (`AppLayout` with `232px` sidebar / mobile drawer, `DashboardPage`, `NotFoundPage`), `ErrorBoundary`, and `src/services/apiClient.js`.
  - **`apps/erp-demo` (NexusERP Demo Site, `localhost:5174`)**: Independent React 19 + Vite 8 + Tailwind CSS 3 marketing site (`MarketingLayout` with responsive navbar/footer, 6 routes: `/`, `/product`, `/pricing`, `/about`, `/contact`, `/brochure`, `NotFoundPage`), `ErrorBoundary`, and `src/services/apiClient.js`.
  - **Centralized Fetch API Clients**: Both frontends validate `VITE_API_BASE_URL` via `src/config/env.js`, send `credentials: 'include'`, normalize 4xx/5xx/non-JSON/network errors into `ApiClientError` (sanitizing 5xx server messages), and store zero tokens in `localStorage` or `sessionStorage`.
  - **CRM Frontend Auth & Session Management (`Part 07D`)**:
    - `AuthContext` (`apps/web/src/features/auth/AuthContext.jsx`), `LoginPage` (`/login`), `ProtectedRoute` (loading guard + intended destination preservation), and role-aware `AppLayout` navigation + Sign out.
    - `apiClient.js` + `authRefreshCoordinator.js`: Attaches `credentials: 'include'` and `X-CSRF-Token` (from `mp_csrf` or `GET /api/v1/auth/csrf-token`), deduplicates same-tab `401 TOKEN_EXPIRED` refreshes via `refreshPromise`, coordinates cross-tab refreshes via `navigator.locks.request('mp_auth_refresh', ...)`, re-verifies the session via `GET /api/v1/auth/me` after acquiring the lock (skipping refresh if already valid), clears local auth state only on genuine `401` session/capability failures (never on transient network, timeout, or 5xx errors), and uses `BroadcastChannel('mp_auth_channel')` strictly for non-sensitive notifications (`REFRESH_SUCCESS` / `LOGOUT` only — zero tokens stored or broadcast).
    - **Unsupported Browser Behavior**: If `navigator.locks` is unavailable, automatic refresh fails safely (`WEB_LOCKS_UNAVAILABLE`) without falling back to an in-tab-only mutex and prompts the user to sign in again or use a supported browser.
- **Authentication Data Layer (`Part 07A`)**:
  - `User` model (`apps/api/src/modules/users/user.model.js`): Strict schema (`admin`, `sales_manager`, `sales_rep`, `marketing_manager` with no default role), `passwordHash` (`select: false` and stripped in `toJSON`/`toObject`), normalized unique `email`, and `{ role, isActive }` index.
  - `RefreshToken` model (`apps/api/src/modules/auth/refreshToken.model.js`): Stores SHA-256 `tokenHash` (never raw tokens), `familyId`, revocation metadata, and TTL index on `expiresAt`.
  - Password utilities (`apps/api/src/modules/auth/password.utils.js`): `bcrypt` hashing (cost factor `12`), verification, and policy validation (`12–72` UTF-8 bytes) without logging secrets.
  - **Safe Initial Admin Bootstrap (`apps/api/src/scripts/bootstrapAdmin.js`)**: Separate from API startup; requires explicit temporary environment variables (`BOOTSTRAP_ADMIN_NAME`, `BOOTSTRAP_ADMIN_EMAIL`, `BOOTSTRAP_ADMIN_PASSWORD` with `>= 12` characters) and aborts without overwriting if any `admin` user already exists:
    ```powershell
    # PowerShell (temporary env vars scoped to current shell session)
    $env:BOOTSTRAP_ADMIN_NAME="Platform Admin"
    $env:BOOTSTRAP_ADMIN_EMAIL="admin@marketpulse.local"
    $env:BOOTSTRAP_ADMIN_PASSWORD="<min-12-char-secret>"
    node apps/api/src/scripts/bootstrapAdmin.js
    Remove-Item Env:BOOTSTRAP_ADMIN_NAME, Env:BOOTSTRAP_ADMIN_EMAIL, Env:BOOTSTRAP_ADMIN_PASSWORD
    ```
- **Authentication Endpoints, Access/Refresh Tokens & CSRF (`Part 07B1–07B2`)**:
  - `GET /api/v1/auth/csrf-token`: Origin-checked endpoint (`AUTH_ALLOWED_ORIGINS`) setting readable HMAC-SHA256 signed `mp_csrf` cookie (`{nonce}.{hmac}`, `SameSite=Lax`, `Path=/`) and returning `{ csrfToken }`.
  - `POST /api/v1/auth/login`: Rate-limited (`10 req / 15m`), CSRF-protected, strict-validated `{ email, password }` login issuing `HttpOnly` `mp_access_token` (`HS256`, `15m`) and opaque `mp_refresh_token` (`48` random bytes, `7d`, `Path=/api/v1/auth`, SHA-256 hashed in `RefreshTokens`), rotating `mp_csrf`, updating `lastLoginAt`, and returning `{ user }`.
  - `POST /api/v1/auth/refresh`: Rate-limited (`10 req / 15m`), CSRF-protected, transactional atomic rotation (`rs0`) with zero-grace-period reuse detection (`401 TOKEN_REUSE_DETECTED`, revoking the entire `familyId` and clearing auth cookies). Resolves current active user and role from MongoDB.
  - `POST /api/v1/auth/logout`: CSRF-protected endpoint revoking the presented `mp_refresh_token` (if valid/active) and clearing both `mp_access_token` and `mp_refresh_token` cookies (`204 No Content`, works even when tokens are expired or missing).
  - `GET /api/v1/auth/me`: Authenticated endpoint validating `mp_access_token`, active user status, and fail-closed `iat <= passwordChangedAt` rejection.
  - `PATCH /api/v1/auth/password`: Rate-limited (`10 req / 15m`), CSRF/Origin-protected self-service password change (`{ currentPassword, newPassword, confirmPassword }`), rejecting reuse, updating `passwordHash` and `passwordChangedAt`, revoking all active `RefreshTokens` (`'password_change'`), and clearing auth cookies. Immediate post-change logins safely wait for the next Unix second when `currentSec <= changedAtSec` so `authenticate` remains fail-closed.
  - **User Management (`/api/v1/users`, `Part 17B1`)**:
    - `GET /api/v1/users`: `Admin` receives paginated user directory (`search`, `role`, `isActive`, `sort`, `page`, `limit`); `Sales Manager` (`USERS_LIST_SALES_REPS`) receives only active `sales_rep` records with minimal fields (`id`, `_id`, `name`, `role`, `isActive`); `Sales Rep` and `Marketing Manager` are denied (`403`).
    - `POST /api/v1/users`: `Admin`-only user provisioning (`{ name, email, password, role }`) with `bcrypt` cost-12 hashing, strict unexpected-field rejection, and duplicate email `409`.
    - `PATCH /api/v1/users/:id`: `Admin`-only role and `isActive` updates inside a MongoDB transaction with concurrent last-active-Admin protection (`409 LAST_ADMIN_PROTECTED`) and full `RefreshToken` revocation (`'account_deactivated'`) when deactivated.
  - Required env vars in `apps/api/.env` (see [`apps/api/.env.example`](./apps/api/.env.example)): `JWT_ACCESS_SECRET` (`>= 32` chars), `JWT_ACCESS_EXPIRES_IN` (`15m`), `JWT_REFRESH_EXPIRES_IN` (`7d`), `CSRF_SECRET` (`>= 32` chars), and `AUTH_ALLOWED_ORIGINS` (`http://localhost:5173` locally, isolating CRM auth/CSRF endpoints from the ERP demo origin).
- **Backend Authorization & RBAC (`Part 07C`)**:
  - Canonical permissions & default-deny role matrix (`apps/api/src/modules/auth/permissions.js`) for the 4 approved roles (`admin`, `sales_manager`, `sales_rep`, `marketing_manager`).
  - Route-level guards (`apps/api/src/middleware/authorize.js`): `requireRole(...)` and `requirePermission(...)` enforcing `401` (unauthenticated/inactive) and `403` (unauthorized) using DB-backed `req.user`.
  - Resource ownership, company-boundary IDOR checks & server-side query scoping (`apps/api/src/modules/auth/authorization.policy.js`), plus `ObjectId` validation (`apps/api/src/shared/objectId.js`).
- **Available Scripts**:
  - `npm run workspaces:config` (`npm pkg get workspaces`) — prints the configured npm workspace pattern (`"apps/*"`).
  - **Backend (`apps/api`)**: `npm run dev --workspace=apps/api` (`node --watch src/server.js`), `npm start --workspace=apps/api`, `npm run seed:demo --workspace=apps/api`, `npm run seed:demo:reset --workspace=apps/api`, `npm test --workspace=apps/api`, `npm run test:unit --workspace=apps/api`, `npm run test:integration --workspace=apps/api`.
  - **CRM Frontend (`apps/web`)**: `npm run dev --workspace=apps/web` (`5173`), `npm run build --workspace=apps/web`, `npm test --workspace=apps/web`.
  - **ERP Demo (`apps/erp-demo`)**: `npm run dev --workspace=apps/erp-demo` (`5174`), `npm run build --workspace=apps/erp-demo`, `npm test --workspace=apps/erp-demo`.
- **Ports**: CRM (`5173`), ERP Demo (`5174`), Express API & Swagger (`5000`, `/api/v1/health`, `/api-docs` in `development`), MongoDB (`27017`).
- **Environment Templates** *(local-development placeholders only; real `.env*` files are excluded by [`.gitignore`](./.gitignore))*:
  - [`apps/api/.env.example`](./apps/api/.env.example): `NODE_ENV`, `PORT`, `MONGODB_URI`, `MONGODB_TEST_URI`, `JWT_ACCESS_SECRET`, `JWT_ACCESS_EXPIRES_IN`, `JWT_REFRESH_SECRET`, `JWT_REFRESH_EXPIRES_IN`, `CSRF_SECRET`, `CORS_ORIGINS`, `AUTH_ALLOWED_ORIGINS`, `AI_PROVIDER` (`none` default, `fallback`, `ollama`, or `gemini`), `OLLAMA_BASE_URL`, `OLLAMA_MODEL`, `GEMINI_API_KEY` (required only when `AI_PROVIDER=gemini`, passed via `x-goog-api-key` header and redacted from logs), `GEMINI_MODEL` (`gemini-3.5-flash-lite`), `AI_TIMEOUT_MS` (`15000`), `AI_MAX_RETRIES` (`1`).
  - [`apps/web/.env.example`](./apps/web/.env.example): `VITE_API_BASE_URL`, `VITE_SOCKET_URL`.
  - [`apps/erp-demo/.env.example`](./apps/erp-demo/.env.example): `VITE_API_BASE_URL`.

---

## Testing Strategy

- **Unified Runner**: **Vitest** across `apps/api` and `apps/web`, paired with **Supertest** (HTTP/DB integration) and **React Testing Library** (UI states & validation).
- **Isolated Test Database**: Tests run strictly against `MONGODB_TEST_URI` (`marketpulse_test`) with a connection-name guard before any cleanup—never touching `marketpulse_dev`.
- **Verification Standard**: Test results are reported strictly with `PASS`, `FAIL`, `NOT RUN`, or `BLOCKED` per [AGENTS.md](./AGENTS.md).

---

## Project Documentation & Planned Structure

- **[AGENTS.md](./AGENTS.md)** — Engineering constitution, permission gates, coding/security rules, and reporting protocol.
- **[ARCHITECTURE.md](./ARCHITECTURE.md)** — Complete technical specification, 10-collection data model, RBAC matrix, API inventory, security/transaction design, and Part 03 UX & Design System blueprint.

```text
D:\MarketBase\
├── AGENTS.md
├── ARCHITECTURE.md
├── README.md
├── .gitignore
├── package.json          # npm workspaces root ("apps/*")
└── apps/
    ├── web/              # Main MarketPulse React CRM (localhost:5173) — scaffolded
    │   ├── package.json
    │   ├── .env.example
    │   └── src/          # app/, features/, components/, layouts/, services/, hooks/, utils/, styles/
    ├── erp-demo/         # Separate ERP Demo Website (localhost:5174) — scaffolded
    │   ├── package.json
    │   ├── .env.example
    │   └── src/          # pages/, components/, tracking/
    └── api/              # Express Modular Monolith Backend (localhost:5000) — scaffolded
        ├── package.json
        ├── .env.example
        ├── src/          # config/, middleware/, socket/, jobs/, scripts/, shared/, modules/ (12 domains)
        └── tests/        # setup/, unit/, integration/
# Planned: docs/ (OpenAPI specs, DB notes, ADRs, Postman collection)
```

---

## Current Project Status & Roadmap

- [x] **Task 01**: Engineering Constitution (`AGENTS.md`) authored and refined.
- [x] **Task 02 (Part 02)**: Backend, database, and security architecture documented; **P1–P6** and cross-tab refresh policy formally approved.
- [x] **Task 03 (Part 03)**: Design System & UX Blueprint documented in `ARCHITECTURE.md` (Sections 22–27) and summarized in `README.md`.
- [x] **Task 04 (Part 04)**: Monorepo project foundation (`.gitignore`, root/workspace `package.json`, `.env.example` templates, and `apps/*` directory scaffolding).
- [x] **Task 05 (Part 05)**: Backend & Database foundation (`apps/api` Express app, env validation, Pino logger, Helmet/CORS, centralized error handler, MongoDB connection lifecycle, `/api/v1/health`, `/api-docs`, and Vitest + Supertest tests).
- [x] **Task 06 (Part 06)**: Frontend & ERP Demo foundation (`apps/web` CRM shell & design tokens, `apps/erp-demo` NexusERP 6-page layout, Fetch `apiClient`s, `ErrorBoundary`, React Router, and Vitest + RTL tests).
- [x] **Task 07A (Part 07A)**: Authentication data layer (`User` and `RefreshToken` Mongoose models, `bcrypt` cost-12 password utilities, safe CLI `bootstrapAdmin.js`, and unit/integration tests against `marketpulse_test`).
- [x] **Task 07B1 (Part 07B1)**: Login, HS256 JWT `HttpOnly` access cookies, Signed Double-Submit CSRF (`mp_csrf` + `X-CSRF-Token`), login rate limiting (`10 req / 15m`), minimal `authenticate` middleware, `GET /api/v1/auth/me`, and `POST /api/v1/auth/logout`.
- [x] **Task 07B2 (Part 07B2)**: Opaque refresh-token issuance, `POST /api/v1/auth/refresh` transactional atomic rotation, zero-grace-period reuse detection & token-family revocation, and logout refresh-token revocation.
- [x] **Task 07C (Part 07C)**: Backend RBAC (`requireRole`, `requirePermission`), canonical role-permission matrix, server-side query scoping, resource ownership & company-boundary IDOR checks, and `ObjectId` validation.
- [x] **Task 07D (Part 07D)**: Frontend CRM authentication (`AuthContext`, `/login`, `ProtectedRoute`, role-aware navigation, `X-CSRF-Token` `apiClient`, Web Locks + `BroadcastChannel` cross-tab refresh & logout coordination).
- [x] **Task 08 (Part 08)**: Leads Pipeline (`Lead` Mongoose model, strict validation, RBAC-scoped CRUD, canonical 7-stage transition validation with `lostReason` and transactional `CampaignAccounts` sync, OpenAPI docs, `/leads` Table/Board UI & `/leads/:id` detail view, and Vitest/Supertest/RTL tests).
- [x] **Task 09 (Part 09)**: Companies & Contacts Management (`Company` and `Contact` Mongoose models & indexes, RBAC-scoped CRUD + soft archival, atomic `Set as Primary` contact transaction, `/companies`, `/companies/:id`, and `/contacts` CRM UI, searchable `CompanySelector` & `ContactSelector` in Leads, `PATCH /api/v1/leads/:id/link-company`, OpenAPI docs, and Vitest/Supertest/RTL tests).
- [x] **Task 10 (Part 10)**: ERP Demo, Activity Ingestion & Intent Scoring (`Activity` Mongoose model & indexes, strict per-event metadata validation, `POST /api/v1/activities/ingest` with `16 KB` limit, rate limiting, transactional idempotency & `E11000` recovery, corporate email-domain matching & unverified `erp_enquiry` leads, deterministic `IntentService` `+5/+10/+20/+15/+30/+10` scoring & `POST /api/v1/companies/:id/intent/recalculate`, `GET /api/v1/companies/:id/activities`, NexusERP Demo Company Switcher/tracking/Brochure/Contact pages, CRM Company Detail Intent & Activity Timeline, OpenAPI docs, and Vitest/Supertest/RTL tests).
- [x] **Task 11 (Part 11)**: Campaign Management & Attribution (`Campaign` & `CampaignAccount` Mongoose models & indexes, lifecycle transitions, RBAC-scoped CRUD, transactional criteria & manual company enrollment, `PATCH /api/v1/leads/:id/campaign` manual attribution preserving `source` and Option B `isVerifiedCompany`, MongoDB performance aggregations, OpenAPI docs, `/campaigns` & `/campaigns/:id` CRM UI, and Vitest/Supertest/RTL tests).
- [x] **Task 12 (Part 12)**: Analytics Dashboard & Business Intelligence (`analytics` backend module with 5 RBAC-scoped MongoDB aggregation endpoints, UTC date-range validation, query indexes on `Lead`/`Activity`, OpenAPI docs, `/analytics` Recharts dashboard with KPIs, pipeline/intent/campaign charts, and paginated activity feed, plus Vitest/Supertest/RTL tests).
- [x] **Task 13 (Part 13 & 13A)**: Tasks, Scheduler & Socket.IO Notifications (`Task` and `Notification` models & indexes, RBAC-scoped `/api/v1/tasks` CRUD + dynamic `isOverdue`/`isDueSoon` + `/complete` with Marketing Manager explicitly denied `403`, `/api/v1/notifications` + `/unread-count` + `/read` + `/read-all`, in-process `taskDueScheduler.js` with `15m` interval / `10s` startup recovery / `11000` deduplication, cookie-authenticated Socket.IO `/api/v1/socket.io` with `user:${userId}` rooms, `lead_assigned` & post-commit `lead_status_changed` triggers, lazy-loaded `/tasks` & `/notifications` CRM UI with dynamic `socket.io-client` loading in `NotificationContext`, OpenAPI docs, and Vitest/Supertest/RTL tests).
- [x] **Task 14 & 14B (Part 14 & 14B)**: Optional AI Account Intelligence (`apps/api/src/modules/ai/` provider adapter supporting `none`, `fallback`, local `ollama`, and `gemini` via official Gemini REST `generateContent` + `functionDeclarations` with `x-goog-api-key` header & log redaction, 5 RBAC-scoped read-only tools `getHighIntentCompanies`, `getCompanyActivity`, `getCompanyDetails`, `getAssignedLeads`, `getUpcomingTasks`, `POST /api/v1/ai/query` with CSRF, `20 req / 15m` rate limit, `<= 500` char validation, `15s` timeout + max `1` retry, bounded 3-round tool loop, prompt-injection isolation & HTML/script stripping, OpenAPI docs, `AiAssistantDrawer` in `apps/web`, and Vitest/Supertest/RTL tests).
- [x] **Task 15 (Part 15)**: Final Security Hardening, End-to-End Verification & Production Readiness Review (Scoped ERP CORS `credentials: false` on `/api/v1/activities/*` and CRM-only `authAllowedOrigins` on CRM REST + Socket.IO, Mongoose `returnDocument: 'after'` cleanup, security & E2E lifecycle tests `securityHardening.test.js` and `e2eWorkflows.test.js` against `marketpulse_test`, full API/CRM/ERP test suites + both Vite production builds verified).
- [x] **Task 17A (Part 17A)**: Operational CRM Dashboard (`DashboardPage.jsx` replacing the Part 06 `ShellDashboardPage.jsx` placeholder on `/dashboard`, wired to `/api/v1/analytics/overview`, `/api/v1/analytics/leads`, `/api/v1/analytics/activities`, `/api/v1/companies`, `/api/v1/tasks`, and `/api/v1/campaigns` with RBAC-scoped views for all 4 roles, quick task completion, `7d`/`30d`/`90d` timeframe selector, loading/empty/error states, and RTL tests).
- [x] **Task 17B1 (Part 17B1)**: Backend User Management & Password Settings (`GET/POST /api/v1/users`, `PATCH /api/v1/users/:id` with RBAC-scoped `USERS_LIST_SALES_REPS` minimal projection, transactional concurrent last-active-Admin protection, and session revocation on deactivation; `PATCH /api/v1/auth/password` with CSRF/Origin/rate-limit enforcement, password reuse rejection, full refresh-session revocation, safe post-change login Unix-second alignment, OpenAPI docs, and Vitest/Supertest integration tests).
- [x] **Task 17B2 (Part 17B2)**: Frontend Admin User Management & Settings (`AdminUsersPage.jsx` at `/admin/users` for `Admin` only with paginated directory, search/role/status filters, `CreateUserModal.jsx`, `ConfirmUserActionModal.jsx`, self-modification guards, and `LAST_ADMIN_PROTECTED` error guidance; `SettingsPage.jsx` at `/settings` for all 4 roles with profile details, show/hide password controls, backend-aligned validation, and post-change re-authentication prompt; removed `Planned` badges in `roles.js`, wired routes in `App.jsx`, and added RTL tests).

## Known Limitations & Future Scope

- **Current State & Unimplemented Endpoints**: Backend (`apps/api` — 33 test files / 173 tests `PASS`), CRM frontend (`apps/web` — 13 test files / 58 tests `PASS` with `--maxWorkers=2`, production build `PASS`), and NexusERP demo site (`apps/erp-demo` — 3 test files / 8 tests `PASS`, production build `PASS`) are verified. `high_intent_company`/`campaign_target_reached` notification triggers remain unimplemented. `/api/v1/analytics/overview` does not aggregate total `Revenue Pipeline` (`estimatedValue` sum), so the `/dashboard` 5-KPI strip displays the 5 existing backend-computed KPIs (`High-Intent Accounts`, `Active Leads`, `Converted Leads`, `Active Campaigns`, and `Urgent Tasks` for Sales/Admin or `Tracked Companies` for Marketing Manager).
- **Resolved Part 15 Concerns**:
  - *Part 07D Post-Lock Session Verification*: **Resolved** — `authRefreshCoordinator.js` verifies `GET /api/v1/auth/me` after acquiring `navigator.locks.request('mp_auth_refresh', ...)` rather than trusting `BroadcastChannel` timestamps.
  - *CORS & Socket.IO Origin Isolation*: **Resolved** — `http://localhost:5174` (`apps/erp-demo`) is restricted to `/api/v1/activities/*` with `credentials: false`, and rejected (`403 CORS_ORIGIN_DENIED`) on CRM routes and Socket.IO.
- **Accepted MVP Limitations (Single-Process Local-First)**:
  - In-memory rate limiting (`rateLimit.js`) and the in-process task due-soon scheduler (`taskDueScheduler.js`) assume a single Node.js API process.
  - Local MongoDB Community Edition must be initialized as a single-node replica set (`rs0`) for multi-document ACID transactions.
  - Intent scoring uses all-time accumulation (rolling 30-day decay deferred); Analytics intent scores and campaign target enrollments reflect current stored snapshots (historical point-in-time snapshots and campaign-level `Activity` attribution are unsupported per P6).
  - Manual campaign attribution records only the latest attribution actor (`campaignAttributedBy`) and timestamp (`campaignAttributedAt`) on `Lead`.
- **Requires Future Work / Not Run in Live Environment**:
  - `POST /api/v1/activities/ingest` is an unauthenticated public endpoint without CAPTCHA/bot-detection; a determined client rotating IPs or `visitorId`/`sessionId` UUIDs can emit synthetic demo events, and corporate email-domain matching (`contact_submission`) leaves `Lead.isVerifiedCompany: false` until verified in the CRM.
  - Live Ollama/Gemini provider execution, Windows child-process `SIGTERM` graceful shutdown, and live browser visual QA (Playwright E2E) were not executed in this environment (`NOT RUN`).
