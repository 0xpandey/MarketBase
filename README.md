# MarketPulse

### AI-Powered B2B Sales & Marketing Intelligence Platform

```{=html}
<p align="center">
```
`<strong>`{=html}A local-first revenue intelligence platform for
understanding target accounts, identifying buying intent, managing sales
pipelines, and measuring ABM performance.`</strong>`{=html}
```{=html}
</p>
```
```{=html}
<p align="center">
```
`<img alt="Node.js" src="https://img.shields.io/badge/Node.js-20%2B-339933?logo=node.js&logoColor=white">`{=html}
`<img alt="React" src="https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black">`{=html}
`<img alt="Express" src="https://img.shields.io/badge/Express-5-000000?logo=express&logoColor=white">`{=html}
`<img alt="MongoDB" src="https://img.shields.io/badge/MongoDB-Replica%20Set-47A248?logo=mongodb&logoColor=white">`{=html}
`<img alt="JavaScript" src="https://img.shields.io/badge/Language-JavaScript-F7DF1E?logo=javascript&logoColor=black">`{=html}
`<img alt="Architecture" src="https://img.shields.io/badge/Architecture-Modular%20Monolith-0F766E">`{=html}
`<img alt="Status" src="https://img.shields.io/badge/Status-Implemented-238636">`{=html}
```{=html}
</p>
```

------------------------------------------------------------------------

## Overview

MarketPulse is an educational, full-stack **B2B sales and marketing
intelligence platform** inspired by Account-Based Marketing (ABM) and
Go-To-Market (GTM) workflows.

It brings company records, contacts, leads, website engagement,
buying-intent signals, campaigns, follow-up tasks, notifications, and
analytics into one workspace. A separate demonstration ERP website
simulates prospect activity and sends events to the platform.
MarketPulse processes those events, associates enquiries with potential
accounts under explicit verification rules, and calculates a
deterministic buying-intent score.

The application is built as a **JavaScript MERN monorepo with a
modular-monolith backend**. It is designed to run locally using MongoDB
Community Edition. An external AI provider is optional: the core CRM
remains usable without one.

### At a glance

  ----------------------------------- -----------------------------------
  **Application type**                Full-stack B2B CRM and revenue
                                      intelligence platform

  **Architecture**                    MERN monorepo · Modular Monolith

  **Primary interfaces**              MarketPulse CRM and NexusERP
                                      demonstration website

  **Backend**                         Node.js, Express 5, Mongoose

  **Database**                        Local MongoDB Community Edition,
                                      replica set `rs0`

  **Authentication**                  HttpOnly access cookies, rotating
                                      refresh tokens, CSRF protection

  **Authorization**                   Four backend-enforced roles and
                                      resource-level ownership checks

  **Real-time**                       Socket.IO

  **AI**                              Optional local Ollama or Gemini
                                      integration; fallback mode
                                      available

  **Deployment model**                Local-first; no paid cloud service
                                      or external API required for core
                                      functionality
  ----------------------------------- -----------------------------------

------------------------------------------------------------------------

## The Problem

B2B sales and marketing teams often work with fragmented account
information and disconnected engagement signals. Sales representatives
may not know which accounts are actively researching a product,
marketing teams may struggle to measure campaign reach, and managers may
lack a consolidated view of pipeline activity.

MarketPulse demonstrates how these workflows can be connected:

1.  Capture prospect engagement on a separate demonstration website.
2.  Convert supported engagement events into company activity records.
3.  Calculate a consistent buying-intent score.
4.  Organize companies, contacts, and leads in a shared CRM.
5.  Enroll target accounts in ABM campaigns and attribute eligible
    leads.
6.  Coordinate follow-ups with tasks and real-time notifications.
7.  Review pipeline, intent, campaign, and activity data through
    analytics.

## Product Capabilities

### 1. Company and Contact Management

-   Maintain B2B company profiles with `prospect`, `customer`, and
    `inactive` statuses.
-   Assign company ownership and enforce access according to the
    signed-in user's role.
-   Manage company stakeholders and enforce a single primary contact
    through an atomic operation.
-   View company activity history and buying-intent information in the
    company workspace.
