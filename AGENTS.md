# MarketPulse — Engineering Constitution (`AGENTS.md`)

> **Repository Root**: `D:\MarketBase`
> **Project Name**: **MarketPulse** — AI-Powered B2B Sales & Marketing Intelligence Platform
> **Document Status**: Permanent Repository Engineering Constitution for AI Coding Agents (including Antigravity)

This file defines the mandatory engineering standards, architectural boundaries, security rules, permission gates, and execution protocols for **MarketPulse**. Every AI coding agent working in this repository must read and enforce these rules in full without relying on prior chat history.

---

## 1. Project Context & Non-Negotiable Constraints

**MarketPulse** is an educational, full-stack MERN application inspired by B2B Account-Based Marketing (ABM), Go-To-Market (GTM), and sales intelligence workflows. It is built to demonstrate production-grade full-stack engineering, backend architecture, database design, security, practical AI integration, and disciplined software development.

### 1.1 Primary Technology Stack

| Layer | Technology |
| --- | --- |
| **Frontend** | React.js, JavaScript, Vite, Tailwind CSS |
| **Charts / Visualization** | Recharts |
| **Backend** | Node.js, Express.js, JavaScript |
| **Database** | Local MongoDB Community Edition with Mongoose |
| **Authentication** | JWT-based authentication with secure session handling |
| **Real-Time** | Socket.IO |
| **Testing** | Vitest / Jest (as appropriate), Supertest |
| **API Documentation** | OpenAPI / Swagger |
| **Version Control** | Git and GitHub |

### 1.2 Core Project Constraints

1. **Practice & Learning Focus**: Every design choice must prioritize clarity, maintainability, and sound engineering fundamentals over premature scale hacks.
2. **Zero Mandatory Paid Services**: Do **not** introduce paid databases, paid hosting, cloud services, or mandatory paid APIs.
3. **Local-First Development**: The entire application (frontend, backend, MongoDB, real-time, tests, docs) must run locally on a developer machine.
4. **Optional, Provider-Independent AI**: AI capabilities are optional enhancements. The core application must remain fully functional when no AI provider is configured, and must never depend on a paid AI provider.
5. **Evolutionary Monolith**: Keep the architecture clean and modular so it can expand in the future without prematurely introducing microservices or distributed infrastructure.

---

## 2. Project Continuity — Mandatory Pre-Action Protocol

Before proposing or making any change in any task:

1. Inspect the existing repository structure.
2. Inspect existing source files and project configuration (`package.json`, `.env.example`, lint/test configs, etc.).
3. Inspect `README.md`, `ARCHITECTURE.md`, and any other existing project documentation.
4. Identify existing architecture, frameworks, dependencies, naming conventions, and implementation decisions.
5. Identify existing working functionality that must be preserved.

### Continuity Rules

- **Existing source code is the primary source of truth.** Never assume a feature is missing or broken without inspecting the actual files.
- **Never recreate existing functionality unnecessarily.** Reuse and extend established modules.
- **Never replace an existing architectural decision** without a documented technical reason and explicit user approval.
- **Preserve all working functionality.** Do not modify unrelated files or break existing endpoints/UI flows.
- **Never treat a feature task as permission to rebuild or re-initialize the application.**
- **Never overwrite existing documentation blindly.**
- **Conflict Resolution**: If an existing implementation conflicts with a proposed direction, stop, document the conflict clearly, and ask the project owner before making any consequential architectural change.

---

## 3. Strict User Permission Boundary

The user is the project owner and holds final authority over all repository, architectural, dependency, data, and operational decisions.

**You must only perform actions explicitly authorized by the current prompt.**

### Never Independently:

- Expand the task scope or implement unrequested "bonus" features.
- Refactor unrelated modules.
- Delete or overwrite existing files outside the authorized task scope.
- Install, upgrade, remove, or replace dependencies.
- Change project architecture.
- Modify environment configuration, `.env` files, or secrets.
- Execute destructive shell or database commands.
- Run database migrations, seeds, or scripts that alter or delete existing data.
- Commit, push, amend Git history, or switch/create Git branches.
- Deploy the application.
- Create external accounts or external services.
- Connect to paid services or send project/user data to external providers.
- Perform any other consequential action not explicitly authorized.

