# MarketPulse — Technical Architecture & Project Blueprint (`ARCHITECTURE.md`)

> **Project**: **MarketPulse** — AI-Powered B2B Sales & Marketing Intelligence Platform  
> **Repository Root**: `D:\MarketBase`  
> **Document Status**: Part 02 Technical Specification (All Decisions P1–P6 & Cross-Tab Refresh Policy Approved) + Part 03 Design System & UX Blueprint  
> **Governing Constitution**: [AGENTS.md](./AGENTS.md)

---

## 1. Executive Architecture Overview

### 1.1 What MarketPulse Is
**MarketPulse** is an educational, local-first, full-stack MERN application inspired by B2B Account-Based Marketing (ABM), Go-To-Market (GTM), and sales intelligence workflows. It enables B2B revenue teams to manage target accounts and contacts, capture simulated buyer website activity from an external ERP demonstration site, compute deterministic buying intent scores, orchestrate targeted ABM campaigns, manage sales pipelines and follow-up tasks, receive real-time alerts, and optionally query an AI Account Intelligence Assistant.

### 1.2 Architectural Style
MarketPulse uses a **Monorepo + Modular Monolith + Domain-Oriented Backend + Feature-Oriented Frontend + API-First Design**:
- **Single Primary Backend (`apps/api`)**: One Express.js application organized into cohesive domain modules (`auth`, `users`, `companies`, `contacts`, `leads`, `activities`, `intent`, `campaigns`, `analytics`, `tasks`, `notifications`, `ai`).
- **Two Frontend Applications**:
  1. **MarketPulse CRM (`apps/web`)**: Primary B2B intelligence, pipeline, analytics, campaign, and AI workspace.
  2. **ERP Demo Website (`apps/erp-demo`)**: Standalone fictional B2B ERP product site that emits visitor activity events to MarketPulse.
- **Single Primary Database**: Local MongoDB Community Edition (configured as a single-node replica set `rs0` for multi-document ACID transactions) accessed via Mongoose.
- **Real-Time Layer**: Socket.IO attached to the Express HTTP server for authenticated, room-scoped push notifications emitted **after** database transaction commit.
- **Optional AI Layer**: Server-side provider-independent adapter with strict tool calling; core workflows remain 100% functional with no AI provider configured.

### 1.3 Why a Modular Monolith Is Appropriate
- **Zero Distributed Overhead**: Avoids network serialization latency, distributed transactions, service discovery, and container orchestration (Kubernetes, Kafka, RabbitMQ) that provide no value at local/learning scale.
- **Strong Domain Boundaries**: Enforcing module boundaries (explicit service interfaces, no cross-module model imports where avoidable) delivers clean separation of concerns without deployment fragmentation.
- **Transactional & Operational Simplicity**: One backend process, one local MongoDB instance, one test suite, and straightforward local debugging.
- **Evolutionary Path**: If a specific capability (e.g., high-volume event ingestion or Python-based ML scoring) ever outgrows the monolith, its isolated domain module can be extracted behind the existing service boundary without rewriting the rest of the system.

### 1.4 System Boundaries & Constraints
- **Local-First & Zero Mandatory Paid Services**: Runs entirely on a developer workstation (`localhost`). No paid DBs, cloud hosting, or mandatory paid APIs.
- **Security & Trust Boundaries**: Browser clients (CRM and ERP demo) are untrusted. All authentication, CSRF validation, RBAC, ownership checks, input validation, scoring calculations, and AI tool executions occur strictly on the Express backend.
- **System Diagram**:

```mermaid
flowchart LR
    subgraph LocalClient["Browser Clients (Untrusted)"]
        CRM["MarketPulse CRM<br/>React + Vite + Tailwind + Recharts<br/>localhost:5173"]
        ERP["ERP Demo Website<br/>React + Vite<br/>localhost:5174"]
    end

    subgraph Backend["Express Modular Monolith (localhost:5000)"]
        REST["REST API (/api/v1)<br/>OpenAPI/Swagger + CSRF"]
        IO["Socket.IO Server<br/>Authenticated User Rooms"]
        SCHED["In-Process Scheduler<br/>Task Due-Soon Checks"]
        DOM["Domain Modules<br/>Auth, Users, Companies, Contacts, Leads,<br/>Activities, Intent, Campaigns,<br/>Analytics, Tasks, Notifications"]
        AI["Optional AI Module<br/>Provider Adapter + Server Tools"]
        REST --> DOM
        SCHED --> DOM
        DOM -- "Post-Commit Emit" --> IO
        REST --> AI
        AI --> DOM
    end

    subgraph Data["Local Data & Optional AI"]
        DB[("MongoDB Community (rs0)<br/>localhost:27017")]
        OLLAMA["Optional Local LLM (Ollama)<br/>localhost:11434"]
    end

    CRM -- "REST + HttpOnly Cookies + X-CSRF-Token" --> REST
    CRM <-- "WebSocket (Socket.IO + Cookie Auth)" --> IO
    ERP -- "Public Activity Ingest REST (No CRM Cookies)" --> REST
    DOM -- "Mongoose ODM + Transactions" --> DB
    AI -. "Optional Bounded HTTP" .-> OLLAMA
```

---

## 2. Technology Stack and Rationale

| Technology | Status | Responsibility | Rationale |
|---|---|---|---|
| **React.js** | Required | UI rendering for CRM & ERP demo | Component-driven UI, strong ecosystem, clear mental model for feature-oriented SPAs. |
| **JavaScript (ES2022+)** | Required | Unified language across frontend, backend, and tests | Project owner constraint; eliminates context-switching and enables shared conventions. |
| **Vite** | Required | Frontend dev server & production bundler | Fast HMR, minimal config, clean ES module support for both `web` and `erp-demo`. |
| **Tailwind CSS** | Required | Utility-first styling & design tokens | Enforces consistent spacing, color, and typography tokens without CSS bloat. |
| **Recharts** | Required | Interactive CRM & campaign charts | Declarative React chart primitives (bar, line, pie/donut, area) suited for B2B analytics. |
| **Node.js (LTS)** | Required | Backend JavaScript runtime | Non-blocking I/O ideal for REST APIs, Socket.IO, and local AI HTTP calls. |
| **Express.js** | Required | HTTP server, routing, middleware pipeline | Mature, transparent, unopinionated framework ideal for demonstrating clean layered architecture. |
| **MongoDB Community Edition (`rs0`)** | Required | Local primary document database | Flexible document model with rich aggregation pipelines and ACID multi-document transactions when configured as a local single-node replica set. |
| **Mongoose** | Required | Schema definition, validation, indexing, ODM | Enforces schema discipline, `ObjectId` refs, `select: false`, sessions, and query hooks. |
| **JWT + Opaque Refresh Tokens + `HttpOnly` Cookies + `bcrypt`** | Required | Authentication & session management | Short-lived JWT access tokens + DB-backed rotating opaque refresh tokens in `HttpOnly` cookies with CSRF defense. |
| **Socket.IO** | Required | Real-time notification delivery | Reliable WebSocket + fallback transport with room-based targeting and cookie handshake auth. |
| **OpenAPI 3.0 / Swagger (`swagger-ui-express`)** | Required | Interactive API contract & documentation | Enforces API-first design and gives developers/recruiters live testable endpoint docs. |
| **Vitest + Supertest + React Testing Library** | Required | Unified frontend & backend testing | Approved (P5): single fast test runner (`Vitest`) across `apps/api` and `apps/web`, paired with Supertest for HTTP API integration tests. |
| **Git & GitHub** | Required | Version control & collaboration | Standard workflow, PRs, clean commit history, `.gitignore` hygiene. |
| **Ollama (or Deterministic Fallback)** | Optional | Local zero-cost LLM inference | Allows real local LLM tool calling with zero cloud cost; core app works without it. |
| **Playwright** | Optional (Future) | End-to-end browser verification | Useful once UI workflows stabilize; not required for initial milestones. |

---

## 3. Repository and Monorepo Structure

```text
D:\MarketBase\
├── AGENTS.md                        # Permanent engineering constitution
├── ARCHITECTURE.md                  # Authoritative technical & design blueprint
├── README.md                        # Project overview, status, and setup guide
├── .gitignore                       # Excludes node_modules, .env, logs, coverage, dist
├── .env.example                     # Root environment variable reference (if shared)
├── package.json                     # Workspace scripts (npm workspaces)
│
├── apps/
│   ├── web/                         # Main MarketPulse React CRM (localhost:5173)
│   │   ├── index.html
│   │   ├── package.json
│   │   ├── vite.config.js
│   │   ├── tailwind.config.js
│   │   ├── .env.example
│   │   └── src/
│   │       ├── app/                 # App shell, router, providers, error boundary
│   │       ├── features/            # Feature modules (auth, dashboard, companies, contacts, leads, campaigns, analytics, tasks, notifications, ai, users)
│   │       ├── components/          # Reusable UI primitives (Button, Table, Modal, Drawer, Badge, Toast)
│   │       ├── layouts/             # Authenticated workspace layout, auth layout
│   │       ├── services/            # Fetch/Axios API client (withCredentials + CSRF), Socket.IO client
│   │       ├── hooks/               # Shared hooks (useDebounce, usePagination, useAuth)
│   │       ├── utils/               # Formatters, constants, validators
│   │       └── styles/              # Tailwind entry & CSS design tokens
│   │
│   ├── erp-demo/                    # Separate Fictional ERP Website (localhost:5174)
│   │   ├── index.html
│   │   ├── package.json
│   │   ├── vite.config.js
│   │   ├── .env.example
│   │   └── src/
│   │       ├── pages/               # Home, Product, Pricing, About, Contact, Brochure
│   │       ├── components/          # Demo Company Switcher, layout, enquiry form
│   │       └── tracking/            # visitorId/sessionId manager & MarketPulse ingest emitter
│   │
│   └── api/                         # Express Modular Monolith Backend (localhost:5000)
│       ├── package.json
│       ├── vitest.config.js
│       ├── .env.example
│       ├── src/
│       │   ├── app.js               # Express app wiring (security, parsers, CSRF, routes, error handler)
│       │   ├── server.js            # HTTP server bootstrap, DB connect, Socket.IO init, scheduler init, graceful shutdown
│       │   ├── config/              # Env validation, DB connection, CORS, logger, Swagger config
│       │   ├── middleware/          # Auth, RBAC, CSRF, validate, rateLimit, errorHandler, requestId
│       │   ├── socket/              # Socket.IO server setup, cookie handshake auth, room registration
│       │   ├── jobs/                # In-process lightweight scheduler (task due-soon checks)
│       │   ├── scripts/             # CLI bootstrapAdmin.js (no hardcoded credentials)
│       │   ├── shared/              # AppError, asyncHandler, pagination, ObjectId validator, transaction helper
│       │   └── modules/             # Domain-oriented modules
│       │       ├── auth/            # routes, controller, service, validation, refreshToken.model.js
│       │       ├── users/           # routes, controller, service, model, validation
│       │       ├── companies/       # routes, controller, service, model, validation
│       │       ├── contacts/        # routes, controller, service, model, validation
│       │       ├── leads/           # routes, controller, service, model, validation
│       │       ├── activities/      # routes, controller, service, model, validation
│       │       ├── intent/          # scoring service, rules constants, recalculation helpers
│       │       ├── campaigns/       # routes, controller, service, models (Campaign, CampaignAccount), validation
│       │       ├── analytics/       # routes, controller, service (MongoDB aggregations), validation
│       │       ├── tasks/           # routes, controller, service, model, validation
│       │       ├── notifications/   # routes, controller, service, model, validation
│       │       └── ai/              # routes, controller, service, provider adapter, tools/, validation
│       └── tests/
│           ├── setup/               # Isolated test DB lifecycle & DB-target guard, factories, auth helpers
│           ├── unit/                # Pure unit tests (intent scoring, validators, utils)
│           └── integration/         # Supertest API + DB + RBAC + transaction tests per module
│
└── docs/
    ├── api/                         # OpenAPI YAML/JSON fragments or generated spec
    ├── database/                    # Indexing notes & schema reference
    ├── adr/                         # Architecture Decision Records
    └── postman/                     # Exported Postman collection & local environment JSON
```

### Folder Responsibilities & Boundaries
- **`apps/web`**: Only CRM UI, client-side routing, API consumption, and presentation state. **Must not** store tokens in `localStorage`, contain database logic, secrets, or authoritative permission enforcement.
- **`apps/erp-demo`**: Only the fictional ERP website and its client-side tracking emitter. **Must not** share internal CRM components or access CRM private endpoints.
- **`apps/api/src/modules/<domain>`**: Self-contained domain slice (`*.routes.js`, `*.controller.js`, `*.service.js`, `*.model.js`, `*.validation.js`). Controllers **must not** query Mongoose directly; services **must not** construct HTTP responses.
- **`apps/api/src/shared` & `middleware`**: Cross-cutting technical primitives only. **Must not** contain domain-specific business rules.
- **`apps/api/tests`**: Automated Vitest + Supertest suites running exclusively against `MONGODB_TEST_URI`. **Must not** point to `marketpulse_dev`.
- **`docs/`**: Supporting OpenAPI specs, ADRs, and Postman collections. **Must not** duplicate `ARCHITECTURE.md` or `README.md`.

---

## 4. Frontend Architecture

### 4.1 Main CRM Application (`apps/web`)
- **Feature-Oriented Organization**: Each business area (`auth`, `dashboard`, `companies`, `contacts`, `leads`, `campaigns`, `analytics`, `tasks`, `notifications`, `ai`, `users`) owns its pages, feature components, hooks, and API service functions under `src/features/<feature>/`.
- **Routing Strategy**: React Router with public `/login` route (no public `/register` route per P2) and a protected `AppLayout` route group (`/dashboard`, `/companies`, `/companies/:id`, `/contacts`, `/leads`, `/campaigns`, `/analytics`, `/tasks`, `/ai-assistant`, `/admin/users`).
- **API Client & Cookie/CSRF Handling**:
  - `src/services/apiClient.js` sets `credentials: 'include'` (or `withCredentials: true`) on all requests to `http://localhost:5000/api/v1`.
  - On app boot (or before the first unsafe request), `apiClient` ensures a CSRF token is present by reading the readable `mp_csrf` cookie (or calling `GET /api/v1/auth/csrf-token`) and attaches it as `X-CSRF-Token` on all `POST`, `PUT`, `PATCH`, and `DELETE` requests.
  - On `401 TOKEN_EXPIRED`, `apiClient` transparently attempts a single `POST /api/v1/auth/refresh` call (with `X-CSRF-Token`) and retries the original request once before redirecting to `/login`.
  - **Zero `localStorage` Token Storage**: Neither access tokens nor refresh tokens are ever stored in `localStorage` or `sessionStorage`.
- **Authentication State & Authorization-Aware UI**:
  - `AuthContext` holds `{ user, isAuthenticated, isLoading }` hydrated on app boot via `GET /api/v1/auth/me`.
  - Role-aware UI helpers (`canAccess(user.role, permission)`) hide or disable unauthorized actions (e.g., Admin-only `/admin/users`, Marketing-only campaign creation) purely for UX clarity. The backend remains the sole authority.
- **UI State Completeness**: Every async screen and widget explicitly renders four states: **Loading**, **Error**, **Empty**, and **Success**.
- **Form Validation**: Client-side validation mirrors backend rules; server validation errors (`400`/`422`) map directly onto form fields.
- **Search & Pagination**: List views use debounced search (`350ms`) and server-driven pagination (`page`, `limit`, `total`, `totalPages`).
- **State Management Principles**: Keep state local to components/features by default; use React Context only for `AuthContext` and `NotificationContext` (Socket.IO).

