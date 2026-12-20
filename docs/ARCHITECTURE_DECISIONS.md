# Architecture decisions — proposed at Phase 0
This table describes the target architecture. The December 6 local verification record in docs/FOUNDATION_VERIFICATION.md identifies the parts already running.

| ADR | Decision and rationale | Trade-off / safeguard |
|---|---|---|
| 001 | Separate greenfield monorepo, npm workspaces with one root lockfile and TypeScript strict mode for JS ecosystem, Python typing for AI | npm ci reproduces the existing foundation from its committed lockfile. Keep legacy data and business code isolated. |
| 002 | Next.js for public/customer/worker SSR and SEO; PWA manifest and controlled service worker | Offline cache public assets only, never private/auth/booking responses |
| 003 | Vite React separate staff app/origin | Independent deployment; separate staff session audience, TOTP and RBAC required; hiding a URL is not security |
| 004 | Express REST /api/v1, Zod request/response boundaries, generated OpenAPI with contract tests | Shared TypeScript types generated from contract; AI uses versioned Pydantic contract, not shared TS runtime |
| 005 | PostgreSQL 16 + PostGIS, parameterized SQL via pg, versioned transactional SQL migrations | Spatial GiST indexes and constraints; DB migration history, rollback strategy and restore tests |
| 006 | Redis + BullMQ for rate limits, ephemeral state and background jobs, transactional outbox in PostgreSQL | At-least-once delivery; idempotent jobs, retry/dead-letter policy; Redis is not authoritative booking store |
| 007 | Socket.IO rooms + Redis adapter | Auth per connection/event and ownership, revocation, rate limits, TTL and disconnect; REST snapshot for reconnect |
| 008 | Private S3-compatible object storage, local MinIO candidate; quarantine/scanning, encryption and signed retrieval | Production provider must support required controls; no public evidence, no third-party AI evidence |
| 009 | First-party auth, Argon2id and server-side revocable opaque sessions in secure httpOnly SameSite cookies | CSRF tokens + origin checks; separate staff session; rotate on login/elevation, rate limits, no Firebase Auth. Dev loopback exception only for Secure flag, fail closed in prod |
| 010 | FastAPI/Pydantic AI, rules first, optional LLM/ML, adapters, bounded retries/timeouts | Local redaction, no secret/evidence data to LLM, abstention, no authority to approve or punish |
| 011 | Adapter boundaries for maps, SMS/email/push, payments, LLM and storage; fake providers only in local/test | Production fail-fast if fake configured; no live payment until verified keys and test-mode gates |
| 012 | Docker Compose local, GitHub Actions PR checks + staging/prod deployment approval | One always-reporting ci-gate with explicit skipped-job policy; real integration services on CI Linux runners; PowerShell instructions for Windows developers |
| 013 | CSS tokens/accessible React primitives, translation catalogs and locale formatting | WCAG 2.2 AA target, axe plus keyboard/manual checks; no fabricated reviews or claims |
| 014 | Structured logs (Pino candidate), OpenTelemetry-compatible tracing/metrics and request correlation | Minimize PII, retention and access restrictions, no passwords/tokens/evidence |

## Proposed C4 container view
```mermaid
flowchart LR
 C[Customer / visitor] --> W[Next.js web/PWA]
 P[Professional] --> W
 S[Staff] --> A[Vite staff console]
 W --> API[Express API /api/v1]
 A --> API
 API --> DB[(PostgreSQL + PostGIS)]
 API --> R[(Redis)]
 API --> O[(Private object storage)]
 API --> AI[FastAPI advisory service]
 API --> WS[Socket.IO gateway]
 WS --> R
 WS --> W
 API --> Q[BullMQ workers]
 Q --> DB
 Q --> R
 Q --> X[Provider adapters]
 AI --> L[Optional redacted-text LLM]
```
Browser must not directly access DB, Redis, AI, or unapproved evidence. AI cannot mutate booking, billing or verification state. Staff evidence is accessed through authorization + limited signed URL after scanning. Production domains/costs to be researched in Phase 14, not represented as verified quotes now.