-   Archive companies without immediately deleting their records.

### 2. Lead Pipeline

-   Manage leads through a seven-stage pipeline: `new`, `contacted`,
    `qualified`, `proposal`, `negotiation`, `converted`, and `lost`.
-   Validate stage transitions on the backend.
-   Assign and reassign leads according to permissions.
-   Link leads to companies and contacts, with explicit company
    verification workflows.
-   Synchronize relevant campaign-account state transactionally.

### 3. ERP Demonstration and Activity Tracking

The separate **NexusERP** website simulates a B2B software vendor's
public website. Its pages generate prospect activity for the CRM.

Supported tracked events include: - Homepage visits - Product-page
visits - Pricing-page visits - Brochure interactions - Contact
submissions - Repeated visits across sessions

The ERP demo runs on a separate origin from the CRM. Its public
activity-ingestion flow is designed not to receive CRM authentication
cookies.

### 4. Deterministic Buying-Intent Scoring

MarketPulse calculates an all-time intent score from recorded engagement
events.

  Activity                            Points
  --------------------------------- --------
  Homepage visit                          +5
  Product page visit                     +10
  Pricing page visit                     +20
  Brochure interaction                   +15
  Contact submission                     +30
  Repeated visit in a new session        +10

The score is capped at 100.

      Score Intent level
  --------- --------------
      0--39 Low
     40--69 Medium
    70--100 High

Scoring is deterministic: the same eligible activity records produce the
same score. Repeated-event handling and transactional ingestion protect
against duplicate processing.

### 5. ABM Campaign Management

-   Create and manage campaigns through `draft`, `active`, `paused`,
    `completed`, and `archived` states.
-   Select target accounts using supported criteria or manual
    enrollment.
-   Track enrolled companies through the `CampaignAccounts` collection.
-   Attribute eligible leads to campaigns through an authorized CRM
    operation.
-   Review campaign performance using aggregated metrics.

New ERP enquiries do not automatically receive a campaign attribution.
Campaign association is a deliberate CRM-side action by an authorized
user.

### 6. Analytics and Business Intelligence

The analytics workspace presents role-scoped operational information
using MongoDB aggregation pipelines and Recharts visualizations.

It includes: - Overview KPIs - Lead pipeline analytics - Buying-intent
distribution - Campaign performance - Activity trends and a paginated
recent-activity feed - Date-range filters: `7d`, `30d`, `90d`,
`this_year`, and `custom`

Analytics queries are scoped on the backend according to the user's
permissions.

### 7. Tasks and Real-Time Notifications

-   Create follow-up tasks associated with companies and leads.
-   Track due dates, overdue state, and due-soon state.
-   Complete tasks through authorized API operations.
-   Persist notifications in MongoDB.
-   Deliver recipient-specific updates through authenticated Socket.IO
    connections.
-   Coordinate task reminders through an in-process scheduler.

### 8. Optional AI Account Intelligence

The CRM includes an AI Assistant for account-related questions.

The provider adapter supports: - `none` --- default; AI provider
disabled. - `fallback` --- local deterministic fallback responses. -
`ollama` --- optional local model integration. - `gemini` --- optional
Gemini API integration using a server-side API key.

The assistant can access five permission-scoped, read-only tools: -
`getHighIntentCompanies` - `getCompanyActivity` - `getCompanyDetails` -
`getAssignedLeads` - `getUpcomingTasks`

The AI integration is optional. Core CRM functionality does not depend
on an AI provider.

------------------------------------------------------------------------

## Application Architecture

MarketPulse is organized as a monorepo containing three applications and
a local MongoDB database.

``` mermaid
flowchart TB
    CRM["MarketPulse CRM<br/>React + Vite<br/>localhost:5173"]
    ERP["NexusERP Demo<br/>React + Vite<br/>localhost:5174"]
    API["Express 5 Modular Monolith<br/>localhost:5000"]
    DB[("MongoDB Community Edition<br/>Replica Set: rs0")]
    AI["Optional AI Provider<br/>Ollama / Gemini / Fallback"]

    CRM -->|"Cookie-authenticated REST<br/>CSRF header"| API
    CRM <-->|"Authenticated Socket.IO"| API
    ERP -->|"Public activity ingestion<br/>No CRM credentials"| API
    API <--> DB
    API -.->|"Optional provider adapter"| AI
```