### 4.2 Separate ERP Demo Application (`apps/erp-demo`)
- **Why Separate**: Runs on a distinct origin (`localhost:5174` vs CRM `localhost:5173`), exercising real CORS separation, unauthenticated public activity ingestion, and strict separation between prospect-facing marketing sites and internal CRM tooling.
- **Architecture**: 6 pages (`Home`, `Product`, `Pricing`, `About`, `Contact`, `Brochure`), `tracking/tracker.js` managing `visitorId` (`localStorage`) and `sessionId` (`sessionStorage`), and a **Demo Company Switcher** populated from `GET /api/v1/activities/demo-companies` (returning only predefined demo-eligible companies' `id` and `name`).

---

## 5. Backend Architecture

### 5.1 Layered Request Flow
Every REST request follows a strict unidirectional pipeline:

```text
HTTP Request
  → Security & Context Middleware (requestId, Helmet, CORS, cookieParser)
  → Route (endpoint path, rate limiter, CSRF check, JWT auth, RBAC)
  → Validation Middleware (params, query, body, ObjectId check, unknown-key strip)
  → Controller (extract validated input, call service, format HTTP response)
  → Service (business rules, ownership checks, DB transactions, scoring, post-commit Socket.IO)
  → Model (Mongoose schema, invariants, indexes)
  → MongoDB (rs0)
```

### 5.2 Domain Modules
| Module | Responsibility | Main Entities | Dependencies |
|---|---|---|---|
| **Auth** | Login, token refresh/rotation, reuse detection, logout, CSRF token issue, password change | `RefreshToken` | `Users` |
| **Users** | Admin user creation, role/activation management, sales rep lookup | `User` | `Auth` (revoke sessions on deactivation) |
| **Companies** | Account CRUD, status (`prospect`/`customer`/`inactive`), filtering, archival, ownership | `Company` | `Users` |
| **Contacts** | Contact CRUD, company association, primary contact flag | `Contact` | `Companies` |
| **Leads** | Lead pipeline CRUD, canonical 7-stage transitions, assignment, enquiry conversion | `Lead` | `Companies`, `Contacts`, `Users`, `Notifications` |
| **Activities** | Public ERP event ingestion, strict metadata validation, deduplication, timeline queries | `Activity` | `Companies`, `Contacts`, `Intent`, `Leads`, `Notifications` |
| **Intent** | Deterministic scoring rules, normalization (`0–100`), classification, recalculation | Pure domain service | `Activities`, `Companies`, `Notifications` |
| **Campaigns** | Campaign CRUD, audience matching, `CampaignAccount` membership, attribution metrics | `Campaign`, `CampaignAccount` | `Companies`, `Contacts`, `Leads`, `Notifications` |
| **Analytics** | Read-only MongoDB aggregations for KPIs and charts | Aggregation pipelines | `Companies`, `Contacts`, `Leads`, `Campaigns`, `Activities` |
| **Tasks** | Task CRUD, assignment, due-date tracking, overdue detection, scheduler hooks | `Task` | `Companies`, `Leads`, `Users`, `Notifications` |
| **Notifications** | Persistent notification storage, deduplication key, read status, post-commit Socket.IO | `Notification` | `Users`, `Socket.IO` |
| **AI** | Provider-independent assistant, server-side tool execution, prompt guardrails | Provider Adapter + Tools | `Companies`, `Activities`, `Leads`, `Tasks` (via services) |

### 5.3 Preventing Circular Dependencies
- **Strict Dependency Direction**: Base entities (`Users`, `Companies`, `Contacts`) sit at the bottom; workflow modules (`Leads`, `Campaigns`, `Tasks`, `Activities`, `Intent`) call base services; `Analytics` and `AI` are read-only consumers at the top.
- **Session Revocation**: `UsersService` calls `AuthService.revokeAllUserSessions(userId)` on deactivation/password reset; `AuthService` queries `User` via `UsersService` or `User` model—never importing `UsersService` to avoid a cycle.

---

## 6. Database Architecture and Data Model

### 6.1 Document Modeling Strategy (Embed vs. Reference)
- **Reference (`ObjectId`)**: Used for all 1-to-many and many-to-many relationships where child records grow independently (`RefreshTokens -> User`, `Contacts -> Company`, `Leads -> Company/Contact/User/Campaign`, `Activities -> Company`, `CampaignAccounts -> Campaign/Company`, `Tasks -> Company/Lead/User`, `Notifications -> User`).
- **Why Activities Are NOT Embedded in Companies**: Embedding activities inside `Company` creates an **unbounded array anti-pattern** risking MongoDB's `16 MB` BSON limit, causing document relocation overhead on writes, and blocking efficient time-series queries.
- **Controlled Denormalization**: `Company` stores `intentScore` (`0–100`), `intentLevel` (`low`/`medium`/`high`), and `lastActivityAt` updated atomically inside the same transaction as `Activity` insertion.

### 6.2 Core Collections (10 Collections)

#### 1. `Users`
- **Purpose**: Platform users, RBAC roles, and account lifecycle state.
- **Fields**: `name` (String, required, trim, max 100), `email` (String, required, unique, lowercase, trim), `passwordHash` (String, required, `select: false`), `role` (String, enum `['admin', 'sales_manager', 'sales_rep', 'marketing_manager']`, required), `isActive` (Boolean, default `true`), `lastLoginAt` (Date), `passwordChangedAt` (Date).
- **Timestamps**: `createdAt`, `updatedAt`.
- **Indexes**: `{ email: 1 }` (unique), `{ role: 1, isActive: 1 }`.
- **Access & Archival**: Managed exclusively by `Admin` (except self password change). Deactivation sets `isActive: false` and revokes all `RefreshTokens`.

#### 2. `RefreshTokens`
- **Purpose**: Secure, revocable, rotating refresh token sessions (P1).
- **Fields**: `user` (ObjectId ref `User`, required), `tokenHash` (String, required, SHA-256 hex digest), `familyId` (String, required, UUID for rotation family tracking), `isRevoked` (Boolean, default `false`), `revokedAt` (Date), `revokedReason` (String, enum `['logout', 'rotated', 'reuse_detected', 'password_change', 'account_deactivated', 'admin_revoked']`), `replacedByTokenHash` (String), `expiresAt` (Date, required), `createdByIp` (String), `userAgent` (String).
- **Timestamps**: `createdAt`, `updatedAt`.
- **Indexes**: `{ tokenHash: 1 }` (unique), `{ user: 1, isRevoked: 1 }`, `{ familyId: 1 }`, `{ expiresAt: 1 }` (TTL index `expireAfterSeconds: 0` for automatic cleanup of expired tokens).

#### 3. `Companies`
- **Purpose**: Target B2B accounts.
- **Fields**:
  - *Required*: `name` (String, trim, max 150), `industry` (String, trim, max 100), `country` (String, trim, max 100), `companySize` (String, enum `['small', 'medium', 'large', 'enterprise']`), `status` (String, enum `['prospect', 'customer', 'inactive']`, default `'prospect'`), `owner` (ObjectId ref `User` — represents the **assigned sales representative**).
  - *Optional*: `website` (String, URL-validated), `domain` (String, lowercase, trim), `location` (String, trim, max 150), `city` (String, trim, max 100), `employeeCount` (Number, min `1`), `annualRevenue` (Number, min `0`), `lastActivityAt` (Date).
  - *System / Scoring*: `intentScore` (Number, min `0`, max `100`, default `0`), `intentLevel` (String, enum `['low', 'medium', 'high']`, default `'low'`), `isDemoAccount` (Boolean, default `false` — marks predefined demo-eligible companies for ERP demo switcher), `isArchived` (Boolean, default `false`), `archivedAt` (Date).
- **Timestamps**: `createdAt`, `updatedAt`.
- **Indexes**: `{ domain: 1 }` (unique, sparse), `{ industry: 1, country: 1, intentScore: -1 }`, `{ owner: 1, isArchived: 1 }`, `{ status: 1, isArchived: 1 }`, `{ isDemoAccount: 1, isArchived: 1 }`, `{ intentScore: -1 }`, text index `{ name: 'text', domain: 'text' }`.
- **Ownership & Archival**: `owner` is the assigned Sales Rep. Sales Managers and Admins can reassign `owner`. Archiving (`isArchived: true`) hides the company from active lists/campaign enrollment while preserving historical `Activities`, `Leads`, and `CampaignAccounts`.

#### 4. `Contacts`
- **Purpose**: Individual stakeholders at target companies.
- **Fields**: `company` (ObjectId ref `Company`, required), `firstName` (String, required), `lastName` (String, required), `email` (String, required, lowercase), `phone` (String), `jobTitle` (String), `department` (String), `isPrimary` (Boolean, default `false`), `owner` (ObjectId ref `User`, required), `isArchived` (Boolean, default `false`), `archivedAt` (Date).
- **Timestamps**: `createdAt`, `updatedAt`.
- **Indexes**: `{ company: 1, email: 1 }` (unique), `{ owner: 1, isArchived: 1 }`.

#### 5. `Leads`
- **Purpose**: Sales pipeline opportunities linked to an account and optional contact.
- **Fields**: `title` (String, required, max 160), `company` (ObjectId ref `Company`, optional — required for verified/CRM-created leads; `null` for unverified public enquiries), `isVerifiedCompany` (Boolean, default `true`), `enquiryCompanyName` (String, max 150 — unverified self-reported name when `company` is `null`), `enquiryIdempotencyKey` (String, optional — client idempotency key for public `erp_enquiry` submissions), `contact` (ObjectId ref `Contact`), `assignedTo` (ObjectId ref `User`, required), `source` (String, enum `['erp_enquiry', 'campaign', 'manual', 'outbound']`, required), `campaign` (ObjectId ref `Campaign`, optional — `null` when enquiry has no verified campaign context), `status` (String, enum `['new', 'contacted', 'qualified', 'proposal', 'negotiation', 'converted', 'lost']`, default `'new'`, required), `estimatedValue` (Number, min `0`, default `0`), `notes` (String, max 2000), `convertedAt` (Date), `lostReason` (String, max 300), `isArchived` (Boolean, default `false`), `archivedAt` (Date).
- **Timestamps**: `createdAt`, `updatedAt`.
- **Indexes**: `{ company: 1, status: 1 }`, `{ assignedTo: 1, status: 1 }`, `{ campaign: 1, status: 1 }`, `{ enquiryIdempotencyKey: 1 }` (unique, sparse — enforces durable idempotency for both verified and unverified public enquiries), `{ createdAt: -1 }`.

#### 6. `Activities`
- **Purpose**: Immutable log of tracked visitor/buyer interactions from the ERP demo.
- **Fields**: `company` (ObjectId ref `Company`, required), `contact` (ObjectId ref `Contact`), `visitorId` (String, required, UUID), `sessionId` (String, required, UUID), `eventType` (String, enum `['homepage_visit', 'product_visit', 'pricing_visit', 'brochure_download', 'contact_submission', 'repeated_visit']`, required), `pageUrl` (String, max 500), `pointsAwarded` (Number, required, min `0`, max `30`), `idempotencyKey` (String, required), `metadata` (Strict event-validated subdocument — **never** arbitrary `Mixed`; see Section 6.3), `occurredAt` (Date, required, default `Date.now`).
- **Timestamps**: `createdAt` (immutable).
- **Indexes**: `{ company: 1, occurredAt: -1 }`, `{ idempotencyKey: 1 }` (unique), `{ visitorId: 1, company: 1, sessionId: 1 }`.

#### 7. `Campaigns`
- **Purpose**: ABM marketing campaigns targeting filtered account segments.
- **Fields**: `name` (String, required, max 150), `description` (String, max 1000), `channel` (String, enum `['email', 'linkedin', 'webinar', 'outbound', 'multi_channel']`, required), `status` (String, enum `['draft', 'active', 'paused', 'completed', 'archived']`, default `'draft'`), `audienceCriteria` (Strict object: `{ industry?, country?, minIntentScore?, companySizes?[] }`), `targetLeadCount` (Number, min `1`), `startDate` (Date), `endDate` (Date), `createdBy` (ObjectId ref `User`, required).
- **Timestamps**: `createdAt`, `updatedAt`.
- **Indexes**: `{ status: 1, startDate: -1 }`, `{ createdBy: 1 }`.

#### 8. `CampaignAccounts`
- **Purpose**: Explicit many-to-many join collection linking `Campaigns` and `Companies`.
- **Fields**: `campaign` (ObjectId ref `Campaign`, required), `company` (ObjectId ref `Company`, required), `enrollmentStatus` (String, enum `['targeted', 'engaged', 'converted', 'excluded']`, default `'targeted'`), `addedBy` (ObjectId ref `User`, required), `addedAt` (Date, default `Date.now`).
- **Timestamps**: `createdAt`, `updatedAt`.
- **Indexes**: `{ campaign: 1, company: 1 }` (unique), `{ company: 1 }`.

#### 9. `Tasks`
- **Purpose**: Actionable follow-up work items assigned to team members.
- **Fields**: `title` (String, required, max 160), `description` (String, max 1000), `assignedTo` (ObjectId ref `User`, required), `createdBy` (ObjectId ref `User`, required), `company` (ObjectId ref `Company`), `lead` (ObjectId ref `Lead`), `dueDate` (Date, required), `priority` (String, enum `['low', 'medium', 'high']`, default `'medium'`), `status` (String, enum `['pending', 'in_progress', 'completed']`, default `'pending'`), `completedAt` (Date).
- **Timestamps**: `createdAt`, `updatedAt`.
- **Indexes**: `{ assignedTo: 1, status: 1, dueDate: 1 }`, `{ status: 1, dueDate: 1 }`, `{ company: 1 }`, `{ lead: 1 }`.

#### 10. `Notifications`
- **Purpose**: Persistent per-user alerts delivered alongside post-commit Socket.IO push events.
- **Fields**: `recipient` (ObjectId ref `User`, required), `type` (String, enum `['high_intent_company', 'lead_assigned', 'task_due_soon', 'lead_status_changed', 'campaign_target_reached']`, required), `title` (String, required, max 160), `message` (String, required, max 500), `entityType` (String, enum `['company', 'lead', 'task', 'campaign']`), `entityId` (ObjectId), `deduplicationKey` (String — optional deterministic key for scheduler/threshold idempotency), `isRead` (Boolean, default `false`), `readAt` (Date).
- **Timestamps**: `createdAt`, `updatedAt`.
- **Indexes**: `{ recipient: 1, isRead: 1, createdAt: -1 }`, `{ deduplicationKey: 1 }` (unique, sparse).

### 6.3 Strict Activity Metadata Schemas
Arbitrary `Mixed` objects are **prohibited**. Request payload size on `/api/v1/activities/ingest` is capped at `16 KB`, unknown keys are rejected (`400`), and `metadata` is validated per `eventType`:
- `homepage_visit` / `product_visit` / `pricing_visit`: `{ pageTitle?: String(max 120), referrer?: String(max 250) }`
- `brochure_download`: `{ brochureName: String(required, max 120), brochureVersion?: String(max 30) }`
- `contact_submission`: `{ contactName: String(required, max 100), contactEmail: Email(required), enquirySubject?: String(max 150), enquiryMessage?: String(max 1000) }` *(no sensitive fields like passwords/tokens/IPs stored)*
- `repeated_visit`: `{ previousSessionId: UUID(required) }`

### 6.4 Entity Relationship Diagram

```mermaid
erDiagram
    USERS ||--o{ REFRESH_TOKENS : "holds"
    USERS ||--o{ COMPANIES : "owns (sales rep)"
    USERS ||--o{ CONTACTS : "owns"
    USERS ||--o{ LEADS : "assignedTo"
    USERS ||--o{ CAMPAIGNS : "createdBy"
    USERS ||--o{ TASKS : "assignedTo"
    USERS ||--o{ NOTIFICATIONS : "receives"

    COMPANIES ||--o{ CONTACTS : "has"
    COMPANIES ||--o{ LEADS : "has"
    COMPANIES ||--o{ ACTIVITIES : "generates"
    COMPANIES ||--o{ CAMPAIGN_ACCOUNTS : "enrolled in"
    COMPANIES ||--o{ TASKS : "linked to"

    CONTACTS ||--o{ LEADS : "primary contact"
    CAMPAIGNS ||--o{ CAMPAIGN_ACCOUNTS : "targets"
    CAMPAIGNS ||--o{ LEADS : "attributes"
    LEADS ||--o{ TASKS : "linked to"
```

---

## 7. Authentication and Authorization Architecture

### 7.1 Cookie-Based Authentication & Refresh Lifecycle (P1 — Approved)
- **Password Hashing**: `bcrypt` (cost factor `12`). `passwordHash` uses `select: false`.
- **Access Token**: Short-lived JWT (`15m`, HS256, signed with `JWT_ACCESS_SECRET`) containing `{ sub: userId, role }` stored in `HttpOnly` cookie `mp_access_token`.
- **Refresh Token**: Cryptographically random `48`-byte hex string (`crypto.randomBytes(48).toString('hex')`) stored in `HttpOnly` cookie `mp_refresh_token` (`Path: '/api/v1/auth'`, `7d` expiry). Only its SHA-256 `tokenHash` is stored in `RefreshTokens`.
- **Token Rotation, Cross-Tab Concurrency & Reuse Detection (Approved)**:
  - **Browser Coordination vs. Backend Security Enforcement**: Cross-tab coordination (`navigator.locks`, `refreshPromise`, `BroadcastChannel`) is a **browser-side UX and race-avoidance mechanism** so parallel tabs do not accidentally replay an already-rotated refresh token. **Backend security enforcement** (atomic rotation, SHA-256 token hashing, `HttpOnly` cookies, and strict token-family revocation on replay) remains unconditional and never relies on client cooperation.
  - **Mandatory Web Locks API & Fail-Safe Behavior (Approved)**:
    1. **Web Locks Required**: The browser **Web Locks API** (`navigator.locks.request('mp_auth_refresh', ...)`) is **mandatory** for automatic cross-tab refresh coordination, combined with the in-tab `refreshPromise` mutex for same-tab request coordination and **`BroadcastChannel('mp_auth_channel')`** for non-sensitive coordination messages (`{ type: 'REFRESH_SUCCESS', refreshedAt }` only — **never** access tokens, refresh tokens, cookies, or credentials).
    2. **Capability Detection & Safe Failure**: Before attempting automatic refresh, `apps/web` (`apiClient.js`) checks for `navigator?.locks?.request` support. If the Web Locks API is unavailable, `apiClient.js` **must not** silently fall back to an in-tab-only mutex for automatic refresh; it fails safely, skips automatic refresh, and displays a clear, actionable message instructing the user to sign in again (or use a browser supporting the Web Locks API).
    3. **Normal Cross-Tab Flow**: When a tab receives `401 TOKEN_EXPIRED` at `failedAt`, it requests the origin-scoped `'mp_auth_refresh'` lock. Once holding the lock, if `lastBroadcastRefreshAt > failedAt`, another tab already rotated the `HttpOnly` cookies; this tab skips `/auth/refresh` and directly retries its original API request. Otherwise, it calls `POST /api/v1/auth/refresh`, broadcasts `REFRESH_SUCCESS` on success, and releases the lock.
    4. **Tab Crash Recovery & User-Visible Consequence**: If the lock-holding tab crashes or closes mid-request, the browser automatically releases the Web Lock. If it crashed *after* the server already rotated the cookie, the next tab's refresh attempt triggers backend reuse detection, revoking the token family and requiring the user to sign in again cleanly. Security is never weakened.
  - **Atomic Backend Rotation**: `POST /api/v1/auth/refresh` hashes the incoming `mp_refresh_token` cookie and performs an atomic `findOneAndUpdate({ tokenHash, isRevoked: false, expiresAt: { $gt: now } }, { $set: { isRevoked: true, revokedAt: now, revokedReason: 'rotated' } })`.
  - **Handling Concurrent Requests & Genuine Reuse (No Grace Period)**: We do **not** introduce a token-reuse grace period or weaken token-family revocation to accommodate races. If a valid token is not matched by the atomic update, the backend checks whether `tokenHash` exists with `isRevoked: true`. If so, **token reuse is detected**: the backend immediately revokes **all** tokens in that `familyId` (`revokedReason: 'reuse_detected'`), clears auth cookies, and returns `401`. Otherwise (missing/expired), it returns `401`. On atomic success, a new refresh token in the same `familyId` is stored (`replacedByTokenHash` recorded) and fresh `mp_access_token` and `mp_refresh_token` cookies are issued.
- **Session Invalidation & JWT Timestamp Comparison**:
  - `POST /api/v1/auth/logout`: Marks current refresh token `isRevoked: true` (`'logout'`) and clears cookies.
  - Password change (`PATCH /api/v1/auth/password`) or Admin deactivation (`PATCH /api/v1/users/:id` with `isActive: false`): Revokes **all** active `RefreshTokens` for that user (`'password_change'` / `'account_deactivated'`).
  - **Normalized `iat` vs. `passwordChangedAt` Check**: JWT `iat` is issued in **Unix seconds**, while JavaScript `Date` timestamps are in **milliseconds**. Auth middleware normalizes `passwordChangedAt` to seconds (`const changedAtSec = Math.floor(user.passwordChangedAt.getTime() / 1000)`) and fails closed by rejecting the access token if `decoded.iat <= changedAtSec` (also verifying `user.isActive === true`). To support immediate post-change re-login without weakening `authenticate.js`, `loginWithEmailAndPassword` waits until the next Unix second if `currentSec <= changedAtSec` before issuing the new access token.
- **Cookie Options (Local Dev vs. Production)**:
  - `mp_access_token`: `{ httpOnly: true, sameSite: 'lax', secure: NODE_ENV === 'production', path: '/api/v1', maxAge: 15 * 60 * 1000 }`
  - `mp_refresh_token`: `{ httpOnly: true, sameSite: 'lax', secure: NODE_ENV === 'production', path: '/api/v1/auth', maxAge: 7 * 24 * 60 * 60 * 1000 }`
  - *(Local dev runs over HTTP on `localhost`, so `secure: false` locally and `secure: true` in production HTTPS.)*

### 7.2 CSRF & CORS Protection (P1 — Approved)
- **CSRF Mechanism (Signed Double-Submit Cookie + Origin Check)**:
  - `GET /api/v1/auth/csrf-token` (and login/refresh responses) sets a readable, HMAC-signed cookie `mp_csrf` (`httpOnly: false`, `sameSite: 'lax'`, `secure: NODE_ENV === 'production'`, `path: '/'`) containing `{nonce}.{hmac(nonce, CSRF_SECRET)}`.
  - Every unsafe request (`POST`, `PUT`, `PATCH`, `DELETE`) on cookie-authenticated routes—including `/auth/login`, `/auth/refresh`, `/auth/logout`, and all `/api/v1/*` CRM endpoints—must include `X-CSRF-Token` matching `mp_csrf` with a valid HMAC signature, **and** pass `Origin`/`Referer` allowlist verification (`http://localhost:5173`).
- **Two-Origin Interaction**:
  - `apps/web` (`http://localhost:5173`) is allowlisted in `CORS_ORIGINS` with `credentials: true` and sends `mp_access_token`/`mp_refresh_token` + `X-CSRF-Token`.
  - `apps/erp-demo` (`http://localhost:5174`) is allowlisted **only** on `POST /api/v1/activities/ingest` and `GET /api/v1/activities/demo-companies` with `credentials: false` (no CRM cookies sent or accepted).

### 7.3 Admin-Controlled User Creation & First-Admin Bootstrap (P2 — Approved)
- **No Public Registration**: `/api/v1/auth/register` is **not** exposed. Only an authenticated `Admin` can create users via `POST /api/v1/users` and assign roles (`admin`, `sales_manager`, `sales_rep`, `marketing_manager`).
- **First-Admin Bootstrap**: Executed locally via `node apps/api/src/scripts/bootstrapAdmin.js`. The script connects to `MONGODB_URI`, aborts if any `role: 'admin'` user already exists, reads `BOOTSTRAP_ADMIN_NAME`, `BOOTSTRAP_ADMIN_EMAIL`, and `BOOTSTRAP_ADMIN_PASSWORD` from temporary environment variables (or interactive stdin prompt), validates password strength (`>= 12` chars), hashes with `bcrypt`, and inserts the Admin. **Zero hardcoded default credentials** and **zero unauthenticated Admin endpoints**.

### 7.4 Role-Based Access Control (RBAC) & MVP Scope
- **Sales Manager Scope (MVP)**: **Platform-wide** sales visibility across all sales representatives, accounts, and leads (no `manager` hierarchy field required in `User` for MVP; team-scoping can be added in a future phase if multi-team orgs are introduced).
- **Sales Representative Scope**: Strictly scoped to records where `Company.owner === req.user.id` or `Lead.assignedTo === req.user.id` (enforced in backend service queries).
- **Marketing Manager Scope**: Full campaign management (`Campaigns`, `CampaignAccounts`) and read-only access to eligible `Companies` and `Contacts` for audience selection; cannot modify `Company.owner` or mutate sales pipeline stages.

| Resource / Action | Admin | Sales Manager | Sales Rep | Marketing Manager |
|---|:---:|:---:|:---:|:---:|
| `Users`: Create / Role / Activate-Deactivate | Full | Denied | Denied | Denied |
| `Users`: List Sales Reps (for assignment) | All | All | Denied | Denied |
| `Companies`: List / Read | All | All | Assigned (`owner`) | All (read-only) |
| `Companies`: Create | All | All | Self as `owner` | Denied |
| `Companies`: Update / Reassign `owner` | All | All | Own (cannot reassign `owner`) | Denied |
| `Companies`: Archive | All | All | Denied | Denied |
| `Contacts`: Read / Create / Update / Archive | All | All | For owned companies | Read-only |
| `Leads`: List / Read | All | All | Assigned (`assignedTo`) | Campaign-attributed |
| `Leads`: Create / Reassign | All | All | Self-assigned on owned company | Create from campaign |
| `Leads`: Update Status | All | All | Assigned (`assignedTo`) | Denied |
| `Leads`: Archive | All | All | Denied | Denied |
| `Activities`: View Company Timeline | All | All | Owned companies | All |
| `Intent`: Manual Recalculate | All | All | Denied | Denied |
| `Campaigns` & `CampaignAccounts`: CRUD / Enroll | All | Read-only | Read-only | Full |
| `Analytics`: Overview & Charts | Global | Global | Personal (`owner`/`assignedTo`) | Campaign & Account |
| `Tasks`: CRUD | All | All | Own assigned/created | Denied |
| `Notifications`: Read / Mark Read | Own | Own | Own | Own |
| `AI Assistant`: Query | Full (RBAC-scoped) | Full (RBAC-scoped) | Scoped to own data | Scoped to accounts/campaigns |

- **Backend Enforcement Primitives (`Part 07C`)**:
  - `src/middleware/authorize.js`: `requireRole(...roles)` and `requirePermission(...permissions)` (default-deny, relying strictly on MongoDB-backed `req.user.role` from `authenticate.js`).
  - `src/modules/auth/permissions.js`: Canonical `PERMISSIONS` constants and `ROLE_PERMISSION_LISTS` mapping matching the table above.
  - `src/modules/auth/authorization.policy.js`: Server-side query scoping (`buildCompanyScopeFilter`, `buildLeadScopeFilter`, `buildTaskScopeFilter`, `buildNotificationScopeFilter`) and resource/company-boundary assertions (`assertCompanyAccess`, `assertContactAccess`, `assertLeadAccess`, `assertTaskAccess`, `assertNotificationAccess`, `assertNoOwnershipEscalation`).
  - `src/shared/objectId.js`: `assertValidObjectId` and `validateObjectIdParam` (`400 INVALID_ID`).

---

## 8. API Architecture

### 8.1 REST Conventions
- **Base Path**: `/api/v1`
- **Default Validation Policy (Strict Rejection)**: Every endpoint enforces strict request schemas (params, query, body) that **reject unexpected fields** (`400 Bad Request`) rather than silently stripping them. NoSQL operator keys (e.g., `$ne`, `$gt`) passed where primitives are expected are rejected by strict type validation. List endpoints use explicit **allowlisted filter and sort fields** and server-constructed Mongoose queries—preserving legitimate business text (e.g., `$500.00`, `Dr. A. Sharma`). *(No blanket `$`/`.` stripping is performed; any future endpoint requiring partial unknown-key tolerance must be explicitly documented as an exception.)*
- **Response Envelope**:
  - Success: `{ "success": true, "data": ..., "meta": { "page": 1, "limit": 20, "total": 100, "totalPages": 5 } }`
  - Error: `{ "success": false, "error": { "code": "VALIDATION_ERROR", "message": "...", "details": [...], "requestId": "req_..." } }`
- **Rate Limiting**: `/auth/login` & `/auth/refresh` (`10 req / 15m`), `/activities/ingest` (`60 req / 1m`), `/ai/query` (`20 req / 15m`).
- **OpenAPI / Swagger**: Served at `/api-docs` in development.

### 8.2 Endpoint Inventory

| Method & Route | Auth | Required Permission | Validation | Success | Key Errors |
|---|---|---|---|---|---|
| `GET /api/v1/health` | Public | None | None | `200` `{ status, db }` | `503` DB down |
| `GET /api/v1/auth/csrf-token` | Public | None | Origin check | `200` sets `mp_csrf` | `403` Bad origin |
| `POST /api/v1/auth/login` | Public | CSRF | `{ email, password }` | `200` User + cookies | `400`, `401`, `403`, `429` |
| `POST /api/v1/auth/refresh` | Refresh Cookie | CSRF | Cookie present | `200` Rotated cookies | `401`, `403` |
| `POST /api/v1/auth/logout` | Authenticated | CSRF | Cookie present | `204` Revoked & cleared | `401`, `403` |
| `GET /api/v1/auth/me` | Authenticated | Any active role | Valid access cookie | `200` User | `401` |
| `PATCH /api/v1/auth/password` | Authenticated | CSRF + Self | `{ currentPassword, newPassword, confirmPassword }` | `200` Revokes all sessions & clears cookies | `400`, `401`, `403`, `429` |
| `GET /api/v1/users` | Authenticated | Admin (`users:manage`), Sales Mgr (`users:list_sales_reps`) | Query: `search, role, isActive, sort, page, limit` | `200` Paginated Users[] (minimal fields for Sales Mgr) | `400`, `401`, `403` |
| `POST /api/v1/users` | Authenticated | Admin + CSRF | `{ name, email, password, role }` | `201` User | `400`, `401`, `403`, `409` |
| `PATCH /api/v1/users/:id` | Authenticated | Admin + CSRF | ObjectId, `{ role?, isActive? }` | `200` User (protects last Admin; revokes sessions if false) | `400`, `401`, `403`, `404`, `409` |
| `GET /api/v1/companies` | Authenticated | RBAC-scoped | Query: `industry, country, status, size, minIntent, search, page, limit, sort` | `200` Paginated | `400`, `401` |
| `POST /api/v1/companies` | Authenticated | Admin, Sales Mgr, Sales Rep + CSRF | Required Company fields | `201` Company | `400`, `403`, `409` |
| `GET /api/v1/companies/:id` | Authenticated | RBAC / Owner | ObjectId | `200` Company | `400`, `403`, `404` |
| `PATCH /api/v1/companies/:id` | Authenticated | Admin, Sales Mgr, Owner + CSRF | ObjectId, partial fields | `200` Company | `400`, `403`, `404`, `409` |
| `DELETE /api/v1/companies/:id` | Authenticated | Admin, Sales Mgr + CSRF | ObjectId | `200` Archived | `400`, `403`, `404` |
| `GET /api/v1/contacts` | Authenticated | RBAC-scoped | Query: `companyId, search, page, limit` | `200` Paginated | `400`, `401` |
| `POST /api/v1/contacts` | Authenticated | Admin, Sales Mgr, Owner + CSRF | `{ company, firstName, lastName, email, ... }` | `201` Contact | `400`, `403`, `404`, `409` |
| `PATCH /api/v1/contacts/:id` | Authenticated | Admin, Sales Mgr, Owner + CSRF | ObjectId, partial fields | `200` Contact | `400`, `403`, `404`, `409` |
| `DELETE /api/v1/contacts/:id` | Authenticated | Admin, Sales Mgr, Owner + CSRF | ObjectId | `200` Archived | `400`, `403`, `404` |
| `GET /api/v1/leads` | Authenticated | RBAC-scoped | Query: `status, assignedTo, company, campaign, page, limit` | `200` Paginated | `400`, `401` |
| `POST /api/v1/leads` | Authenticated | Admin, Sales Mgr, Sales Rep, Mktg Mgr + CSRF | `{ title, company, assignedTo, source, ... }` | `201` Lead | `400`, `403`, `404` |
| `PATCH /api/v1/leads/:id` | Authenticated | Admin, Sales Mgr, Assignee + CSRF | ObjectId, allowed fields | `200` Lead | `400`, `403`, `404` |
| `PATCH /api/v1/leads/:id/status` | Authenticated | Admin, Sales Mgr, Assignee + CSRF | ObjectId, valid transition to `{ status, lostReason? }` | `200` Lead | `400`, `403`, `404`, `422` |
| `DELETE /api/v1/leads/:id` | Authenticated | Admin, Sales Mgr + CSRF | ObjectId | `200` Archived | `400`, `403`, `404` |
| `GET /api/v1/activities/demo-companies` | Public (ERP Origin) | None | None | `200` `[{ id, name }]` (`isDemoAccount: true`) | `403` Bad origin |
| `POST /api/v1/activities/ingest` | Public (ERP Origin) | Rate Limit | `{ visitorId, sessionId, eventType, idempotencyKey, demoCompanyId?, metadata }` | `201` Accepted | `400`, `409` dup, `429` |
| `GET /api/v1/companies/:id/activities` | Authenticated | RBAC / Owner | ObjectId, `page, limit, eventType` | `200` Paginated | `400`, `403`, `404` |
| `POST /api/v1/companies/:id/intent/recalculate` | Authenticated | Admin, Sales Mgr + CSRF | ObjectId | `200` `{ intentScore, intentLevel }` | `400`, `403`, `404` |
| `GET /api/v1/campaigns` | Authenticated | Any active role | `status, channel, page, limit` | `200` Paginated | `400`, `401` |
| `POST /api/v1/campaigns` | Authenticated | Admin, Marketing Mgr + CSRF | `{ name, channel, audienceCriteria, ... }` | `201` Campaign | `400`, `403` |
| `GET /api/v1/campaigns/:id` | Authenticated | Any active role | ObjectId | `200` Campaign + computed metrics | `400`, `404` |
| `PATCH /api/v1/campaigns/:id` | Authenticated | Admin, Marketing Mgr + CSRF | ObjectId, partial fields | `200` Campaign | `400`, `403`, `404` |
| `POST /api/v1/campaigns/:id/accounts` | Authenticated | Admin, Marketing Mgr + CSRF | ObjectId, `{ companyIds[] }` or `{ applyCriteria: true }` | `200` Enrolled summary | `400`, `403`, `404` |
| `GET /api/v1/analytics/overview` | Authenticated | RBAC-scoped (`analytics:read`) | Query: `range, startDate?, endDate?` | `200` KPI summary | `400`, `401` |
| `GET /api/v1/analytics/leads` | Authenticated | RBAC-scoped (`analytics:read`) | Query: `range, startDate?, endDate?` | `200` Lead pipeline & cohort conversion | `400`, `401` |
| `GET /api/v1/analytics/intent` | Authenticated | RBAC-scoped (`analytics:read`) | Query: `range, startDate?, endDate?` | `200` Intent tiers, buckets, top accounts, activity pts | `400`, `401` |
| `GET /api/v1/analytics/campaigns` | Authenticated | RBAC-scoped (`analytics:read`) | Query: `range, startDate?, endDate?` | `200` Campaign lifecycle, targets, attributed/converted leads | `400`, `401` |
| `GET /api/v1/analytics/activities` | Authenticated | RBAC-scoped (`analytics:read`) | Query: `range, startDate?, endDate?, eventType?, page, limit` | `200` Paginated activity feed | `400`, `401` |
| `GET /api/v1/tasks` | Authenticated | RBAC-scoped (`tasks:read`) | `status, priority, assignedTo, company, lead, overdue, dueSoon, search, sort, page, limit` | `200` Paginated | `400`, `401`, `403` |
| `POST /api/v1/tasks` | Authenticated | Any active role + CSRF | `{ title, assignedTo?, dueDate, priority?, description?, company?, lead? }` | `201` Task | `400`, `403`, `404` |
| `GET /api/v1/tasks/:id` | Authenticated | Admin, Sales Mgr, Assignee/Creator | ObjectId | `200` Task | `400`, `401`, `404` |
| `PATCH /api/v1/tasks/:id` | Authenticated | Admin, Sales Mgr, Assignee/Creator + CSRF | ObjectId, partial fields | `200` Task | `400`, `403`, `404` |
| `PATCH /api/v1/tasks/:id/complete` | Authenticated | Admin, Sales Mgr, Assignee/Creator + CSRF | ObjectId | `200` Task | `400`, `401`, `404` |
| `DELETE /api/v1/tasks/:id` | Authenticated | Admin, Sales Mgr, Creator + CSRF | ObjectId | `204` | `400`, `403`, `404` |
| `GET /api/v1/notifications` | Authenticated | Self (`recipient`) | `unreadOnly, page, limit` | `200` Paginated + `unreadCount` | `400`, `401` |
| `GET /api/v1/notifications/unread-count` | Authenticated | Self (`recipient`) | None | `200` `{ count }` | `401` |
| `PATCH /api/v1/notifications/:id/read` | Authenticated | Recipient only + CSRF | ObjectId | `200` Notification | `400`, `401`, `404` |
| `PATCH /api/v1/notifications/read-all` | Authenticated | Self + CSRF | None | `200` `{ modifiedCount }` | `401` |
| `POST /api/v1/ai/query` | Authenticated | RBAC + CSRF + Rate Limit | `{ question }` (`<= 500` chars) | `200` `{ answer, citations, provider }` | `400`, `429`, `503` |

---

## 9. ERP Demo Website and Visitor Tracking

### 9.1 Pages & Tracked Events
- **Pages**: `Home`, `Product`, `Pricing`, `About`, `Contact`, `Brochure` (download trigger).
- **Tracked Events**: `homepage_visit`, `product_visit`, `pricing_visit`, `brochure_download`, `contact_submission`, `repeated_visit`.

### 9.2 Company Identification Security & Lifecycle (P4 — Approved)
- **Why IP-Based Identification Is Not Used**: IP addresses are shared, dynamic, VPN-masked, or ISP-assigned and **cannot** reliably identify anonymous B2B visitors as specific real-world companies without paid enrichment—and even then remain probabilistic. MarketPulse explicitly separates simulated demo tracking from verified CRM accounts:
  1. **Explicit Demo Company Switcher (`demoCompanyId`)**: The ERP demo fetches eligible demo companies from `GET /api/v1/activities/demo-companies` and sends `demoCompanyId` (`ObjectId`). The backend **independently validates** that `demoCompanyId` exists, has `isDemoAccount: true`, and `isArchived: false`. Browser-submitted `domain` strings are **never** trusted as proof of identity.
  2. **Contact-Form Email-Domain Matching *(Approved Option B — Association Without Verified Ownership)***: On `contact_submission`, if `demoCompanyId` is not supplied, `metadata.contactEmail` is normalized (lowercase, trimmed) and validated (RFC format). Free/consumer email domains (`gmail.com`, `yahoo.com`, `outlook.com`, etc.) are excluded from domain matching. If the corporate domain exactly matches an existing non-archived `Companies.domain`, the enquiry associates with that company (`Lead.company = matched._id`, `source: 'erp_enquiry'`, `campaign: null`), **but domain matching alone does not prove email ownership or company verification**: `Lead.isVerifiedCompany` remains `false`, `enquiryCompanyName` is preserved, and `Contact` creation is deferred until Sales Manager / owner verification in the CRM (so unverified public submissions never create contacts that appear verified).
  3. **Unverified Enquiries (Never Auto-Create Companies)**: MarketPulse **never** automatically creates a CRM `Company` from an arbitrary public email submission. If neither a valid `demoCompanyId` nor an existing `Companies.domain` matches, the submission is recorded as an **unverified enquiry** (`Lead` with `company: null`, `isVerifiedCompany: false`, `enquiryCompanyName` preserved, `source: 'erp_enquiry'`, no `Activity` or company intent score mutation), and routed to a **triage owner** (the first active `Sales Manager`, falling back to an active `Admin`) so a human reviews and links or creates the company intentionally.
- **Visitor & Session Lifecycle**: `visitorId` (`crypto.randomUUID()`) is stored in `localStorage` with a `90`-day client-side expiry/reset option; `sessionId` (`crypto.randomUUID()`) is stored in `sessionStorage` per browser tab session. No third-party tracking cookies or invasive fingerprinting are used.

### 9.3 Event Flow & Transaction Diagram

```mermaid
sequenceDiagram
    actor Visitor as Demo Visitor (ERP Site)
    participant ERP as ERP Demo (localhost:5174)
    participant API as Express Ingest API
    participant DB as MongoDB (rs0 Transaction)
    participant IO as Socket.IO

    Visitor->>ERP: Visits Pricing / Downloads Brochure / Submits Enquiry
    ERP->>API: POST /api/v1/activities/ingest (visitorId, sessionId, demoCompanyId?, eventType, idempotencyKey, metadata)
    API->>API: Validate origin, rate limit, strict schema & metadata
    API->>DB: Start MongoDB Transaction Session
    API->>DB: Resolve Company (validated demoCompanyId or existing corporate domain; NEVER auto-create Company)
    alt Company Resolved
        API->>DB: Check/Insert Activity (unique idempotencyKey) & optional repeated_visit
        API->>DB: Recalculate Company intentScore & intentLevel (0-100)
        opt contact_submission
            alt Explicit demoCompanyId
                API->>DB: Upsert Contact & Create Verified Lead (isVerifiedCompany=true, assignedTo Company.owner)
            else Corporate Email-Domain Match (No Email Ownership Proof)
                API->>DB: Create Unverified Associated Lead (company=matched._id, isVerifiedCompany=false, no Contact created)
            end
        end
    else Unverified Enquiry (contact_submission without matching Company)
        API->>DB: Create Unverified Lead (company=null, isVerifiedCompany=false, assignedTo triage Sales Manager)
    end
    opt High-Intent Threshold Crossed or Lead Assigned
        API->>DB: Persist Notification per authorized recipient
    end
    API->>DB: Commit Transaction
    API->>IO: Emit notification:new to user:<recipientId> (POST-COMMIT ONLY)
    API-->>ERP: 201 Created (or 200 Idempotent Replay)
```

---

## 10. Buying Intent Scoring Engine (P3 — Approved)

### 10.1 Scoring Rules & Classification
| Activity (`eventType`) | Points |
|---|---:|
| `homepage_visit` | `+5` |
| `product_visit` | `+10` |
| `pricing_visit` | `+20` |
| `brochure_download` | `+15` |
| `contact_submission` | `+30` |
| `repeated_visit` | `+10` |

- **Time Window (MVP)**: **All-time activity accumulation** (a rolling 30-day time-decay window is explicitly deferred to a future enhancement).
- **Normalization**: `intentScore = Math.min(100, Math.max(0, rawScore))`.
- **Classification**: `0–39` (`low`), `40–69` (`medium`), `70–100` (`high`).

### 10.2 Repeated Visit Detection, Consistency & Reconciliation
- **Repeated Visit Detection**: Inside the ingestion transaction, if `visitorId` has at least one prior `Activity` for the same `company` with a **different `sessionId`**, and no `repeated_visit` `Activity` exists yet for `(visitorId, company, currentSessionId)`, the backend inserts a `repeated_visit` record (`+10` points, deterministic `idempotencyKey = "repeat:${visitorId}:${companyId}:${sessionId}"`) alongside the primary event.
- **Deterministic Recalculation & Recovery**: `IntentService.recalculateCompanyScore(companyId, session)` sums `pointsAwarded` across all `Activities` for `companyId`, caps at `100`, derives `intentLevel`, and updates `Company` within the same transaction. If any manual data correction or recovery is needed, `POST /api/v1/companies/:id/intent/recalculate` recomputes the exact same deterministic score from stored `Activities`.

---

## 11. Lead Pipeline & Campaign Attribution

### 11.1 Canonical Lead Statuses & Transitions
Normalized lowercase backend enum: `'new'`, `'contacted'`, `'qualified'`, `'proposal'`, `'negotiation'`, `'converted'`, `'lost'`.
- **Allowed Transitions**:
  - `new` -> `contacted`, `qualified`, `lost`
  - `contacted` -> `qualified`, `proposal`, `lost`
  - `qualified` -> `proposal`, `negotiation`, `lost`
  - `proposal` -> `negotiation`, `converted`, `lost`
  - `negotiation` -> `converted`, `lost`
  - **Terminal States**: `converted` and `lost` (cannot transition back to open stages; `convertedAt` is stamped on transition to `converted`).

### 11.2 Campaign Metrics & Attribution
- **Audience Definition**: `Campaign.audienceCriteria` (e.g., `{ industry: "Jewellery", country: "India", minIntentScore: 60, companySizes: ["medium", "large"] }`).
- **Metric Sources (Computed On-Demand, Zero Duplicate Storage)**:
  - `targetCompanies`: count of distinct `CampaignAccounts` for `campaignId` (`enrollmentStatus !== 'excluded'`).
  - `targetContacts`: count of distinct non-archived `Contacts` whose `company` is in `CampaignAccounts` for `campaignId`.
  - `enquiries`: count of distinct `Leads` with `campaign === campaignId` and `source === 'erp_enquiry'` (deduplicated at ingestion via `idempotencyKey`).
  - `generatedLeads`: count of distinct `Leads` with `campaign === campaignId` and `isArchived === false`.
  - `convertedLeads`: count of distinct `Leads` with `campaign === campaignId` and `status === 'converted'`.
  - `accountConversionRate`: `(distinct target companies with at least one converted lead / distinct target companies) * 100` (returns `0` if `targetCompanies === 0`).
  - `leadConversionRate`: `(distinct converted leads / distinct generated leads) * 100` (returns `0` if `generatedLeads === 0`).
  - `attributedPipelineValue`: sum of `Leads.estimatedValue` for `campaign === campaignId` where `status !== 'lost'` and `isArchived === false`.
- **Attribution, Multiple Leads, Unattributed Enquiries & Double-Counting Prevention**:
  - **Manual CRM Attribution (`P6 — Approved Option A`)**: New ERP enquiries are always created with `campaign: null` (`source: 'erp_enquiry'`). The ERP browser **must never** supply a trusted `campaignId` or directly determine campaign attribution, and the backend **never** guesses or arbitrarily selects among a company's active campaigns. Marketing Managers and Sales Managers manually associate eligible enquiries/leads with an attributed `Campaign` through the CRM, with all attribution changes recorded through authorized backend operations (`PATCH /api/v1/leads/:id`). *(Options B and C are not implemented.)*
  - **Multiple Leads & Double-Counting**: Each `CampaignAccounts` document enforces unique `{ campaign, company }`. A company may belong to multiple campaigns and have multiple `Leads` over time; `leadConversionRate` reflects each distinct `Lead`, while `accountConversionRate` counts each distinct `Company` at most once (via `$addToSet` on `company` or `CampaignAccounts.enrollmentStatus === 'converted'`). Enquiry retries with the same `idempotencyKey` / `enquiryIdempotencyKey` return the existing record and never create duplicate leads or double-count conversions.
- **Archival Behavior**: Archiving a `Company` excludes it from new `CampaignAccounts` enrollment, while existing `CampaignAccounts` and `Leads` preserve historical campaign metrics. Archiving a `Campaign` sets `status: 'archived'` and retains read-only historical attribution.

---

## 12. Analytics Architecture

All analytics are computed via MongoDB Aggregation Pipelines on `Companies`, `Contacts`, `Leads`, `Campaigns`, and `CampaignAccounts`.
- **Dashboard KPIs (`GET /api/v1/analytics/overview`)**: `totalCompanies`, `totalContacts`, `totalLeads`, `highIntentAccounts` (`intentScore >= 70`), `activeCampaigns`, `convertedLeads` (`status === 'converted'`), `conversionRate`, `revenuePipeline` (sum of `estimatedValue` for open + `converted` leads).
- **Charts (`GET /api/v1/analytics/charts`)**:
  1. Leads by Status (`new`..`converted`, `lost`)
  2. Companies by Industry
  3. Monthly Lead Generation
  4. Campaign Performance (Targeted vs. Enquiries vs. Converted)
  5. High-Intent Companies (Top `N` by `intentScore`)
  6. Sales Representative Performance (Assigned leads, `converted` count, pipeline value)
- **RBAC Scoping**: Sales Reps receive `$match` scoped to `owner`/`assignedTo === req.user.id`; Sales Managers, Marketing Managers, and Admins receive global aggregations.

---

## 13. Tasks, Notifications and Real-Time Architecture

### 13.1 Task Scheduling & Due-Soon Notifications (Zero-Cost Local-First)
- **In-Process Scheduler (`apps/api/src/jobs/taskDueScheduler.js`)**: Runs inside the Express process every `15` minutes (plus once `10s` after server startup to recover any checks missed while offline).
- **Query & Exclusions**: Finds `Tasks` where `status !== 'completed'` (`'pending'` or `'in_progress'`) and `dueDate` is within the next `24` hours (`now <= dueDate <= now + 24h`). **Completed tasks are strictly excluded.**
- **Overdue Detection**: Evaluated dynamically (`status !== 'completed' && dueDate < now`) in `GET /api/v1/tasks?overdue=true` and UI badges—no stale cron flag required.
- **Deterministic Deduplication**: Inserts a `Notification` with `deduplicationKey: "task_due_soon:${taskId}:${dueDateISO}"` backed by a unique sparse index on `Notifications.deduplicationKey`. Duplicate runs or restarts safely ignore duplicate-key errors (`11000`) without creating repeat alerts.
- **Single-Process Limitation & Future Scaling**: In-process scheduling assumes `1` API instance (valid for local/MVP). If horizontally scaled to multiple API instances later, move the scheduler to a single dedicated worker process or acquire a MongoDB lease lock before running.

### 13.2 Post-Commit Socket.IO Delivery & Authorization
- **Rule**: Every `Notification` is committed to MongoDB **before** `io.to('user:' + recipientId).emit('notification:new', ...)` is called. Socket.IO delivery failures are caught and logged without rolling back persisted writes.
- **Mount Path & Cookie Auth**: Socket.IO is attached to the Express HTTP server at `path: '/api/v1/socket.io'` so browsers automatically include the `HttpOnly` `mp_access_token` cookie (`Path: '/api/v1'`) on the WebSocket handshake.
- **Authentication & Room Authorization**:
  - Socket.IO `io.use(...)` parses and verifies the `mp_access_token` `HttpOnly` cookie on the WebSocket handshake, normalizes `iat` vs. `passwordChangedAt` seconds, and verifies `user.isActive === true`. Unauthenticated or inactive sockets are rejected.
  - **Strict Recipient-Only Rooms**: Authenticated sockets join **only** their personal authorized room `user:${userId}`. Sensitive company, lead, or task notifications are **never** broadcast to broad `role:*` rooms. Arbitrary client room-join events (`join`, `subscribe`, `room:join`) are rejected with `FORBIDDEN`.
- **Event Contract**:
  - `notification:new`: `{ id, type, title, message, entityType, entityId, createdAt }`
  - `notification:unread_count`: `{ count }`
- **Implemented vs. Deferred Triggers (Part 13)**:
  - Implemented: `task_due_soon` (via `taskDueScheduler.js`), `lead_assigned` (on Lead creation/reassignment to another user), and `lead_status_changed` (post-commit on Lead stage transition by another user).
  - Deferred: `high_intent_company` and `campaign_target_reached` (deferred until dedicated recipient-resolution and threshold-event boundaries are finalized).

---

## 14. Multi-Document Workflow Consistency & Local Transactions

### 14.1 Transactional Enquiry Workflow
For multi-document operations (e.g., `contact_submission` ingestion, lead `converted` transition updating `CampaignAccounts`, or user deactivation revoking `RefreshTokens`), MarketPulse wraps writes in a MongoDB transaction (`session.withTransaction(...)`):
1. Validate payload, strict schemas, and `demoCompanyId` / email domain.
2. Start Mongoose `ClientSession` transaction.
3. Resolve `Company` (validated `demoCompanyId` or exact corporate `Companies.domain` match; **never** auto-create a `Company`).
4. If `Company` is resolved: insert `Activity` (`idempotencyKey` unique index) and optional `repeated_visit` (`repeat:${visitorId}:${companyId}:${sessionId}`), recalculate `Company.intentScore` & `intentLevel` from `Activities`, and if `contact_submission`: for explicit `demoCompanyId`, upsert `Contact` and create verified `Lead` (`isVerifiedCompany: true`); for corporate email-domain matches, create `Lead` associated with `Company` with `isVerifiedCompany: false` and defer `Contact` creation until CRM verification.
5. If `contact_submission` has no resolved `Company`: create unverified `Lead` (`company: null`, `isVerifiedCompany: false`) assigned to the triage Sales Manager.
6. Persist `Notification` per authorized recipient (`lead_assigned`, and `high_intent_company` if crossed `>= 70`).
7. **Commit transaction**.
8. **Post-Commit Only**: Emit Socket.IO `notification:new` (and `company:intent_updated` when applicable) to authorized `user:<recipientId>` rooms.

### 14.2 Idempotency, Duplicate-Key Conflicts & Failure Recovery
- **Idempotency-Key Scope (Verified & Unverified)**:
  - Each ERP activity request supplies a client `idempotencyKey` (UUID for discrete actions like `brochure_download`/`contact_submission`, or deterministic `${visitorId}:${companyId}:${sessionId}:${eventType}` for page views).
  - For **verified** events, uniqueness is enforced on `Activities.idempotencyKey` (and `Leads.enquiryIdempotencyKey` on `contact_submission`).
  - For **unverified** `contact_submission` enquiries (where no `Activity` is created), uniqueness is enforced on `Leads.enquiryIdempotencyKey` (unique sparse index), guaranteeing browser retries and network timeouts never create duplicate unverified `Lead` records.
- **Repeated Request Handling & Targeted `E11000` Recovery**:
  - Before/during transaction execution, the handler checks existing records for `primaryKey` (`Activities.idempotencyKey`) and `enquiryIdempotencyKey` (`Leads.enquiryIdempotencyKey`).
  - Because an ingestion transaction may insert **two** `Activities` (the primary event `primaryKey` and a separately generated `repeated_visit` with `repeatKey = "repeat:${visitorId}:${companyId}:${sessionId}"`), the `E11000` recovery handler **inspects the conflicting key/index** rather than assuming every conflict is the primary activity:
    1. **Conflict on `Leads.enquiryIdempotencyKey`**: Return `200 OK` with `{ deduplicated: true, leadId }` for the existing `Lead`.
    2. **Conflict on `Activities.idempotencyKey` === `primaryKey`**: Primary activity was already committed; return `200 OK` with `{ deduplicated: true, activityId: existingPrimary._id, companyIntentScore }`.
    3. **Conflict on `Activities.idempotencyKey` === `repeatKey`**: A concurrent request in the same session already awarded the `repeated_visit` bonus, while the primary activity is still new. The handler retries the transaction **skipping** the `repeated_visit` insert so the primary event and its score are still persisted cleanly.
- **Transaction Retries**: `session.withTransaction()` retries only `TransientTransactionError` / `UnknownTransactionCommitResult` inside MongoDB's wired-tiger snapshot, rolling back all uncommitted writes on failure so `Company.intentScore`, `Activities`, and `Leads` never drift out of sync.
- **Local MongoDB Replica Set Requirement**: Standalone `mongod` does **not** support multi-document transactions. Developers run free local MongoDB Community Edition as a single-node replica set (`mongod --replSet rs0` + one-time `rs.initiate()`), documented in local setup.

---

## 15. AI Account Intelligence Architecture

- **Optional & Provider-Independent**: `AI_PROVIDER=none` by default (returning `503 AI_UNAVAILABLE` on `/api/v1/ai/query` while keeping the entire CRM operational). `ai/provider.adapter.js` (`generateWithTools({ systemPrompt, userPrompt, tools, messages })`) also supports `AI_PROVIDER=fallback` (deterministic local rule-based summary), `AI_PROVIDER=ollama` (local Ollama `/api/chat` at `OLLAMA_BASE_URL`, defaulting to `http://localhost:11434`), and `AI_PROVIDER=gemini` (Google Gemini REST `generateContent` with `functionDeclarations`/`functionResponse` using `GEMINI_MODEL=gemini-3.5-flash-lite` and server-side `GEMINI_API_KEY` sent exclusively via the `x-goog-api-key` header and redacted from logs). Provider outages, auth/quota errors, timeouts, or malformed responses degrade gracefully to deterministic fallback.
- **Server-Side Tools (Read-Only, RBAC-Enforced)**: `getHighIntentCompanies`, `getCompanyActivity`, `getCompanyDetails`, `getAssignedLeads`, and `getUpcomingTasks`—each validating arguments strictly and executing exclusively through the authenticated user's domain services (`req.user`), enforcing Sales Rep ownership and denying Marketing Manager access to `getUpcomingTasks` (`403`).
- **Safety & Prompt-Injection Defenses**: Input length `<= 500` chars with control-character stripping, unexpected-field rejection, per-user rate limiting (`20 req / 15m`), `15s` provider timeout (`AI_TIMEOUT_MS`), max `1` retry (`AI_MAX_RETRIES` on transient errors only), bounded tool-call loop (max `3` rounds), explicit `<untrusted_user_question>` / `<untrusted_tool_data>` isolation, HTML/script stripping on model output, no arbitrary DB queries, and plain-text React rendering (zero `dangerouslySetInnerHTML`).

---

## 16. Security, Error Handling & Observability

- **Security**: `helmet` headers, strict `CORS_ORIGINS`, `mp_access_token`/`mp_refresh_token` in `HttpOnly` cookies, Signed Double-Submit `X-CSRF-Token`, `bcrypt` (`12` rounds), strict request schemas rejecting unexpected keys/operator objects + allowlisted filter/sort fields + server-constructed Mongoose queries (preserving legitimate business text), `select: false` on `passwordHash`, and zero secrets in Git/logs.
- **Error Handling & Logging**: Centralized `errorHandler.js` mapping `AppError`, Mongoose `ValidationError`/`CastError`/`11000` to safe JSON responses with `requestId` and automatic redaction of `authorization`, `cookie`, `password`, and `refreshToken`.

---

## 17. Testing Strategy (P5 — Approved)

- **Stack**: **Vitest** across `apps/api` and `apps/web`, **Supertest** for backend HTTP integration tests, **React Testing Library** for frontend component tests.
- **Isolated Test Database Protection**: Tests connect exclusively to `MONGODB_TEST_URI` (`mongodb://localhost:27017/marketpulse_test`). Setup helpers assert `mongoose.connection.name.endsWith('_test')` before running any `deleteMany({})` cleanup—guaranteeing `marketpulse_dev` is never touched.
- **Coverage**: Unit (scoring, transitions, validators), Integration/API (happy paths, `400`/`401`/`403`/`404`/`409`/`422`, CSRF, refresh rotation & reuse detection, RBAC, transaction rollback, idempotency), and Frontend (loading/error/empty/success states, form validation, role-aware UI).

---

## 18. Local Development and Environment Architecture

| Service | Port | Purpose |
|---|---|---|
| **Main React CRM (`apps/web`)** | `localhost:5173` | Primary B2B intelligence UI |
| **ERP Demo Website (`apps/erp-demo`)** | `localhost:5174` | External visitor activity simulator |
| **Express Backend (`apps/api`)** | `localhost:5000` | REST API, Socket.IO, Swagger `/api-docs` |
| **MongoDB Community Edition (`rs0`)** | `localhost:27017` | Local replica-set database (`marketpulse_dev` & `marketpulse_test`) |
| **Optional Ollama** | `localhost:11434` | Optional local LLM inference |

---

## 19. Performance and Scalability

- Mandatory pagination (`default 20`, `max 100`), compound indexes aligned with filters/sorts, selective `.populate()` projections, `$lookup` aggregations without duplicate summary tables, debounced search, `React.lazy` route splitting, and clean future `@socket.io/redis-adapter` path if horizontal scaling is ever needed.

---

## 20. Architecture Decision Register (ADR)

### A. Established & Approved Decisions (All P1–P6 & Cross-Tab Refresh Locked)
1. **MERN Stack in JavaScript (`D:\MarketBase`)**: Monorepo + Modular Monolith + local-first + zero mandatory paid services.
2. **P1 — Auth & CSRF**: Cookie-based short-lived JWT access token (`15m`, `HttpOnly`) + rotating opaque SHA-256-hashed refresh token (`7d`, `HttpOnly`, `RefreshTokens` collection) + reuse detection (no grace period) + Signed Double-Submit `X-CSRF-Token` + strict CORS allowlist.
3. **Cross-Tab Refresh Policy (Approved)**: Browser **Web Locks API** (`navigator.locks`) is mandatory for automatic cross-tab refresh coordination alongside same-tab `refreshPromise` and non-sensitive `BroadcastChannel` timestamps (never credentials). If `navigator.locks` is unavailable, automatic refresh fails safely with an actionable user message rather than silently falling back to an in-tab-only mutex; backend atomic rotation and strict token-family reuse detection remain unchanged.
4. **P2 — User Registration**: Admin-controlled user creation (`POST /api/v1/users`) + CLI `bootstrapAdmin.js` (no public registration, no hardcoded credentials).
5. **P3 — Intent Scoring Window**: All-time activity accumulation (`+5/+10/+20/+15/+30/+10`, capped `0–100`, `0–39` Low / `40–69` Medium / `70–100` High); rolling 30-day decay deferred to future enhancement.
6. **P4 — ERP Demo Identification & Corporate Email Attribution (Approved Option B)**: Predefined `demoCompanyId` validated against `isDemoAccount: true` + normalized contact-form email-domain matching; no IP-based company guessing. Under **Option B**, a corporate email-domain match associates the `Lead` with the matching `Company` (`source: 'erp_enquiry'`, `campaign: null`), but **does not** establish email ownership or company verification (`isVerifiedCompany: false`, `Contact` creation deferred until CRM verification).
7. **P5 — Testing Stack**: **Vitest** (`apps/api` & `apps/web`) + **Supertest** + **React Testing Library** against isolated `marketpulse_test` DB.
8. **P6 — ERP Enquiry Campaign Attribution (Approved — Option A: Manual CRM Attribution)**: New ERP enquiries default to `campaign: null` (`source: 'erp_enquiry'`); the ERP browser never supplies a trusted `campaignId`. Marketing Managers and Sales Managers manually associate eligible enquiries/leads with campaigns via authorized CRM backend operations, preserving existing campaign metrics and historical attribution. *(Options B and C are rejected/not implemented.)*
9. **Canonical Lead Statuses**: `new`, `contacted`, `qualified`, `proposal`, `negotiation`, `converted`, `lost`.
10. **Sales Manager Scope (MVP)**: Platform-wide sales visibility; Sales Rep strictly `owner`/`assignedTo`-scoped.
11. **Local Transactions**: Local MongoDB Community Edition configured as single-node replica set `rs0`.

### B. Pending Project-Owner Decisions

None — all Part 02 architecture decisions (**P1–P6** and the cross-tab refresh policy) are formally approved.

---

## 21. Implementation Roadmap and Dependencies

1. **Task 03 — Project Foundation**: `.gitignore`, root workspace `package.json`, `.env.example` templates, folder scaffolding.
2. **Task 04 — Backend & Database Foundation**: Express app, env validation, MongoDB `rs0` connection, `AppError`, logger, `/health`, Swagger.
3. **Task 05 — Frontend & ERP Demo Foundation**: Vite + React + Tailwind + `Inter` font + design tokens + `apiClient` (cookies + CSRF).
4. **Task 06 — Auth, `RefreshTokens` & RBAC**: Login, refresh rotation/reuse detection, logout, CSRF, `bootstrapAdmin.js`, Admin user CRUD.
5. **Task 07 — Companies & Contacts**: Full Company schema (`status`, `location`, `employeeCount`, `owner`), Contacts CRUD, archival.
6. **Task 08 — Leads Pipeline**: Canonical 7-stage Lead workflow, transition validation, pipeline UI.
7. **Task 09 — ERP Demo & Activity Ingestion**: 6 pages, Demo Company Switcher, strict metadata validation, transactional enquiry-to-lead.
8. **Task 10 — Intent Scoring Engine**: `IntentService` all-time accumulation, repeated-visit detection, recalculation, tests.
9. **Task 11 — Campaigns & `CampaignAccounts`**: Audience builder, enrollment, attribution metrics (`converted`).
10. **Task 12 — Analytics Dashboard**: MongoDB aggregations, KPIs, 6 Recharts visualizations.
11. **Task 13 — Tasks, Scheduler & Socket.IO Notifications**: In-process due-soon scheduler (`deduplicationKey`), post-commit Socket.IO.
12. **Task 14 — Optional AI Account Intelligence**: Provider adapter, 5 RBAC-scoped tools, AI drawer/view.
13. **Task 15 — Security Hardening, Full Test Suite & Final Docs**: CORS & Socket.IO origin isolation (`authAllowedOrigins` with `credentials: true` for CRM/Socket.IO; `corsOrigins` with `credentials: false` for `/api/v1/activities/*`), security & E2E lifecycle tests (`securityHardening.test.js`, `e2eWorkflows.test.js`), Mongoose `returnDocument: 'after'` cleanup, and `README.md`/`ARCHITECTURE.md` finalization.
14. **Task 17B1 — Backend User Management & Password Settings**: `GET/POST /api/v1/users`, `PATCH /api/v1/users/:id` (with `USERS_LIST_SALES_REPS` minimal projection, transactional concurrent last-active-Admin protection, and session revocation on deactivation), and `PATCH /api/v1/auth/password` (CSRF/Origin/rate-limit, reuse rejection, full refresh revocation, and safe post-change login Unix-second alignment).
15. **Task 17B2 — Frontend Admin User Management & Settings**: `AdminUsersPage` (`/admin/users`, `Admin` only) and `SettingsPage` (`/settings`, all 4 authenticated roles), wired to `/api/v1/users` and `PATCH /api/v1/auth/password` with role-guarded routing and RTL tests. *(Note: `high_intent_company` and `campaign_target_reached` notification triggers remain deferred beyond Part 17B2.)*

### 21.1 Analytics Metric Definitions & Date Semantics (Part 12)

All Analytics endpoints (`GET /api/v1/analytics/{overview,leads,intent,campaigns,activities}`) enforce UTC date boundaries (`7d`, `30d`, `90d`, `this_year`, `custom` capped at `366` days), exclude archived `Company` and `Lead` records (`isArchived: false`), and apply `buildCompanyScopeFilter` / `buildLeadScopeFilter` server-side:
- **Admin & Sales Manager**: Global non-archived Companies, Leads, Activities, and Campaigns.
- **Sales Representative**: Companies where `Company.owner === user.id`, Leads where `Lead.assignedTo === user.id`, Activities & CampaignAccount enrollments belonging to owned Companies, and Campaign-attributed Leads assigned to self.
- **Marketing Manager**: All non-archived Companies and Activities, Campaigns, and **only campaign-attributed Leads** (`Lead.campaign !== null`). Unattributed sales Leads (`campaign: null`) are excluded by `buildLeadScopeFilter`.

| Metric / Chart | Data Source | Calculation Formula | Date Field | Archived Included | RBAC Scope | Known Limitations |
|---|---|---|---|---|---|---|
| **Total Leads** (KPI) | `Leads` | Count of `Lead` docs | None (snapshot) | No | `buildLeadScopeFilter` | Snapshot count; Marketing Mgr sees attributed leads only |
| **New Leads** (KPI) | `Leads` | Count of `Lead` docs in `[startDate, endDate]`; delta omitted if `previous === 0` or `this_year` | `Lead.createdAt` (UTC) | No | `buildLeadScopeFilter` | Delta omitted for `this_year` (YTD) or zero baseline |
| **Total Companies** (KPI) | `Companies` | Count of `Company` docs | None (snapshot) | No | `buildCompanyScopeFilter` | Snapshot count |
| **High-Intent Companies** (KPI) | `Companies` | Count where `intentLevel === 'high'` (`intentScore >= 70`) | None (snapshot) | No | `buildCompanyScopeFilter` | Uses all-time stored `Company.intentLevel` |
| **Active Campaigns** (KPI) | `Campaigns` | Count where `status === 'active'` | None (snapshot) | No (`status !== 'archived'`) | Global (`campaigns:read`) | Platform-wide active campaign count |
| **Converted Leads** (KPI) | `Leads` | Count where `status === 'converted'` in `[startDate, endDate]` | `Lead.convertedAt` (UTC) | No | `buildLeadScopeFilter` | Delta omitted for `this_year` or zero baseline |
| **Lead Pipeline by Status** | `Leads` | Group by `status` across 7 canonical stages | None (snapshot) | No | `buildLeadScopeFilter` | Current stage distribution |
| **Lead Distribution by Source** | `Leads` | Group by `source` (`erp_enquiry`, `campaign`, `manual`, `outbound`) | `Lead.createdAt` (UTC) | No | `buildLeadScopeFilter` | Preserves Option B (`source` unchanged on attribution) |
| **Lead Creation Trend** | `Leads` | Bucket by UTC day (`<=60d`) or month (`>60d`); `totalCreated` vs `convertedCount` | `Lead.createdAt` (UTC) | No | `buildLeadScopeFilter` | Cohort conversion within created bucket |
| **Cohort Conversion Rate** | `Leads` | `(Converted Leads created in range / All Leads created in range) * 100` (`null` if 0) | `Lead.createdAt` (UTC) | No | `buildLeadScopeFilter` | Numerator is strict subset of denominator |
| **Intent Tier & Score Distribution** | `Companies` | Group by `intentLevel` (`low`/`medium`/`high`) & 20-pt `intentScore` buckets; `avg(intentScore)` | None (snapshot) | No | `buildCompanyScopeFilter` | Uses stored `IntentService` scores (no duplicate formula) |
| **Top High-Intent Companies** | `Companies` | Top 10 sorted by `intentScore DESC, lastActivityAt DESC` | None (snapshot) | No | `buildCompanyScopeFilter` | Limited to top 10 |
| **Activity Intent Contribution** | `Activities` + `Companies` | Group by `eventType` (`count`, `sum(pointsAwarded)`) | `Activity.occurredAt` (UTC) | No (via `Company`) | `buildCompanyScopeFilter` | Excludes activities for archived companies |
| **Campaign Funnel Comparison** | `Campaigns`, `CampaignAccounts`, `Leads` | Per-campaign `targetedCompanies` (`enrollmentStatus !== 'excluded'`, snapshot), `attributedLeads` (`createdAt` in range), `convertedAttributedLeads` (`createdAt` in range) | `Lead.createdAt` (UTC); `CampaignAccounts` is snapshot | No (`Campaign.status !== 'archived'`, `Company.isArchived: false`) | `buildCompanyScopeFilter` + `buildLeadScopeFilter` | No ROI/revenue/spend metrics; campaign-level `Activity` attribution omitted (no `Activity.campaign` FK per P6) |
| **Recent Prospect Activity** | `Activities` + `Companies` | Paginated list sorted by `occurredAt DESC, _id DESC` | `Activity.occurredAt` (UTC) | No (via `Company`) | `buildCompanyScopeFilter` | Max `limit=50` per page |

---

## 22. Design System Specification

> **Design Baseline**: MarketPulse uses the **Warm Slate & Deep Signal Teal** design system established in Part 02. All tokens, typography, spacing, and component behaviors below preserve those baseline decisions. Any minor additions (e.g., explicit focus-ring, disabled, and chart palette tokens) extend rather than replace the baseline.

### 22.1 Brand Personality & Anti-Patterns
MarketPulse is a **calm, high-signal, analytical B2B revenue workspace** built for daily operational speed.
- **Communicates**: Account intelligence, deterministic buying intent, sales prioritization, lead/contact lifecycle clarity, campaign attribution, and actionable analytics.
- **Strictly Prohibited**: Purple-blue neon gradients, glassmorphism, repeated identical KPI card rows, decorative charts without analytical purpose, overly rounded floating cards (`16px+`), gratuitous animations, cluttered multi-widget walls, and fake metrics or fabricated customer data presented as real.

### 22.2 Definitive Typography System
- **Definitive Font Family**: **`Inter`** (`'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif`) — no alternative font families in `apps/web`.
- **Type Scale & Hierarchy**:

| Role | Size | Weight | Line Height | Tracking | Usage |
|---|---:|---:|---:|---:|---|
| **Page Title** | `20px` (`1.25rem`) | `600` | `28px` | `-0.015em` | Top-level view header (`<h1>`) |
| **KPI Value** | `24px` (`1.5rem`) | `600` | `32px` | `-0.02em` | Primary dashboard/campaign summary figures (`tabular-nums`) |
| **Section Heading** | `15px` (`0.9375rem`) | `600` | `22px` | `-0.01em` | Card/panel titles (`<h2>`, `<h3>`) |
| **Body / Table Cell** | `14px` (`0.875rem`) | `400` | `20px` | `0` | Primary prose, form labels, table rows |
| **Compact Body / Control** | `13px` (`0.8125rem`) | `500` | `18px` | `0` | Buttons, filter chips, sidebar nav items |
| **Table Header / Meta Label** | `12px` (`0.75rem`) | `500` | `16px` | `0.04em` | Uppercase table column headers, field hints |
| **Micro / Timestamp** | `11.5px` (`0.71875rem`) | `400` | `16px` | `0.01em` | Relative timestamps, badge counts, secondary metadata |

- **Numeric Typography**: `font-variant-numeric: tabular-nums` is **mandatory** on all intent scores (`78/100`), pipeline currency values, percentages, pagination counts, KPI figures, and table date columns.

### 22.3 Exact Color Tokens & Semantic Usage
- **Canvas & Surfaces**:
  - `--bg-canvas`: `#F6F7F9` (Warm Slate app background)
  - `--bg-surface`: `#FFFFFF` (cards, tables, drawers, modals, sidebar)
  - `--bg-subtle`: `#F1F4F7` (table headers, row hover, secondary/read-only panels)
  - `--border-hairline`: `#E2E8F0` (`1px` structural borders & dividers)
  - `--border-strong`: `#CBD5E1` (input borders, active dividers)
- **Ink**:
  - `--text-primary`: `#0F172A` (headings, primary cell values, active labels)
  - `--text-secondary`: `#475569` (body copy, table subtext, inactive nav items)
  - `--text-muted`: `#64748B` (timestamps, placeholders, helper captions)
- **Brand Accent (Deep Signal Teal)**:
  - `--brand-primary`: `#0F766E` (primary CTAs, active nav indicator, focus rings)
  - `--brand-hover`: `#115E59` (primary button hover)
  - `--brand-tint`: `#F0FDFA` (active nav item background, selected row tint)
- **Semantic Intent, Pipeline & Feedback Tokens**:
  - **High Intent (`70–100`) / Converted / Success**: Text `#065F46`, Bg `#ECFDF5`, Border `#A7F3D0`, Bar `#0F766E`
  - **Medium Intent (`40–69`) / Due Soon / Warning**: Text `#92400E`, Bg `#FFFBEB`, Border `#FDE68A`, Bar `#D97706`
  - **Low Intent (`0–39`) / Neutral / Draft**: Text `#475569`, Bg `#F1F5F9`, Border `#CBD5E1`, Bar `#94A3B8`
  - **Overdue / Lost / Error / Destructive**: Text `#991B1B`, Bg `#FEF2F2`, Border `#FECACA`
  - **Info / Active Campaign / In Progress**: Text `#1E40AF`, Bg `#EFF6FF`, Border `#BFDBFE`
- **Chart Categorical Palette** (ordered for colorblind-safe contrast): `#0F766E` (Teal), `#334155` (Slate 700), `#D97706` (Amber), `#2563EB` (Blue), `#059669` (Emerald), `#64748B` (Slate 500), `#DC2626` (Red — reserved for `lost`/overdue).

### 22.4 Spacing, Layout Grid, Borders & Elevation
- **Spacing Scale**: Strict `4px` base grid (`4`, `8`, `12`, `16`, `20`, `24`, `32`).
- **Layout Grid**:
  - Desktop (`>= 1280px`): `232px` fixed left sidebar + fluid main workspace (`max-width: 1440px`, `24px` padding, `12`-column CSS grid with `16px` or `20px` gutters).
  - Compact Desktop / Tablet (`1024px–1279px`): `232px` sidebar (or collapsible) + `20px` workspace padding, `12`-column grid collapsing `3`-column sections to `2`-column.
  - Mobile / Small Tablet (`< 1024px`): Sidebar collapses into a slide-over drawer triggered by top-left menu button; `16px` workspace padding; single-column stacked layout.
- **Border Radius**: Crisp enterprise geometry (`4px` inputs/badges/progress bars, `6px` buttons/cards/panels, `8px` modals/drawers). Never `16px+` pill-card bloat.
- **Elevation**: Border-first (`1px solid #E2E8F0`) with zero shadows on standard cards and tables. `0 4px 16px rgba(15, 23, 42, 0.08)` is reserved exclusively for dropdown popovers, centered modals, toasts, and slide-over drawers.

### 22.5 Core Component Specifications

#### Sidebar & Top Header
- **Left Sidebar (`232px`, `#FFFFFF`, `1px` right border)**:
  - Top: MarketPulse wordmark + subtle role badge (`Admin`, `Sales Mgr`, `Sales Rep`, `Marketing`).
  - Primary nav groups separated by `1px` hairline: *Workspace* (`Dashboard`, `Companies`, `Contacts`, `Leads`, `Campaigns`, `Analytics`, `Tasks`) and *System* (`Notifications`, `Settings`, `User Management` [Admin only]).
  - Active item: `--brand-tint` (`#F0FDFA`) background, `3px` left `--brand-primary` bar, `#0F766E` `font-weight: 600`.
  - Bottom: Optional `AI Assistant` drawer trigger + signed-in user summary + `Logout` action.
- **Top Header (`52px` height, `#FFFFFF`, `1px` bottom border)**:
  - Left: Mobile sidebar toggle (`< 1024px`) + breadcrumb or current page title.
  - Center/Right: Global quick search (`/` shortcut, searches visible Companies/Contacts/Leads), Notification Bell with unread count badge (`tabular-nums`), and User Role Chip + Profile/Settings menu.

#### Tables
- Sticky `40px` header row (`--bg-subtle` `#F1F4F7`, `12px` uppercase `#475569` labels).
- `44px` compact data rows (`#FFFFFF`, `1px` bottom `--border-hairline`, hover `--bg-subtle`).
- Alignment: Text left-aligned; numeric counts, scores, currency, and dates right-aligned with `tabular-nums`.
- Controls: Inline filter bar above table (`350ms` debounced search + enum dropdowns + `Clear filters`), clickable sortable column headers with direction chevron, and server-driven pagination footer (`Showing X–Y of Z`, `Rows: 20/50/100`, `Prev`/`Next`).

#### Buttons
- **Primary**: `#0F766E` fill, `#FFFFFF` text, `36px` height (`13px` `500`), hover `#115E59`. Used for one primary CTA per view (e.g., `+ New Company`, `Create Campaign`).
- **Secondary**: `#FFFFFF` fill, `1px solid #CBD5E1`, `#0F172A` text, hover `#F1F4F7`.
- **Ghost / Icon**: Transparent fill, `#475569` text, hover `#F1F4F7` (table row actions, drawer close).
- **Danger**: `#DC2626` fill (or `#FEF2F2` / `#991B1B` outline for secondary archive), used exclusively in confirmation modals.
- **Disabled / Loading**: `opacity: 0.5`, `cursor: not-allowed`; async submit buttons show inline spinner and preserve label width to prevent layout shift.

#### Inputs, Forms & Dropdowns
- **Inputs**: `36px` height (`textareas` min `84px`), `#FFFFFF` fill, `1px solid #CBD5E1`, `4px` radius, `14px` text. Focus state: `2px` `#0F766E` ring. Error state: `#DC2626` border + `12px` `#991B1B` message directly below field.
- **Form Layout**: Single-column inside drawers (`max-width: 480px`) or two-column max on full-page settings; required fields marked clearly; server `400`/`422` validation errors map directly to matching field names.
- **Dropdowns / Selects**: Native/accessible custom listbox with keyboard navigation (`ArrowUp`/`ArrowDown`, `Enter`, `Escape`), search-filterable for entity pickers (`Company`, `Contact`, `Sales Rep`).

#### Dialogs & Slide-Over Drawers
- **Slide-Over Drawers (`440px`–`560px` width)**: Used for quick create/edit forms (`New Company`, `New Lead`, `New Task`), `Lead Detail` quick preview, and the optional `AI Assistant` panel—keeping list context visible underneath.
- **Centered Confirmation Modals (`420px` max-width)**: Reserved strictly for destructive or irreversible actions (`Archive Company`, `Archive Lead`, `Deactivate User`, `Mark Lead Lost` with required `lostReason`). Trap focus and close on `Escape`.

#### Badges & Status Indicators
- `4px` border radius, `2px 8px` padding, `12px` `font-weight: 500`, `1px` semantic border.
- **Lead Stages**: `new` (Slate), `contacted` (Blue), `qualified` (Teal tint), `proposal` (Amber), `negotiation` (Indigo/Blue), `converted` (Emerald), `lost` (Red).
- **Company Status**: `prospect` (Blue), `customer` (Emerald), `inactive` (Slate).
- **Unverified Enquiry Pill**: `Unverified Company` (Amber `#92400E` / `#FFFBEB`) displayed on leads where `isVerifiedCompany === false`.

#### Intent Score Visualization
- **Inline Table / Card Component**: Compact numeric badge (`78/100`, `tabular-nums`) paired with a `4px`-tall horizontal progress track (`#E2E8F0` background, `#0F766E` High / `#D97706` Medium / `#94A3B8` Low fill) and tier label (`High`, `Medium`, `Low`).
- **Company Detail Breakdown**: Shows current score (`0–100`), tier badge, deterministic point legend (`+5` Home, `+10` Product, `+20` Pricing, `+15` Brochure, `+30` Contact, `+10` Repeat), and total event count.

#### Charts (Recharts)
- Clean `1px` `--border-hairline` container, `#FFFFFF` background, subtle horizontal gridlines (`#E2E8F0`, dashed), no 3D effects or gratuitous animations.
- Every chart includes a plain-English business question subtitle, accessible `aria-label`, interactive tooltip with `tabular-nums`, and explicit Empty/Error fallback.

#### Timeline Components
- Vertical chronological rail (`2px` `#E2E8F0` connector line) on `Company Detail` and `Lead Detail`.
- Each entry displays: event icon, human-readable event label (e.g., `Visited Pricing Page`), `+points` pill (`+20 pts`), validated metadata summary (e.g., `Brochure: NexusERP_2026_Overview.pdf`), and relative + exact hover timestamp.

#### Toasts & Notifications
- **Toasts**: Non-blocking bottom-right stack (max `3` visible, `4s` auto-dismiss for success/info, manual dismiss for errors). Used for immediate action feedback (`Company archived`, `Lead status updated`).
- **Persistent Notifications**: Bell icon popover (latest `10` unread/recent items + `Mark all read`) and full `/notifications` page, updated live via post-commit Socket.IO `notification:new` events.

#### Empty, Loading, Error & Success States
- **Loading**: Structural skeleton placeholders matching exact table row (`44px`) or card dimensions—never generic full-page spinners after initial shell boot.
- **Empty**: Centered calm message explaining why no rows match (first-time empty vs. active-filter empty) + single contextual CTA (`+ Create Company` or `Reset filters`).
- **Error**: Inline alert banner (`#FEF2F2` / `#FECACA`) with safe error message (`requestId` reference if available) and explicit `Retry` button.
- **Success**: Updated data rendered immediately + confirmation toast or inline badge update.

#### Responsive & Accessibility Requirements
- **Responsive**: Sidebar drawer `< 1024px`, horizontal scroll wrapper (`overflow-x-auto`) with sticky first column on wide tables, stacked detail columns `< 768px`.
- **Accessibility (WCAG 2.1 AA)**: Minimum `4.5:1` text contrast, `3:1` UI component contrast, visible `2px` `#0F766E` `focus-visible` outlines, semantic landmarks (`<nav>`, `<main>`, `<header>`), `<th scope="col">` table headers, `aria-live="polite"` for toasts and Socket.IO notification updates, and full keyboard operability (no mouse-only actions).

---

## 23. Information Architecture & 14-Page Specifications

### 23.1 Navigation Hierarchy & Route Map

| # | Route | Nav Section | Primary Purpose |
|---|---|---|---|
| 1 | `/login` | Public | Cookie-based authentication entry |
| 2 | `/dashboard` | Workspace | Role-scoped operational command center |
| 3 | `/companies` | Workspace | Target account discovery & intent prioritization |
| 4 | `/companies/:id` | Workspace (Child) | Account intelligence, intent breakdown & timeline |
| 5 | `/contacts` | Workspace | Account-linked stakeholder directory |
| 6 | `/leads` | Workspace | 7-stage sales pipeline & enquiry triage |
| 7 | `/leads/:id` | Workspace (Child) | Lead detail, stage transitions & follow-up tasks |
| 8 | `/campaigns` | Workspace | ABM campaign lifecycle & audience management |
| 9 | `/campaigns/:id` | Workspace (Child) | Campaign target accounts & conversion attribution |
| 10 | `/analytics` | Workspace | Cross-funnel MongoDB aggregation charts |
| 11 | `/tasks` | Workspace | Follow-up work queue (Overdue / Due Soon / Upcoming) |
| 12 | `/notifications` | System | Persistent notification history & deep links |
| 13 | `/settings` | System | Current user profile & password management |
| 14 | `/admin/users` | System (Admin) | User provisioning, role & activation management |

> **Note on Optional AI Assistant & Lead Detail API**: The optional `AI Assistant` (Section 15) opens as a global slide-over drawer (or `/ai-assistant` route) without adding a separate product module. For `/leads/:id` deep links, if a dedicated `GET /api/v1/leads/:id` endpoint is not yet exposed in Part 04–08, the frontend opens the Lead Detail drawer/view from `GET /api/v1/leads` or requests `GET /api/v1/leads/:id` once confirmed in backend implementation.

### 23.2 Page-by-Page Specifications (All 14 Pages)

#### 1. Authentication (`/login`)
- **Purpose**: Authenticate provisioned users via `HttpOnly` cookies + CSRF token (no public `/register`).
- **Primary User**: All unauthenticated users.
- **Main Info**: MarketPulse brand mark, email/password form, local-demo notice (`Contact your Admin for account provisioning`).
- **Primary / Secondary Actions**: Primary: `Sign in`; Secondary: `Show/Hide password` toggle.
- **Filters / Search**: None.
- **States**: Loading (`Signing in...` button spinner); Empty (blank form); Error (inline `Invalid email or password` or `429 Too many attempts` countdown); Success (redirect to `/dashboard` or intended deep link).
- **Permissions**: Public route; authenticated users visiting `/login` redirect to `/dashboard`.

#### 2. Main Dashboard (`/dashboard`)
- **Purpose**: Provide immediate daily prioritization—high-intent accounts, due tasks, pipeline health, and recent signals.
- **Primary User**: All authenticated roles (content scoped per role; see Section 24).
- **Main Info**: 5 KPI summary strip (using existing backend-computed KPIs: *High-Intent Accounts*, *Active Leads*, *Converted Leads*, *Active Campaigns*, and *Urgent Tasks* for Sales/Admin or *Tracked Companies* for Marketing Manager; *Revenue Pipeline* `estimatedValue` sum is not yet exposed by `/api/v1/analytics/overview`), *High-Intent Accounts to Contact*, *Overdue & Due-Soon Tasks* (or *Active ABM Campaigns* for Marketing Manager), *Pipeline Stage Snapshot*, *Recent Activity Feed*.
- **Primary / Secondary Actions**: Primary: Role-contextual navigation CTA (`Open Leads Pipeline` / `Manage Campaigns`); Secondary: Click account/company/campaign row to deep-link, quick-complete task (`PATCH /api/v1/tasks/:id/complete`).
- **Filters / Search**: `Timeframe` selector (`7d` / `30d` / `90d`) on overview, pipeline, and recent-signal widgets *(global header search not yet implemented in `AppLayout`)*.
- **States**: Loading (5 KPI skeletons + list skeletons); Empty (`No high-intent accounts yet` with link to `/companies` or ERP demo); Error (per-widget retry banner); Success (live data + Socket.IO refresh).
- **Permissions**: Backend-scoped KPIs and lists (Sales Rep sees owned/assigned only; Sales Mgr/Admin see global; Marketing Mgr sees campaign/account overview).

#### 3. Companies / Account Intelligence (`/companies`)
- **Purpose**: Discover, filter, and prioritize target B2B accounts by buying intent, industry, country, and status.
- **Primary User**: Sales Manager, Sales Rep, Marketing Manager, Admin.
- **Main Info**: Paginated table of accounts with `Intent Score`, `Status`, `Industry`, `Country`, `Size`, `Owner`, `Last Activity`.
- **Primary / Secondary Actions**: Primary: `+ New Company` (Admin, Sales Mgr, Sales Rep); Secondary: `View Detail`, `Edit`, `Archive` (Admin/Sales Mgr), `Reset Filters`.
- **Filters / Search**: Debounced search (`name`, `domain`), `Industry`, `Country`, `Status` (`prospect`/`customer`/`inactive`), `Company Size`, `Min Intent` (`>= 40`, `>= 70`), sort by `intentScore`, `lastActivityAt`, `name`.
- **States**: Loading (8-row table skeleton); Empty (`No companies match your filters` + `Clear filters` or `+ New Company`); Error (inline banner + `Retry`); Success (paginated table).
- **Permissions**: Sales Rep sees owned companies only and cannot reassign `owner` or archive; Marketing Mgr has read-only access.

#### 4. Company Detail & Activity Timeline (`/companies/:id`)
- **Purpose**: Deliver a 360-degree account view combining firmographics, deterministic intent breakdown, ERP activity timeline, contacts, leads, tasks, and enrolled campaigns.
- **Primary User**: Sales Rep (owner), Sales Manager, Marketing Manager (read-only), Admin.
- **Main Info**: Account header (`name`, `domain`, `status`, `owner`), `Intent Score (0–100)` + point breakdown, chronological `Activity Timeline`, tabbed/stacked `Contacts`, `Leads`, `Tasks`, and `Campaigns`.
- **Primary / Secondary Actions**: Primary: `+ Add Lead` / `+ Add Contact`; Secondary: `Edit Company`, `Reassign Owner` (Admin/Sales Mgr), `Recalculate Intent` (Admin/Sales Mgr), `+ Add Task`, `Archive Company` (Admin/Sales Mgr).
- **Filters / Search**: Activity timeline filter by `eventType` (`pricing_visit`, `contact_submission`, etc.).
- **States**: Loading (header + 2-column skeleton); Empty (`No ERP activity recorded yet` inside timeline); Error (`404 Company not found` or `403 Access denied` with back link to `/companies`); Success (full account workspace).
- **Permissions**: Sales Rep restricted to `Company.owner === user.id`; Marketing Mgr read-only on company/contacts.

#### 5. Contacts (`/contacts`)
- **Purpose**: Manage individual B2B stakeholders linked to target companies.
- **Primary User**: Sales Rep, Sales Manager, Marketing Manager (read-only), Admin.
- **Main Info**: Table with `Name`, `Job Title`, `Department`, `Email`, `Phone`, `Company`, `Primary` badge, `Owner`.
- **Primary / Secondary Actions**: Primary: `+ New Contact` (Admin, Sales Mgr, Sales Rep on owned company); Secondary: `Edit`, `Set as Primary`, `Archive` (Admin, Sales Mgr, Owner).
- **Filters / Search**: Debounced search (`name`, `email`, `jobTitle`), `Company` filter, pagination.
- **States**: Loading (table skeleton); Empty (`No contacts found` + `+ New Contact`); Error (retry banner); Success (paginated list).
- **Permissions**: Sales Rep scoped to contacts of owned companies; Marketing Mgr read-only.

#### 6. Leads (`/leads`)
- **Purpose**: Track, qualify, and advance B2B opportunities across the 7 canonical pipeline stages and triage unverified ERP enquiries.
- **Primary User**: Sales Rep, Sales Manager, Marketing Manager (campaign-attributed), Admin.
- **Main Info**: Pipeline stage summary bar + table (or toggleable stage board) showing `Title`, `Company` (or `Unverified Enquiry` badge + `enquiryCompanyName`), `Stage`, `Estimated Value`, `Source`, `Campaign`, `Assigned To`, `Updated`.
- **Primary / Secondary Actions**: Primary: `+ New Lead`; Secondary: `Advance Stage`, `Link/Verify Company` (for unverified enquiries), `Reassign` (Admin/Sales Mgr), `Archive` (Admin/Sales Mgr).
- **Filters / Search**: Debounced search (`title`, `enquiryCompanyName`), `Status` (`new`..`converted`, `lost`), `Assigned To` (Admin/Sales Mgr), `Company`, `Campaign`, `Source`, `Unverified Only` toggle.
- **States**: Loading (stage strip + table skeleton); Empty (`No leads in this stage` + `Reset filters`); Error (retry banner); Success (pipeline view).
- **Permissions**: Sales Rep sees `assignedTo === user.id` only; Marketing Mgr sees campaign-attributed leads and can create campaign leads but cannot mutate pipeline stages.

#### 7. Lead Detail & Follow-ups (`/leads/:id`)
- **Purpose**: Inspect a single opportunity, execute valid stage transitions, record `lostReason`, and manage linked follow-up tasks.
- **Primary User**: Assigned Sales Rep, Sales Manager, Admin.
- **Main Info**: Lead header (`title`, `status` badge, `estimatedValue`), linked `Company` (or unverified enquiry details), `Contact`, `Source` & `Campaign` attribution, `Notes`, and `Linked Tasks`.
- **Primary / Secondary Actions**: Primary: `Update Stage` (dropdown showing only valid next transitions per Section 11.1); Secondary: `Edit Details`, `+ Add Follow-up Task`, `Reassign` (Admin/Sales Mgr), `Archive` (Admin/Sales Mgr).
- **Filters / Search**: None (single-record view).
- **States**: Loading (detail skeleton); Empty (`No follow-up tasks linked` with `+ Add Task`); Error (`404`/`403` state or `422 Invalid stage transition` inline alert); Success (complete lead workspace).
- **Permissions**: Only Admin, Sales Mgr, or assigned Sales Rep (`assignedTo`) may update lead fields or status.

#### 8. Campaigns (`/campaigns`)
- **Purpose**: Plan, launch, and monitor ABM marketing campaigns targeting segmented account cohorts.
- **Primary User**: Marketing Manager, Admin, Sales Manager (read-only), Sales Rep (read-only).
- **Main Info**: Table/list of campaigns with `Name`, `Channel` (`email`, `linkedin`, `webinar`, `outbound`, `multi_channel`), `Status` (`draft`, `active`, `paused`, `completed`, `archived`), `Target Companies`, `Generated Leads`, `Converted`, `Dates`.
- **Primary / Secondary Actions**: Primary: `+ New Campaign` (Marketing Mgr, Admin); Secondary: `View Performance`, `Change Status` (`Activate`/`Pause`/`Complete`), `Archive`.
- **Filters / Search**: `Status`, `Channel`, pagination.
- **States**: Loading (table skeleton); Empty (`No campaigns created yet` + `+ New Campaign` for Marketing Mgr); Error (retry banner); Success (campaign list).
- **Permissions**: Only Marketing Mgr and Admin can create, edit, or enroll accounts; Sales roles are strictly read-only.

#### 9. Campaign Detail & Performance (`/campaigns/:id`)
- **Purpose**: Define/preview `audienceCriteria`, enroll target accounts into `CampaignAccounts`, and inspect real-time attribution metrics.
- **Primary User**: Marketing Manager, Admin, Sales Manager (read-only), Sales Rep (read-only).
- **Main Info**: Campaign metadata, `Audience Criteria` summary (`industry`, `country`, `minIntentScore`, `companySizes`), 6 computed KPIs (`Target Companies`, `Target Contacts`, `Enquiries`, `Generated Leads`, `Account Conversion %`, `Lead Conversion %`, `Attributed Pipeline Value`), and `Enrolled Accounts` table.
- **Primary / Secondary Actions**: Primary: `Enroll Matching Accounts` (`applyCriteria: true` or manual selection — Marketing Mgr/Admin); Secondary: `Edit Campaign`, `Create Campaign Lead`, `Exclude Account`.
- **Filters / Search**: Filter enrolled accounts by `enrollmentStatus` (`targeted`, `engaged`, `converted`, `excluded`).
- **States**: Loading (KPI + table skeleton); Empty (`No accounts enrolled yet` + `Apply Audience Criteria`); Error (`404 Campaign not found`); Success (metrics + enrolled accounts).
- **Permissions**: Enrollment and editing restricted to Marketing Mgr and Admin.

#### 10. Analytics (`/analytics`)
- **Purpose**: Answer strategic revenue, intent, pipeline, and team performance questions using on-demand MongoDB aggregations.
- **Primary User**: Sales Manager, Marketing Manager, Admin, Sales Rep (personal scope).
- **Main Info**: Global/scoped KPI bar + 6 distinct Recharts visualizations (see Section 25.F).
- **Primary / Secondary Actions**: Primary: `Date Range` selector (`30d`, `90d`, `6m`, `All`); Secondary: Click chart segments/bars to drill down to filtered `/leads`, `/companies`, or `/campaigns`.
- **Filters / Search**: `Range` query param (`GET /api/v1/analytics/charts?range=...`).
- **States**: Loading (6 chart card skeletons); Empty (`Not enough data for selected range` inside individual chart); Error (per-chart or page-level retry); Success (interactive charts).
- **Permissions**: Backend scopes aggregations automatically (Sales Rep sees personal metrics only; Sales Rep Performance chart hidden/self-only for Sales Rep).

#### 11. Tasks (`/tasks`)
- **Purpose**: Manage time-sensitive sales and marketing follow-ups grouped by urgency.
- **Primary User**: All active roles.
- **Main Info**: Tasks grouped or filterable by `Overdue`, `Due Soon (24h)`, and `Upcoming`, displaying `Title`, `Priority`, `Due Date`, `Status`, `Linked Company/Lead`, `Assigned To`.
- **Primary / Secondary Actions**: Primary: `+ New Task`; Secondary: One-click `Mark Complete`, `Edit`, `Delete` (Admin/Sales Mgr/Creator).
- **Filters / Search**: `Status` (`pending`, `in_progress`, `completed`), `Overdue Only` toggle, `Assigned To` (Admin/Sales Mgr).
- **States**: Loading (grouped list skeletons); Empty (`You're caught up — no pending tasks` + `+ New Task`); Error (retry banner); Success (task list).
- **Permissions**: Sales Rep & Marketing Mgr see own assigned/created tasks; Sales Mgr & Admin see all tasks.

#### 12. Notifications (`/notifications` + Bell Popover)
- **Purpose**: Surface persistent system alerts (`high_intent_company`, `lead_assigned`, `task_due_soon`, `lead_status_changed`, `campaign_target_reached`) with entity deep links.
- **Primary User**: All active roles (strictly `recipient === req.user.id`).
- **Main Info**: Chronological list with unread indicator dot, alert title, message, timestamp, and entity link (`View Company`, `View Lead`, `View Task`).
- **Primary / Secondary Actions**: Primary: Click notification (marks read + navigates to entity); Secondary: `Mark Read`, `Mark All as Read`.
- **Filters / Search**: `All` vs `Unread Only` toggle, pagination.
- **States**: Loading (list skeleton); Empty (`No notifications yet`); Error (retry banner); Success (live list synced with Socket.IO `notification:new`).
- **Permissions**: Strictly scoped to current user's own notifications.

#### 13. User Profile & Settings (`/settings`)
- **Purpose**: View signed-in identity/role and securely rotate password.
- **Primary User**: All active roles.
- **Main Info**: Read-only account card (`Name`, `Email`, `Role`, `Last Login`) and `Change Password` form (`currentPassword`, `newPassword`, `confirmPassword`).
- **Primary / Secondary Actions**: Primary: `Update Password` (triggers `PATCH /api/v1/auth/password`, revoking other sessions); Secondary: `Sign Out`.
- **Filters / Search**: None.
- **States**: Loading (submit spinner); Empty (blank password fields); Error (inline `Current password is incorrect` or strength validation); Success (toast `Password updated — other sessions signed out`).
- **Permissions**: Self-only; role and email cannot be self-edited.

#### 14. Admin User Management (`/admin/users`)
- **Purpose**: Provision new team members, assign RBAC roles, and activate/deactivate accounts.
- **Primary User**: Admin only.
- **Main Info**: User directory table (`Name`, `Email`, `Role`, `Status` Active/Inactive, `Last Login`, `Created`).
- **Primary / Secondary Actions**: Primary: `+ Provision User` (drawer with `name`, `email`, `password`, `role`); Secondary: `Change Role`, `Activate / Deactivate User` (with confirmation modal; deactivation revokes all `RefreshTokens`).
- **Filters / Search**: Filter by `Role`, `Status` (`isActive`).
- **States**: Loading (table skeleton); Empty (`No users found`); Error (`403 Forbidden` if non-Admin navigates directly, `409 Email already exists` on create); Success (user list).
- **Permissions**: Strictly `Admin` only. Route guarded in UI and enforced on `/api/v1/users*`.

---

## 24. Role-Specific Experiences

> **Security Rule**: Hiding or disabling UI elements via `canAccess(user.role, permission)` is strictly a **UX clarity measure**, never a security control. Every API endpoint enforces RBAC and ownership (`Company.owner`, `Lead.assignedTo`, `Task.assignedTo`) on the Express backend.

| Dimension | Admin | Sales Manager | Sales Representative | Marketing Manager |
|---|---|---|---|---|
| **Sidebar Navigation** | All items + `User Management` (`/admin/users`) | All items except `User Management` | `Dashboard`, `Companies`, `Contacts`, `Leads`, `Campaigns` (RO), `Analytics` (Personal), `Tasks`, `Notifications`, `Settings` | `Dashboard`, `Companies` (RO), `Contacts` (RO), `Leads` (Campaign), `Campaigns`, `Analytics`, `Tasks`, `Notifications`, `Settings` |
| **Dashboard Focus** | Platform health, global KPIs, user/account oversight | Team-wide high-intent accounts, unverified enquiry triage, rep pipeline & overdue tasks | **My** high-intent accounts, **My** due/overdue tasks, **My** pipeline stages | Active campaign performance, high-intent target accounts, campaign-generated leads |
| **Companies & Contacts** | Full CRUD, reassign `owner`, archive, recalculate intent | Full CRUD, reassign `owner`, archive, recalculate intent | Read/edit **owned** companies & contacts only; create (auto-assigned to self); cannot reassign or archive | Read-only across all non-archived companies & contacts for ABM targeting |
| **Leads & Enquiries** | Full CRUD, reassign, transition, archive | Full CRUD, triage unverified enquiries, reassign, transition, archive | View/update **assigned** leads (`assignedTo === self`); create on owned companies; cannot archive | View **campaign-attributed** leads; create leads from campaigns; cannot mutate pipeline stages |
| **Campaigns** | Full CRUD & account enrollment | Read-only visibility into active campaigns & metrics | Read-only visibility into campaigns affecting owned accounts | Full CRUD, audience criteria builder, `CampaignAccounts` enrollment |
| **Analytics** | Global aggregations (all 6 charts) | Global aggregations (all 6 charts) | Personal-scoped aggregations (`owner`/`assignedTo` only) | Global campaign & account aggregations |
| **User Management** | Full provisioning, role change, activate/deactivate | Read-only Sales Rep list (for assignment dropdowns) | Hidden / Denied | Hidden / Denied |

---

## 25. High-Priority Page Blueprints & Textual Wireframes

### A. Main Dashboard (`/dashboard`)
- **KPI Hierarchy (Top Strip — 5 Focused Metrics)**:
  1. `High-Intent Accounts` (`intentScore >= 70`) — primary signal metric
  2. `Active Leads` / `Conversion Rate`
  3. `Revenue Pipeline` (sum of `estimatedValue` for open + converted)
  4. `Active Campaigns`
  5. `Overdue / Due-Soon Tasks` (urgency count)
- **Layout Hierarchy**: Action-first asymmetric 2-column split below the KPI strip:
  - **Left (65% width)**: *High-Intent Accounts to Contact* (top 5–8 accounts sorted by `intentScore` desc with score bar, `lastActivityAt`, and `Open` link) + *Lead Pipeline Snapshot* (compact horizontal stage counts).
  - **Right (35% width)**: *My Priority Tasks* (overdue/due-soon with one-click complete) + *Recent Intent Signals* (latest `pricing_visit`, `brochure_download`, `contact_submission` feed).

```text
+----------------------------------------------------------------------------------+
| [Sidebar 232px] | Top Header: Dashboard         [Search /]  [Bell (3)] [Role v]  |
| - Dashboard *   +----------------------------------------------------------------+
| - Companies     | Dashboard                              [+ New Lead / Campaign] |
| - Contacts      |----------------------------------------------------------------|
| - Leads         | [High-Intent: 14] [Leads: 48] [Pipeline: $420K] [Camp: 3] [Due: 4]
| - Campaigns     |----------------------------------------------------------------|
| - Analytics     | HIGH-INTENT ACCOUNTS (65%)         | PRIORITY TASKS (35%)      |
| - Tasks         | ---------------------------------- | ------------------------- |
|                 | Aura Jewels   [85/100 ==== ] 2h    | [!] Call Aura Jewels      |
| - Notifications | Lumina Retail [74/100 ===  ] 5h    |     Overdue • Yesterday   |
| - Settings      | Crest Mfg     [70/100 ===  ] 1d    | [ ] Send Pricing Deck     |
| - Users (Admin) | [View all high-intent accounts ->] |     Due Today • 4:00 PM   |
|                 |------------------------------------|---------------------------|
| [AI Assistant]  | LEAD PIPELINE SNAPSHOT             | RECENT SIGNALS            |
| [User / Logout] | New(12) -> Contacted(9) -> Qual(8) | • Aura: Contact Form (+30)|
|                 | -> Proposal(6) -> Neg(4) -> Won(9) | • Lumina: Pricing (+20)   |
+-----------------+------------------------------------+---------------------------+
```

### B. Companies (`/companies`)
- **Table Columns**: `Company Name` (name + domain subtext), `Industry`, `Country`, `Size`, `Status` (badge), `Intent Score` (numeric + `4px` progress bar + tier), `Owner`, `Last Activity` (`tabular-nums`), `Actions` (`View`, `Edit`, `Archive`).
- **Search, Filters & Sorting**: `350ms` debounced search (`name`, `domain`); dropdown filters for `Industry`, `Country`, `Status`, `Company Size`, `Min Intent` (`All`, `Medium >= 40`, `High >= 70`); sortable headers (`Intent Score`, `Last Activity`, `Name`).
- **Pagination & Bulk-Action Considerations**: Server-driven pagination footer (`20` default, `max 100`). For MVP, row-level actions (`View`, `Edit`, `Archive`) are prioritized over multi-select bulk mutations to keep RBAC/ownership checks explicit and predictable; Marketing Managers enroll matching companies in bulk via `Campaigns -> Apply Audience Criteria` rather than from the Companies table.

```text
+----------------------------------------------------------------------------------+
| Companies                                                [+ New Company]         |
|----------------------------------------------------------------------------------|
| [Search name or domain... ] [Industry v] [Country v] [Status v] [Min Intent v]   |
|----------------------------------------------------------------------------------|
| COMPANY             | INDUSTRY  | COUNTRY | STATUS   | INTENT SCORE   | OWNER    |
|---------------------|-----------|---------|----------|----------------|----------|
| Aura Jewels         | Jewellery | India   | Prospect | 85/100 [====]  | R. Mehta |
| aura-jewels.example |           |         |          | High           |          |
|---------------------|-----------|---------|----------|----------------|----------|
| Crest Manufacturing | Mfg       | Germany | Customer | 45/100 [==  ]  | A. Patel |
| crest-mfg.example   |           |         |          | Medium         |          |
|----------------------------------------------------------------------------------|
| Showing 1–20 of 84 accounts          Rows: [20 v]          [< Prev] [1/5] [Next >]|
+----------------------------------------------------------------------------------+
```

### C. Company Detail (`/companies/:id`)
- **Layout**: Account summary header + `2`-column split (`60%` left Intelligence & Activity Timeline / `40%` right Related CRM Entities).
- **Content**:
  - Header: `Name`, `Domain`, `Industry`, `Country`, `Size`, `Status` badge, `Owner` (with `Reassign` for Admin/Sales Mgr), `Edit`, `Recalculate Intent`.
  - Left Column: `Buying Intent Card` (`score/100`, tier badge, deterministic point breakdown) + `Activity Timeline` (chronological ERP events with `eventType` filter, `+points` badge, metadata summary).
  - Right Column: Tabbed/stacked cards for `Contacts` (primary badge + quick add), `Leads` (stage + value + quick add), `Tasks` (due date + quick complete), and `Related Campaigns` (enrolled `CampaignAccounts` status).

```text
+----------------------------------------------------------------------------------+
| <- Companies / Aura Jewels Pvt Ltd   [Prospect]   Owner: R. Mehta  [Edit] [More v]|
| aura-jewels.example • Jewellery • Mumbai, India • Medium (250 employees)         |
|----------------------------------------------------------------------------------|
| BUYING INTENT & ACTIVITY TIMELINE (60%)   | RELATED RECORDS (40%)                |
|-------------------------------------------|--------------------------------------|
| Intent Score: 85 / 100  [HIGH]            | CONTACTS (2)                [+ Add]  |
| [==================================    ]  | • Priya Shah (VP Ops) [Primary]      |
| Breakdown: Contact(+30) Pricing(+20)...   |   priya@aura-jewels.example          |
|-------------------------------------------|--------------------------------------|
| ACTIVITY TIMELINE        [All Events v]   | LEADS (1)                   [+ Add]  |
|  o  Submitted Contact Form       +30 pts  | • ERP Suite Rollout  [Qualified]     |
|  |  "Requesting multi-warehouse demo"     |   Est: $45,000 • Campaign: Q2 Gems   |
|  |  Today, 10:42 AM                       |--------------------------------------|
|  o  Downloaded ERP Brochure      +15 pts  | TASKS (1)                   [+ Add]  |
|  |  NexusERP_2026_Brochure.pdf            | [ ] Follow up on demo • Due Tomorrow |
|  |  Yesterday, 4:15 PM                    |--------------------------------------|
|  o  Visited Pricing Page         +20 pts  | CAMPAIGNS (1)                        |
|     Yesterday, 4:10 PM                    | • Q2 Jewellery India ABM [Engaged]   |
+-------------------------------------------+--------------------------------------+
```

### D. Leads (`/leads`)
- **Pipeline Visibility**: Top stage-count strip (`New`, `Contacted`, `Qualified`, `Proposal`, `Negotiation`, `Converted`, `Lost`) acting as both a visual funnel summary and one-click stage filter, plus a `Table` / `Board` view toggle.
- **Columns / Card Info**: `Lead Title`, `Company` (or `Unverified Enquiry` amber badge + `enquiryCompanyName`), `Stage` badge, `Estimated Value` (`tabular-nums`), `Source` (`erp_enquiry`, `campaign`, `manual`, `outbound`), `Campaign` (`Unattributed` if `null`), `Assigned To`, `Next Task / Updated`.
- **Conversion & Transition Actions**: Inline `Advance Stage` action (opens transition modal/popover showing only valid next stages per Section 11.1; `lost` requires `lostReason`; `converted` stamps `convertedAt` and updates `CampaignAccounts`).

```text
+----------------------------------------------------------------------------------+
| Leads                                          [View: Table | Board] [+ New Lead]|
|----------------------------------------------------------------------------------|
| [All: 48] [New: 12] [Contacted: 9] [Qualified: 8] [Proposal: 6] [Neg: 4] [Won: 9]|
|----------------------------------------------------------------------------------|
| [Search leads... ] [Assigned To v] [Source v] [Campaign v] [ ] Unverified Only   |
|----------------------------------------------------------------------------------|
| LEAD TITLE            | COMPANY         | STAGE     | VALUE   | SOURCE  | OWNER  |
|-----------------------|-----------------|-----------|---------|---------|--------|
| ERP Suite Rollout     | Aura Jewels     | Qualified | $45,000 | ERP Enq | R.M.   |
| Warehouse Demo Req    | [Unverified]    | New       |      $0 | ERP Enq | S.K.   |
|                       | Apex Gems Co.   |           |         |         |        |
|-----------------------|-----------------|-----------|---------|---------|--------|
| Showing 1–20 of 48 leads                                   [< Prev] [1/3] [Next >]|
+----------------------------------------------------------------------------------+
```

### E. Campaigns (`/campaigns`)
- **Campaign Lifecycle**: Clear status badges (`Draft` -> `Active` -> `Paused` -> `Completed` -> `Archived`) with contextual lifecycle controls (`Activate`, `Pause`, `Complete`, `Archive`) for Marketing Manager / Admin.
- **List & Detail Structure**: List view shows `Name`, `Channel`, `Status`, `Target Accounts`, `Generated Leads`, `Account Conv %`, `Lead Conv %`, `Date Range`. Clicking a campaign opens `/campaigns/:id` with the `Audience Criteria` builder/summary (`Industry`, `Country`, `Min Intent Score`, `Company Sizes`), `Enroll Matching Accounts` preview, `Enrolled Accounts` table, and computed attribution KPIs.

```text
+----------------------------------------------------------------------------------+
| Campaigns                                                      [+ New Campaign]  |
|----------------------------------------------------------------------------------|
| [Status: All v] [Channel: All v]                                                 |
|----------------------------------------------------------------------------------|
| CAMPAIGN NAME        | CHANNEL  | STATUS | TARGETS | LEADS | ACCT CONV | PIPELINE|
|----------------------|----------|--------|---------|-------|-----------|---------|
| Q2 Jewellery India   | Multi    | Active |      24 |     9 |     16.7% | $185,000|
| ERP Pricing Retarget | Email    | Draft  |       0 |     0 |      0.0% |       $0|
| Mfg Executive Lunch  | Outbound | Done   |      18 |     7 |     22.2% | $140,000|
+----------------------------------------------------------------------------------+
```

### F. Analytics (`/analytics`)
- **Non-Duplicative Chart Design**: Each of the 6 Recharts visualizations answers one distinct business question with no overlapping metrics:

| # | Chart Title | Chart Type | Business Question Answered | Dimensions & Metrics |
|---|---|---|---|---|
| 1 | **Lead Pipeline Distribution** | Horizontal Bar | *Where are active opportunities currently bottlenecked across stages?* | X: Lead count; Y: 7 canonical stages (`new`..`converted`, `lost`) |
| 2 | **Account Footprint by Industry** | Donut / Bar | *Which target verticals hold the largest concentration of tracked accounts?* | Segments: `Company.industry`; Metric: Distinct non-archived company count |
| 3 | **Monthly Lead Generation** | Area / Line | *Is top-of-funnel enquiry and lead creation velocity growing month over month?* | X: Month; Y: Count of new `Leads` (`total` vs `converted`) |
| 4 | **Campaign Attribution Funnel** | Grouped Bar | *Which ABM campaigns convert target accounts into enquiries and won deals?* | X: Campaign name; Y: `Target Companies`, `Enquiries`, `Converted Leads` |
| 5 | **Top High-Intent Accounts** | Ranked Bar | *Which specific accounts show the strongest buying intent right now?* | Y: Top `N` companies; X: `intentScore` (`0–100`) colored by tier |
| 6 | **Sales Rep Performance** | Grouped Bar | *How effectively is each rep converting assigned pipeline into revenue?* | X: Rep name; Y: `Assigned Leads`, `Converted`, tooltip: `Pipeline Value` *(hidden/self-only for Sales Rep)* |

```text
+----------------------------------------------------------------------------------+
| Analytics                                            Range: [Last 90 Days v]     |
|----------------------------------------------------------------------------------|
| [Companies: 84] [High-Intent: 14] [Leads: 48] [Converted: 9 (18.8%)] [$420,000]  |
|----------------------------------------------------------------------------------|
| 1. LEAD PIPELINE DISTRIBUTION        | 2. ACCOUNT FOOTPRINT BY INDUSTRY          |
|    (Where are deals bottlenecked?)   |    (Which verticals dominate?)            |
|    New       [============] 12       |    [Donut Chart: Jewellery 38%, Mfg 29%   |
|    Contacted [=========]     9       |     Retail 19%, Logistics 14%]            |
|--------------------------------------|-------------------------------------------|
| 3. MONTHLY LEAD GENERATION           | 4. CAMPAIGN ATTRIBUTION FUNNEL            |
|    (Is lead velocity growing?)       |    (Which campaigns drive conversions?)   |
|    [Line/Area Chart: Jan–Jun]        |    [Grouped Bar: Targets/Enq/Converted]   |
|--------------------------------------|-------------------------------------------|
| 5. TOP HIGH-INTENT ACCOUNTS          | 6. SALES REP PERFORMANCE                  |
|    (Who is ready to buy now?)        |    (Who is converting pipeline?)          |
|    Aura Jewels [85] | Lumina [74]    |    R. Mehta (5 won) | A. Patel (4 won)      |
+----------------------------------------------------------------------------------+
```

---

## 26. Core Interaction & Workflow Journeys

1. **Sales Manager Creates and Assigns a Company**
   - *Screens*: `/companies` -> `New Company` Drawer -> `/companies/:id`.
   - *Steps*: Click `+ New Company` -> fill required fields (`name`, `industry`, `country`, `companySize`, `status`, `owner` dropdown from `GET /api/v1/users?role=sales_rep`) -> submit `POST /api/v1/companies`.
   - *Feedback & Validation*: Client validates URL/domain format; server `409` on duplicate `domain` highlights the `domain` field inline; success closes drawer, shows toast `Company created`, and refreshes table.
2. **Sales Representative Opens a Company and Reviews Buying Intent**
   - *Screens*: `/dashboard` or `/companies` -> `/companies/:id`.
   - *Steps*: Click high-intent company row -> view `Intent Score` (`0–100`) and point breakdown -> filter `Activity Timeline` (e.g., `pricing_visit`, `brochure_download`) -> review contacts.
   - *Feedback & Failure*: If another rep owns the company, backend returns `403` and UI shows `Access restricted to account owner` with return link.
3. **Sales Representative Creates and Updates a Lead**
   - *Screens*: `/companies/:id` or `/leads` -> `New Lead` Drawer -> `/leads/:id`.
   - *Steps*: Click `+ Add Lead` -> enter `title`, `company` (pre-filled on Company Detail), `contact`, `source`, `estimatedValue` -> submit `POST /api/v1/leads`. Later open lead and advance stage via `PATCH /api/v1/leads/:id/status`.
   - *Feedback & Failure*: Invalid stage jumps are prevented in the transition picker and rejected with `422` on backend; `lost` prompts for `lostReason`.
4. **Marketing Manager Creates a Campaign and Selects Its Audience**
   - *Screens*: `/campaigns` -> `New Campaign` Drawer -> `/campaigns/:id`.
   - *Steps*: Create campaign (`name`, `channel`, `audienceCriteria`: e.g., `industry: Jewellery`, `country: India`, `minIntentScore: 60`) -> open `/campaigns/:id` -> click `Enroll Matching Accounts` (`POST /api/v1/campaigns/:id/accounts` with `{ applyCriteria: true }`).
   - *Feedback & Failure*: Shows count of newly enrolled vs. already-enrolled companies; `0` matches displays `No active companies match these criteria` with `Edit Criteria` CTA.
5. **Prospect Interacts with the ERP Demo Website**
   - *Screens*: `apps/erp-demo` (`Home` -> `Product` -> `Pricing` -> `Brochure` -> `Contact`).
   - *Steps*: Visitor selects a demo company in the `Demo Company Switcher` (or leaves unselected and submits a corporate email on `/contact`) -> `tracker.js` emits `POST /api/v1/activities/ingest` with `visitorId`, `sessionId`, `idempotencyKey`, and strict `metadata`.
   - *Feedback & Failure*: Tracking page views fails silently in the UI (non-blocking) if API is offline; `/contact` form shows inline validation errors (`400`) or rate-limit notice (`429`), and confirmation banner on `201`/`200`.
6. **CRM Receives and Displays the Resulting Activity**
   - *Screens*: `/dashboard` (`Recent Signals` / `High-Intent Accounts`) + `/companies/:id` (`Activity Timeline`) + `/leads` (if `contact_submission`).
   - *Steps*: Backend transaction commits `Activity`, recalculates `Company.intentScore`, creates verified or unverified `Lead` on `contact_submission`, and emits post-commit Socket.IO `company:intent_updated` / `notification:new`.
   - *Feedback & Failure*: Open CRM views update badge/bell counts live; if WebSocket disconnects, data refreshes cleanly on next navigation or manual `Retry`.
7. **User Receives and Acts on a Notification**
   - *Screens*: Top Header `Bell` popover or `/notifications` -> target entity (`/companies/:id`, `/leads/:id`, `/tasks`).
   - *Steps*: Socket.IO increments unread bell badge -> user opens Bell popover -> clicks `High Intent: Aura Jewels reached 85/100` -> `PATCH /api/v1/notifications/:id/read` fires -> navigates directly to `/companies/:id`.
   - *Feedback & Failure*: Optimistic read styling rolls back with toast error if `PATCH` fails; `404` target entity shows safe fallback message.
8. **Lead Is Converted**
   - *Screens*: `/leads` or `/leads/:id`.
   - *Steps*: Rep/Manager selects `Convert Lead` (`status: 'converted'`) from `proposal` or `negotiation` -> confirms in modal (noting `converted` is terminal) -> `PATCH /api/v1/leads/:id/status`.
   - *Feedback & Failure*: Backend stamps `convertedAt` and updates `CampaignAccounts.enrollmentStatus` to `converted` inside a transaction; UI shows `Converted` emerald badge, locks further stage transitions, and displays success toast.

---

## 27. ERP Demo Website (`apps/erp-demo`) UX Blueprint

### 27.1 Purpose & Visual Identity
`apps/erp-demo` represents **NexusERP**, a believable B2B mid-market ERP vendor website—**never** an internal admin dashboard.
- **Visual Identity**: Clean editorial SaaS marketing aesthetic (`Inter`, crisp `#FFFFFF` & `#F8FAFC` sections, `#0F172A` headings, `#0F766E` primary CTAs, generous vertical section spacing, and realistic ERP product capability blocks without fabricated customer logos or fake live metrics).
- **Demo Company Switcher (Simulation Bar)**: A subtle, clearly labeled top utility bar (`Demo Mode: Viewing as [Select Demo Company v]`) populated from `GET /api/v1/activities/demo-companies`. Includes a `Reset Session` button to generate a fresh `sessionId` for testing `repeated_visit` (`+10` pts).

### 27.2 Navigation & Responsive Behavior
- **Top Navbar**: `NexusERP` logo, `Product`, `Pricing`, `About`, `Brochure`, and primary `Contact Sales` CTA. Collapses into a clean hamburger menu `< 768px`.
- **Footer**: Links to all 6 pages + clear note that this is a local MarketPulse demonstration site.

### 27.3 Page Blueprints & Tracked Interactions

| Page / Route | Content & UX Purpose | Tracked Event (`POST /api/v1/activities/ingest`) | Points |
|---|---|---|---:|
| **Home** (`/`) | Hero value proposition ("Unified Finance, Inventory & Manufacturing ERP"), 3-pillar capability summary, CTA to `Pricing` & `Brochure` | `homepage_visit` | `+5` |
| **Product** (`/product`) | Module breakdown (Finance, Supply Chain, Inventory, HR), workflow highlights, integration readiness | `product_visit` | `+10` |
| **Pricing** (`/pricing`) | 3 transparent tiers (*Growth*, *Scale*, *Enterprise*) with feature comparison table and `Request Quote` CTAs | `pricing_visit` | `+20` |
| **About** (`/about`) | Company mission, implementation philosophy, security & local compliance overview | *(No intent points; standard navigation)* | `0` |
| **Brochure** (`/brochure` or modal/page) | Preview of `NexusERP 2026 Product & Architecture Guide` + `Download PDF Brochure` button | `brochure_download` (`brochureName`, `brochureVersion`) | `+15` |
| **Contact** (`/contact`) | `Request a Demo / Sales Enquiry` form (`contactName`, `contactEmail`, `companyName`, `enquirySubject`, `enquiryMessage`) | `contact_submission` | `+30` |

### 27.4 Honest Identification & Privacy Rules (Preserved from P4)
- **No IP Guessing**: IP addresses are never used to identify companies.
- **Demo Switcher**: When a `demoCompanyId` is selected, events attach `demoCompanyId` (validated server-side against `isDemoAccount: true`).
- **Email-Domain Matching**: On `/contact`, if no `demoCompanyId` is active, the backend matches normalized corporate `contactEmail` domains against `Companies.domain` (excluding consumer domains like `gmail.com`). Unmatched submissions create an **unverified enquiry lead** (`company: null`, `isVerifiedCompany: false`)—never auto-creating fake companies.
- **Repeated Visit**: Navigating across a new browser session (`sessionStorage` `sessionId`) with the same `localStorage` `visitorId` triggers `+10` `repeated_visit` automatically on the backend.