## Local isolation verified on December 6
New root `C:\Users\Admin\Desktop\skillsetu_v2`; compose project `skillsetu_v2`; no fixed container names; dedicated DB `skillsetu_v2` and volume. Ports web 3000, admin 5174, API 4100, AI 8100, DB 5433, Redis 6380, storage 9100/9101. Bind dev ports to loopback; confirm availability before launch. Internal PostgreSQL port 5432, Redis 6379. Production HTTPS ingress only; DB, Redis, AI, storage private. Separate origins and CORS allow-list; cookie/CSRF deployment design tested in Phase 3.

## Presentation decisions, December 7

| Decision | Reason and consequence |
|---|---|
| Deliver mobile-first web interfaces and a separate staff app first (slides 4 and 10). | One team can deliver the three journeys against reusable APIs. Native clients remain a future consumer. |
| Keep first-party sessions and a geocoding/maps adapter (slide 10). | Session revocation and staff audience checks stay under platform control. A paid or self-hosted map provider can be chosen at deployment. |
| Prioritize all five research modules (slides 7 and 9). | Document screening and ranking receive separate experiments. Video requires temporal relevance evidence. All verification cases reach a human reviewer. |
| Use ESLint security rules and Ruff S rules for source scanning. | Both run on the build toolchain with blocking exit codes. Dependency audits and image scans cover distinct risks. |
| Use Playwright Chromium for component behavior. | Browser assertions cover native keyboard focus, motion preferences and connectivity changes. The isolated examples use the same React component and staff entry point as the applications. |

## Phase 3 first-party identity

Use PostgreSQL-backed opaque sessions for immediate revocation on password reset. Restrict each role entrance to its configured browser origin. Use pg for transactions, hash-wasm for portable Argon2id and otpauth for TOTP. Keep staff secrets encrypted and protect the migration credential separately. Provider credentials and deployment TLS remain environment inputs. See [Phase 3 identity](PHASE_3_AUTH.md).

## Phase 4 private evidence

Use the AWS SDK S3 client against private MinIO, a bucket-scoped service account and server-side authenticated encryption. Access grants bind a short-lived signature to a signed-in actor. A local ClamAV service keeps files inside the platform during scanning. PostgreSQL stores immutable submission snapshots and analysis jobs in one transaction so a storage or queue failure cannot silently confirm a skill. [Onboarding operations](PHASE_4_ONBOARDING.md)

## As built (Phases Q–J): decisions that replaced the Phase 0 proposals

| ADR | Decision | Replaces | Reason and consequence |
|---|---|---|---|
| 008 | Rate limits in a PostgreSQL `throttle` table (UNLOGGED since migration 023), per account and IP, with a per-IP ceiling | 006 (Redis) | One less service on an 8 GB laptop and a free server. Measured: 3.9 ms per update, p97.5 under 115 ms at 10 connections. Counters reset only if the database crashes. |
| 009 | Background work as timed, idempotent jobs inside the API process (dispatch timeouts, auto-confirm, trust refresh, evidence screening, fraud rules, location purge), with state and retries in PostgreSQL | 006 (BullMQ) | Same guarantees for one API process: idempotent, retried, visible in tables. Several API processes would need a queue or advisory locks (docs/KNOWN_LIMITATIONS.md). |
| 010 | Live updates over server-sent events from an in-process event hub, with REST snapshots and polling as fallback; chat polls every 10 s | 007 (Socket.IO + Redis) | One-way updates are enough for tracking. They work through Caddy without sticky sessions. |
| 011 | Redis stays in the local Compose file but is not used by the code; it is off on the public server | 006 | It can be removed later or adopted if the API is scaled out. |
| 012 | Staff permissions come from one matrix (`permissions.ts`), checked by a route × role test | 003 (RBAC) | The console only mirrors what the API enforces. |
| 013 | The AI service is internal only (private network) and called by the API with timeouts; the product degrades to manual choices when it is down | 004 | No browser or third party talks to it; documents never leave the server. |
| 014 | Public deployment: one ARM machine (Oracle Always Free) with Docker Compose; only Caddy (HTTPS) is exposed; the API is served under `/api` on the site and staff addresses | 002, 003 | Free, data in India, first-party cookies with no CORS. See docs/DEPLOYMENT_GUIDE.md and docs/HOSTING_OPTIONS.md. |
| 015 | The OpenAPI file (`infra/openapi.yaml`, Phase 4) is not maintained. docs/API_DOCUMENTATION.md plus a test that fails on any undocumented route are the contract record. | 004 (generated OpenAPI) | Kept honest with less tooling. Generating OpenAPI from the zod schemas is future work. |