### Applications

  -----------------------------------------------------------------------------------
  Application       Location          Default address               Responsibility
  ----------------- ----------------- ----------------------------- -----------------
  MarketPulse CRM   `apps/web`        `http://localhost:5173`       Main
                                                                    authenticated CRM
                                                                    interface

  NexusERP Demo     `apps/erp-demo`   `http://localhost:5174`       Separate-origin
                                                                    prospect activity
                                                                    simulator

  API               `apps/api`        `http://localhost:5000`       REST API,
                                                                    business logic,
                                                                    authorization,
                                                                    scheduler,
                                                                    Socket.IO

  MongoDB           Local service     `mongodb://localhost:27017`   Persistent
                                                                    application data
  -----------------------------------------------------------------------------------

### Backend design

The backend follows strict responsibility boundaries:

``` text
Route
  → Middleware
    → Validation
      → Controller
        → Service
          → Model
            → MongoDB
```

The API is a **modular monolith**, not a collection of microservices.
Business domains are separated into modules while sharing one deployable
backend process and database connection.

The backend contains these domain areas:

`auth` · `users` · `companies` · `contacts` · `leads` · `activities` ·
`intent` · `campaigns` · `analytics` · `tasks` · `notifications` · `ai`

### Data model

The application uses ten MongoDB collections:

  -----------------------------------------------------------------------
  Collection                          Purpose
  ----------------------------------- -----------------------------------
  `Users`                             User accounts, roles, and account
                                      status

  `RefreshTokens`                     Hashed refresh-token records and
                                      token-family revocation

  `Companies`                         B2B account profiles, ownership,
                                      and intent state

  `Contacts`                          Company stakeholders and
                                      primary-contact state

  `Leads`                             Lead details, pipeline state,
                                      assignment, and attribution

  `Activities`                        Ingested prospect engagement events

  `Campaigns`                         ABM campaign configuration and
                                      lifecycle

  `CampaignAccounts`                  Company enrollment and
                                      campaign-account state

  `Tasks`                             Follow-up tasks and due dates

  `Notifications`                     Persistent recipient-specific
                                      notifications
  -----------------------------------------------------------------------

The detailed entity-relationship diagram, API inventory, and transaction
flows are maintained in [ARCHITECTURE.md](./ARCHITECTURE.md).

------------------------------------------------------------------------

## Security Engineering

Security is enforced by the backend. Frontend route guards and hidden UI
actions improve the user experience but are not treated as authorization
boundaries.

### Authentication and session management

-   Short-lived JWT access tokens are stored in `HttpOnly` cookies.
-   Opaque refresh tokens are stored as SHA-256 hashes in the database.
-   Refresh tokens rotate transactionally.
-   Reuse detection revokes the complete token family, with zero grace
    period.
-   Passwords are hashed using bcrypt with cost factor 12.
-   Password changes revoke active refresh-token sessions.
-   Public user registration is not available; an Admin provisions
    users.

### CSRF, CORS, and origin separation

-   Unsafe cookie-authenticated requests use Signed Double-Submit CSRF
    protection.
-   CRM origins are checked using explicit allowlists and Origin/Referer
    validation.
-   Credentialed CORS does not use wildcard origins.
-   The ERP demo origin is restricted to the public activity-ingestion
    routes with credentials disabled.
-   CRM authentication routes and the Socket.IO endpoint reject the ERP
    demo origin.

### Authorization and data access

-   Four roles are enforced by backend permission middleware.
-   Company ownership and lead assignment are checked server-side.
-   Queries are scoped to the caller's authorized resources.
-   Company-boundary IDOR checks are applied to relevant operations.
-   Input validation rejects unexpected fields by default.
-   Filter and sort fields are allowlisted.
-   Socket.IO connections are authenticated and restricted to personal
    `user:<id>` rooms.

### Browser refresh coordination