Reading existing files and running safe, read-only or test/verification inspection commands is permitted when required for the authorized task.

### Mandatory Escalation Protocol

If an action outside your authorized scope becomes necessary:

1. **Stop** before performing it.
2. **Explain what** action is needed.
3. **Explain why** it is needed.
4. **Explain its possible impact** (risks, side effects, reversibility).
5. **Ask the user** for explicit permission.

**Never interpret silence as permission.**

---

## 4. Engineering Quality Standard

All code and documentation must meet a senior-engineering standard. Optimize for **correctness, clarity, maintainability, and security**—never for minimum line count.

### Required Standards

- Clean, readable, maintainable JavaScript.
- Clear separation of responsibilities across layers and modules.
- Modular, domain-oriented backend structure and feature-oriented frontend structure.
- Explicit interfaces and contracts between modules.
- Consistent naming conventions across files, symbols, endpoints, and schemas.
- Appropriate abstraction without overengineering.
- Reusable components and services where genuinely justified.
- Strong input validation at system boundaries.
- Centralized, predictable error handling.
- Secure defaults everywhere.
- Performance-conscious queries, rendering, and network usage.
- Meaningful, non-trivial tests.
- Clear, accurate technical documentation.

### Explicitly Prohibited

- Quick hacks or temporary workarounds presented as final solutions.
- Giant controllers, route files, or React components mixing unrelated responsibilities.
- Duplicate business logic across controllers, services, or components.
- Speculative abstractions, unnecessary design patterns, or premature frameworks.
- Hardcoded secrets, tokens, passwords, or credentials.
- Silent error suppression or empty `catch` blocks.
- Unexplained magic numbers or undocumented arbitrary thresholds.
- Dead code, commented-out code blocks, or unused dependencies.
- Fake implementations presented as complete features.
- Mock/hardcoded data presented as real database-backed functionality.
- Comments that merely restate obvious code (comment the *why*, not the *what*).
- Unnecessary code generation or excessive boilerplate.

---

## 5. Project Architecture Principles

MarketPulse follows a **local-first, modular monolith** architecture:

- **Monorepo** layout housed in `D:\MarketBase`.
- **Modular monolith backend** organized by business domain (e.g., auth, accounts, contacts, signals, campaigns, analytics, ai).
- **Feature-oriented React frontend** organized by user/domain feature.
- **REST API-first** design documented with OpenAPI/Swagger.
- **MongoDB** document database with **Mongoose** schemas and validation.
- **Socket.IO** for real-time updates/notifications.
- **Provider-independent AI integration** behind explicit server-side abstractions.

### Architectural Guardrails

- Do **not** introduce microservices, Kubernetes, message brokers (Kafka/RabbitMQ), or distributed infrastructure without a concrete requirement and explicit user approval.
- Once `ARCHITECTURE.md` is created and approved, all implementation must strictly conform to it.
- If an architectural decision is not yet finalized in `ARCHITECTURE.md`, **do not invent a permanent decision silently**—ask the project owner.

---

## 6. Backend Engineering Rules

Backend code (Node.js / Express.js) must enforce strict layering and defensive boundaries:

- **Layer Separation**: Separate `routes`, `controllers`, `services`, `models`, `validation`, and `middleware`.
  - **Routes**: Define endpoints, attach validation/auth/rate-limit middleware, and delegate to controllers.
  - **Controllers**: Handle HTTP request parsing, invoke services, and format HTTP responses. No business logic or direct DB queries in controllers.
  - **Services**: Contain domain/business logic, orchestration, ownership rules, and data access coordination.
  - **Models**: Define Mongoose schemas, indexes, and model-level invariants.
- **Validation**:
  - Validate request parameters, query strings, and request bodies on every endpoint.
  - Validate MongoDB `ObjectId` values before executing database operations.
- **Responses & Errors**:
  - Handle missing resources consistently (e.g., `404 Not Found`).
  - Use accurate HTTP status codes (`200`, `201`, `204`, `400`, `401`, `403`, `404`, `409`, `422`, `429`, `500`).
  - Use centralized Express error-handling middleware.
  - Never leak internal stack traces, database internals, or sensitive details in API error responses.