The CRM uses the Web Locks API (`navigator.locks`) to coordinate refresh
operations across tabs. A same-tab promise prevents duplicate refresh
work, while `BroadcastChannel` communicates only non-sensitive refresh
and logout notifications. Tokens and credentials are never broadcast.

If Web Locks are unavailable, automatic refresh fails safely with an
actionable error rather than silently using a weaker in-tab-only
fallback.

------------------------------------------------------------------------

## Identity and Attribution Rules

MarketPulse deliberately distinguishes between a possible company
association and a verified identity.

### Corporate email-domain matching

When an ERP contact submission does not include an explicit demo-company
selection: - A normalized corporate email domain may associate the
enquiry lead with an existing company. - Domain matching alone does
**not** prove email ownership. - The resulting lead remains
`isVerifiedCompany: false`. - Contact creation is deferred until
verification in the CRM. - Consumer-domain and unmatched submissions
create unverified enquiry leads without automatically creating
companies. - Unmatched enquiries are routed to a Sales Manager for
triage.

IP addresses are not used to guess a visitor's company identity.

### Campaign attribution

-   ERP submissions do not provide a trusted campaign ID.
-   The backend does not arbitrarily assign an active campaign.
-   Eligible leads are attributed manually through authorized CRM
    operations.
-   Attribution preserves the lead's source and verification state.

These rules are intentional product and security decisions, not missing
automatic-attribution features.

------------------------------------------------------------------------

## Technology Stack

  Layer                     Technologies
  ------------------------- --------------------------------------------------------
  Frontend                  React 19, JavaScript, Vite 8
  Styling                   Tailwind CSS 3
  Routing                   React Router 7
  Charts                    Recharts
  Backend                   Node.js, Express 5
  Database                  MongoDB Community Edition, Mongoose
  Authentication            JWT, opaque refresh tokens, bcrypt
  Security                  Helmet, CORS, rate limiting, Signed Double-Submit CSRF
  Real-time communication   Socket.IO
  API documentation         OpenAPI 3.0, Swagger
  Testing                   Vitest, Supertest, React Testing Library
  Optional AI               Ollama, Gemini, local fallback

------------------------------------------------------------------------

## Getting Started

MarketPulse is designed for local development. The core application does
not require paid hosting, a paid database, or an external AI API.

### Prerequisites

Install the following before starting:

-   Node.js `>=20`
-   npm `>=10`
-   MongoDB Community Edition
-   MongoDB configured as a single-node replica set named `rs0`
    (required for multi-document transactions)
-   Optional: Ollama, if using a local LLM

### 1. Clone the repository

``` bash
git clone <your-repository-url>
cd MarketBase
```

Replace `<your-repository-url>` with the URL of your repository.

### 2. Install dependencies

Run from the monorepo root:

``` bash
npm install
```

### 3. Configure environment files

Create local environment files from the supplied examples.

**PowerShell:**

``` powershell
Copy-Item apps/api/.env.example apps/api/.env
Copy-Item apps/web/.env.example apps/web/.env
Copy-Item apps/erp-demo/.env.example apps/erp-demo/.env
```

Review each `.env` file and set values appropriate for your local
environment. In particular:

-   Configure the development and test MongoDB connection strings.
-   Set strong, independent values for `JWT_ACCESS_SECRET` and
    `CSRF_SECRET` (at least 32 characters each).
-   Configure `AUTH_ALLOWED_ORIGINS` for the CRM origin, normally
    `http://localhost:5173`.
-   Configure the frontend API and Socket.IO URLs.
-   Keep `AI_PROVIDER=none` if you do not want to configure an AI
    provider.

Do not commit real `.env` files, credentials, or API keys. Use the
`.env.example` files as configuration templates.

### 4. Start MongoDB

Start your local MongoDB service and ensure its single-node replica set
is initialized with the name `rs0`. The API uses MongoDB transactions
for operations such as refresh-token rotation and activity/enquiry
ingestion.

### 5. Bootstrap the first Admin

User provisioning is Admin-controlled. The first Admin is created using
the dedicated CLI bootstrap script.

**PowerShell example:**

``` powershell
$env:BOOTSTRAP_ADMIN_NAME="Platform Admin"
$env:BOOTSTRAP_ADMIN_EMAIL="admin@marketpulse.local"
$env:BOOTSTRAP_ADMIN_PASSWORD="<use-a-strong-password-of-at-least-12-characters>"

node apps/api/src/scripts/bootstrapAdmin.js

Remove-Item Env:BOOTSTRAP_ADMIN_NAME, Env:BOOTSTRAP_ADMIN_EMAIL, Env:BOOTSTRAP_ADMIN_PASSWORD
```

Use your own local credentials. The bootstrap script aborts rather than
overwriting an existing Admin.

### 6. Start the applications

Open separate terminals from the repository root.

**Terminal 1 --- API**

``` bash
npm run dev --workspace=apps/api
```

**Terminal 2 --- CRM**

``` bash
npm run dev --workspace=apps/web
```

**Terminal 3 --- ERP demonstration website**

``` bash
npm run dev --workspace=apps/erp-demo
```

### 7. Open MarketPulse

  Service                 URL
  ----------------------- ----------------------------------------------
  MarketPulse CRM         http://localhost:5173
  NexusERP Demo           http://localhost:5174
  API health check        http://localhost:5000/api/v1/health
  Swagger documentation   http://localhost:5000/api-docs (development)

Sign in using the Admin account created during bootstrap. The Admin can
provision users for the other application roles.

### Demo data

The API initializes ten predefined demo companies idempotently. To
manually initialize demo companies or reset demo activity timelines and
intent scores:

``` powershell
npm run seed:demo --workspace=apps/api
npm run seed:demo:reset --workspace=apps/api
```

The reset operation is intended for demo activity timelines and intent
scores. It does not delete unrelated CRM users or non-demo companies.

------------------------------------------------------------------------

## Testing and Verification

The project uses Vitest across the backend and frontend applications.

  Application      Test files     Tests Reported result
  -------------- ------------ --------- -----------------
  API                      33       173 PASS
  CRM frontend             13        58 PASS
  ERP demo                  3         8 PASS
  **Total**            **49**   **239** **PASS**

The CRM test suite was run with `--maxWorkers=2`. Both frontend
applications also passed their production builds.

### Run tests

``` bash
npm test --workspace=apps/api
npm test --workspace=apps/web
npm test --workspace=apps/erp-demo
```

### Run production builds

``` bash
npm run build --workspace=apps/web
npm run build --workspace=apps/erp-demo
```

Backend test commands are also available:

``` bash
npm run test:unit --workspace=apps/api
npm run test:integration --workspace=apps/api
```

Tests use the isolated `MONGODB_TEST_URI` database (`marketpulse_test`).
A connection-name guard protects against accidentally running cleanup
against the development database.

**Verification scope:** The reported automated test suites and frontend
production builds passed. Live Ollama/Gemini provider execution, Windows
child-process `SIGTERM` graceful-shutdown verification, and Playwright
browser-based end-to-end visual QA were not run. These are not
represented as passing tests.

------------------------------------------------------------------------

## Repository Structure

``` text
MarketBase/
├── AGENTS.md
├── ARCHITECTURE.md
├── README.md
├── .gitignore
├── package.json
└── apps/
    ├── api/
    │   ├── package.json
    │   ├── .env.example
    │   ├── src/
    │   │   ├── config/
    │   │   ├── middleware/
    │   │   ├── socket/
    │   │   ├── jobs/
    │   │   ├── scripts/
    │   │   ├── shared/
    │   │   └── modules/
    │   └── tests/
    │       ├── setup/
    │       ├── unit/
    │       └── integration/
    ├── web/
    │   ├── package.json
    │   ├── .env.example
    │   └── src/
    │       ├── app/
    │       ├── features/
    │       ├── components/
    │       ├── layouts/
    │       ├── services/
    │       ├── hooks/
    │       ├── utils/
    │       └── styles/
    └── erp-demo/
        ├── package.json
        ├── .env.example
        └── src/
            ├── pages/
            ├── components/
            └── tracking/
```

The directory tree is intentionally shown at the architectural level;
individual files may evolve as implementation changes.

------------------------------------------------------------------------

## Roles and Permissions