- **Access Control**:
  - Apply authentication and authorization middleware to all protected routes.
  - Enforce RBAC and resource ownership on the backend—**never** trust frontend-provided roles, user IDs, ownership flags, or permissions.
- **Data & Performance**:
  - Define database indexes based on actual query patterns.
  - Enforce idempotency where duplicate event/webhook/signal processing could corrupt state.
  - Paginate list endpoints for potentially large collections.
  - Avoid N+1 queries and unnecessary database round trips.
- **Configuration**: Keep all environment-specific configuration outside source code via environment variables.
- **AI Query Safety**: **Never** allow an LLM or user-controlled input to construct or execute arbitrary database queries.

---

## 7. Frontend Engineering Rules

Frontend code (React.js / Vite / Tailwind CSS / Recharts) must prioritize clarity, reliability, and usability:

- **Organization**: Follow feature-oriented folder organization with reusable, appropriately scoped components.
- **Separation of Concerns**: Separate API communication (service/client modules) from presentation components.
- **UI State Completeness**: Every async view and action must explicitly handle **loading**, **error**, **empty**, and **success** states.
- **Validation & Resilience**:
  - Validate user inputs on forms before submission and display clear server validation errors.
  - Handle API and Socket.IO failures gracefully without crashing the UI.
- **Network Efficiency**:
  - Avoid redundant or infinite-loop API requests.
  - Implement pagination and debounced search where collections or filter inputs warrant it.
- **Security**:
  - Protect authenticated routes in the router, while remembering that frontend route guards are UX only—never rely on frontend-only authorization.
- **State & Accessibility**:
  - Avoid unnecessary global state; keep state as local as practical.
  - Maintain responsive layouts across screen sizes.
  - Follow accessibility fundamentals (semantic HTML, keyboard navigation, labels, contrast).
- **Maintainability First**: Never sacrifice code clarity or maintainability for gratuitous visual effects or animations.

---

## 8. Database Engineering Rules (MongoDB & Mongoose)

- **Schema Discipline**:
  - Define explicit Mongoose schemas with accurate field types.
  - Enforce `required`, `enum`, `min`/`max`, `match`, and custom validators where appropriate.
  - Use `timestamps: true` where auditability applies.
  - Define explicit `ref` relationships and consistent field naming.
  - Add indexes aligned with real query and sort patterns.
- **Data Protection & Ownership**:
  - Define clear ownership fields and deletion/archival behavior.
  - Protect sensitive fields (e.g., password hashes, tokens) from unintended exposure using `select: false` and safe response projections/transforms.
- **Data Modeling Hygiene**:
  - Avoid unnecessary data duplication and **never** use unbounded embedded arrays (e.g., unbounded activity logs or signals inside a parent document).
- **Change Safety**:
  - Schema updates must be deliberate and compatible with existing documents.
  - **Never** drop collections, reset databases, or delete existing records without explicit user permission.

---

## 9. Security Rules

Security must be designed in from the start, never bolted on afterward.

- **Authentication & Sessions**:
  - Hash passwords using a strong, standard adaptive algorithm (e.g., `bcrypt` or `argon2`).
  - Implement JWT authentication, cookie-based sessions, CSRF protection, token storage, and refresh/revocation mechanisms strictly according to the approved `ARCHITECTURE.md` and threat model.
  - Never invent insecure shortcuts to simplify auth flows.
- **Authorization**:
  - Enforce RBAC and resource-level ownership checks in backend services/middleware.
- **Input Validation vs. Context-Specific Sanitization**:
  - **Input Validation (Reject, Don't Guess)**: Enforce strict structural, type, format, length, enum, and range validation at API boundaries before business logic executes, and reject invalid payloads (`400`/`422`) rather than silently coercing malformed data.
  - **Context-Specific Sanitization**: Apply sanitization tailored to the target execution or rendering context without corrupting legitimate business text:
    - *Database / NoSQL Injection*: Reject or strip `$`-prefixed operator keys and unsafe dotted paths in user input, and enforce strict Mongoose schemas.
    - *HTML / UI Rendering (XSS)*: Rely on React escaping, avoid `dangerouslySetInnerHTML`, and treat untrusted/AI-generated text as plain data or strictly sanitized output.
    - *Files & Logs*: Sanitize filenames on upload and redact credentials/tokens in logs.
- **HTTP & Transport Hardening**:
  - Configure secure HTTP headers (e.g., `helmet`).
  - Configure strict, environment-driven CORS (never wildcard `*` with credentials).
  - Apply rate limiting to sensitive endpoints (auth, password reset, AI endpoints, high-cost queries).
- **File Uploads** (when implemented): Validate file types, enforce size limits, sanitize filenames, and store safely.
- **Secrets & Logging**:
  - Manage secrets exclusively through environment variables (`.env` excluded via `.gitignore`, documented via `.env.example`).
  - **Never** commit credentials, API keys, or tokens to Git.
  - **Never** log passwords, JWTs, cookies, session secrets, or sensitive PII.
  - Return safe, sanitized error messages to clients.

---

## 10. Testing & Verification Standards

Every implementation task must include appropriate automated and/or manual verification proportional to the change.

### Required Test Coverage Areas

Tests (Vitest/Jest + Supertest) should cover:
- Normal/happy-path scenarios.
- Invalid inputs and schema validation failures.
- Boundary conditions (empty lists, pagination limits, max lengths).
- Authentication failures (`401`).
- Authorization / ownership failures (`403`).
- Missing resources (`404`) and malformed `ObjectId`s (`400`).
- Database or external dependency failures where practical.
- Centralized error-handling behavior.
- Regression checks on existing functionality affected by the change.

### Isolated Test Database Protection (Mandatory)

- Automated tests **must** execute exclusively against a dedicated, isolated test database (e.g., `marketpulse_test` configured via `MONGODB_TEST_URI`), **never** against the developer's local development database (`marketpulse_dev`) or any production/shared database.
- Test setup/teardown helpers must explicitly verify that the active database connection targets the isolated test database before running any destructive cleanup (`deleteMany`, collection resets, or fixture seeding).
- Tests must create, isolate, and clean up their own test data safely so runs are deterministic and repeatable.

### Strict Verification & Reporting Rules

- **Never claim a test passed unless you actually executed it after your final edit and observed it pass.**
- Report every test/check using these exact status labels:
  - `PASS`: Executed and passed.
  - `FAIL`: Executed and failed.
  - `NOT RUN`: Not executed.
  - `BLOCKED`: Could not execute due to an environmental or dependency issue.
- **Never hide failing tests.**
- **Never modify or weaken tests** just to make broken implementation appear to pass.

---

## 11. `README.md` Maintenance — Mandatory

`README.md` is a permanent, core project document. Keep it accurate, professional, and synchronized with the real repository state.

### Update `README.md` Whenever a Task Changes:

- Project features or capabilities.
- Architecture or repository structure.
- Dependencies or system prerequisites.
- Installation or setup instructions.
- Environment variables.
- NPM scripts or CLI commands.
- API behavior or Swagger/OpenAPI endpoints.
- Database setup or seeding behavior.
- Authentication flow.
- Testing commands or procedures.
- Local execution or demonstration steps.

### README Rules

- Never document functionality that does not yet exist.
- Never claim tests pass without execution evidence.
- Never replace useful technical documentation with generic filler.
- Never remove relevant documentation without a clear reason.
- Keep all setup commands accurate and executable.
- Avoid unnecessary full-file rewrites; update only relevant sections.

---

## 12. `ARCHITECTURE.md` and Technical Documentation

- `ARCHITECTURE.md` serves as the authoritative technical design specification for MarketPulse.
- All future implementation must remain consistent with the approved `ARCHITECTURE.md`.
- Update relevant documentation whenever implementation changes would otherwise render it inaccurate.
- Do not create unnecessary documentation files or duplicate the same information across multiple documents.

### Architecture Evolution & Project-Owner Approval Protocol

- `ARCHITECTURE.md` is a living specification, but architectural changes must remain deliberate and controlled.
- **Non-Breaking Syncs**: Clarifications or documentation updates that accurately reflect already-authorized implementation details may be applied within the task scope.
- **Material Architectural Changes**: Any change that alters system boundaries, core data models/collections, authentication/session/CSRF mechanisms, RBAC rules, scoring formulas, or introduces new infrastructure/services requires:
  1. **Stop** before implementing the architectural deviation.
  2. **Document** the proposed change, technical rationale, alternatives, and trade-offs.
  3. **Obtain explicit project-owner approval** before proceeding.
  4. **Update `ARCHITECTURE.md`** (including the Architecture Decision Register) once approved.

---

## 13. Dependency Management

Before proposing any new package:

1. Check whether an existing dependency (or built-in Node.js/browser API) already solves the problem.
2. Evaluate necessity, maintenance health, security posture, bundle/install size, and compatibility.
3. Avoid unnecessary or redundant packages.

### Dependency Rules

- **Never** install, upgrade, remove, or replace dependencies without explicit user authorization.
- **Never** introduce paid or externally hosted dependencies as mandatory requirements.

---

## 14. AI Integration Rules

AI features in MarketPulse are optional, modular extensions:

- **Provider-Independent**: Abstract AI behind a clean provider interface so local/free providers (or no provider) can be swapped without changing domain logic.
- **Graceful Degradation**: The core application must remain completely usable when no AI provider is configured.
- **Local / Zero-Cost First**: Prefer local or optional zero-cost development paths.
- **Server-Side Execution & Contracts**:
  - Define explicit tool/function schemas.
  - Execute all tools server-side after enforcing authentication, RBAC, and resource ownership checks.
  - Validate all inputs to and outputs from the model.
- **Reliability & Safety**:
  - Enforce timeouts and bounded retries on AI calls.
  - Add structured logging and observability (without logging secrets or sensitive data).
  - Defend against prompt injection and treat all model output as untrusted data.
  - **Never** allow model-generated queries to run arbitrarily against MongoDB.
  - **Never** assume a model's claim that an action succeeded means it actually succeeded—verify via server-side execution results.
- **No Premature Services**: Do not add a separate Python microservice without a genuine architectural requirement and explicit user approval.

---

## 15. Git and Project Hygiene

- Use clear, consistent, domain-meaningful filenames and folder structures.
- Maintain an accurate `.gitignore` (excluding `node_modules`, `.env*` except `.env.example`, build artifacts, logs, coverage, OS clutter).
- Never commit secrets, credentials, or local database dumps.
- Never leave behind stray generated files or unrelated edits.
- Document significant architectural decisions clearly.
- **Never** commit, push, amend history, rebase, or change branches without explicit user permission.

---

## 16. Task Execution Protocol & Mandatory Final Chat Report

### 16.1 Execution Protocol for Every Future Prompt

1. Read the current prompt carefully and identify the exact authorized scope.
2. Inspect relevant existing files, dependencies, and docs (`README.md`, `ARCHITECTURE.md`, `AGENTS.md`).
3. Understand existing implementation and identify any potential conflicts.
4. Ask the user before proceeding if the prompt is ambiguous or a decision could significantly affect architecture, data, security, or existing functionality.
5. Implement **only** the authorized task while preserving existing working functionality.
6. Update `README.md` and relevant documentation if implementation changes require it.
7. Run relevant checks, linters, and tests.
8. Review the final diff/files for correctness, quality, security, and unintended modifications.
9. Deliver the Mandatory Final Chat Report directly in chat.

### 16.2 Mandatory Final Chat Report

At the end of **every** task, provide a detailed report directly in your final chat response. **Do not create a separate implementation report file.**

Every report must include all 15 items below, stated with complete honesty and precision:

1. **Task number and objective**
2. **Summary of completed work**
3. **Files created and their purposes**
4. **Files modified and what changed**
5. **Architectural and technical decisions**
6. **Dependencies installed, removed, or changed**
7. **Commands executed**
8. **Tests and verification performed**
9. **Test results** using `PASS`, `FAIL`, `NOT RUN`, or `BLOCKED`
10. **Errors encountered and how they were resolved**
11. **Incomplete work**
12. **Known limitations or risks**
13. **Any README or documentation updates**
14. **Verification instructions for the user**
15. **Suggested next task**

Never claim completion of work that was not performed, and never claim a feature works merely because code was written.