MarketPulse supports four roles. The backend permission matrix is the
source of truth.

  -----------------------------------------------------------------------
  Role                                Main responsibilities
  ----------------------------------- -----------------------------------
  **Admin**                           Platform administration, user
                                      provisioning, role assignment, and
                                      account activation/deactivation

  **Sales Manager**                   Sales visibility, company and lead
                                      assignment, reassignment, and team
                                      analytics

  **Sales Representative**            Manage owned companies and assigned
                                      leads

  **Marketing Manager**               Create ABM campaigns, select target
                                      accounts, and review campaign
                                      attribution analytics
  -----------------------------------------------------------------------

The frontend adapts navigation and available actions to each role, while
the API independently enforces authorization.

------------------------------------------------------------------------

## Known Limitations and Future Work

MarketPulse is a local-first educational MVP. Its current boundaries are
documented rather than hidden.

### Current limitations

-   The rate limiter and due-soon scheduler are in-process and assume a
    single API process.
-   MongoDB must run as a replica set for multi-document transactions.
-   Intent scores use all-time accumulation; rolling 30-day decay is
    deferred.
-   Analytics intent scores and campaign target enrollments use current
    stored snapshots rather than historical point-in-time snapshots.
-   Campaign attribution stores the latest attribution actor and
    timestamp on the lead.
-   `high_intent_company` and `campaign_target_reached` notification
    triggers are not implemented.
-   The analytics overview does not currently aggregate total revenue
    pipeline from `estimatedValue`.

### Security and operational considerations

-   Public activity ingestion does not currently include CAPTCHA or
    dedicated bot detection. Synthetic activity can therefore be
    submitted by determined clients.
-   Corporate email-domain matching does not verify mailbox ownership;
    the associated lead remains unverified until CRM verification.
-   Live AI-provider execution has not been included in the reported
    verification run.
-   Windows child-process graceful shutdown and Playwright visual QA
    remain unverified.

### Possible future enhancements

These are future possibilities, not claims about implemented
functionality: - Rolling-window intent decay and historical score
snapshots. - Additional anti-abuse controls for public event
ingestion. - More notification triggers. - Revenue-pipeline analytics. -
Browser-driven end-to-end testing. - Multi-process scheduling and
distributed rate limiting if the deployment model expands beyond one API
process.

------------------------------------------------------------------------

## Project Documentation

  --------------------------------------------------------------------------
  Document                               Description
  -------------------------------------- -----------------------------------
  [AGENTS.md](./AGENTS.md)               Engineering constitution, coding
                                         and security rules, permission
                                         gates, and reporting protocol

  [ARCHITECTURE.md](./ARCHITECTURE.md)   Detailed system architecture, data
                                         model, RBAC matrix, API inventory,
                                         transaction design, and UX
                                         blueprint

  `README.md`                            Product overview, capabilities,
                                         setup, architecture summary,
                                         testing, and limitations
  --------------------------------------------------------------------------

------------------------------------------------------------------------

## Engineering Principles

The implementation is guided by a few explicit principles:

1.  **Backend-authoritative security:** authorization, ownership,
    validation, and trust decisions are enforced by the API.
2.  **Clear module boundaries:** business domains remain separated
    inside a modular monolith.
3.  **Transactional correctness:** multi-document workflows use MongoDB
    transactions where required.
4.  **Honest identity and attribution:** a domain match or
    browser-supplied value is not treated as proof of identity or
    trusted campaign attribution.
5.  **Local-first operation:** the core product does not depend on paid
    infrastructure or external AI services.
6.  **Verifiable engineering:** test results, unexecuted checks, and
    accepted limitations are reported distinctly.

------------------------------------------------------------------------

## Author

**Om Pandey**\
B.Tech Computer Science and Engineering

-   GitHub: [Add your GitHub profile](https://github.com/)
-   LinkedIn: [Add your LinkedIn profile](https://www.linkedin.com/)

------------------------------------------------------------------------

```{=html}
<p align="center">
```
`<strong>`{=html}MarketPulse --- Turn engagement signals into actionable
account intelligence.`</strong>`{=html}
```{=html}
</p>
```
