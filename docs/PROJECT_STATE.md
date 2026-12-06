# SkillSetu 2.0 — PROJECT_STATE

Date: 2026-12-06
Phase 0 accepted. Phase 1 passed local verification on Windows. Remote CI and branch protection are pending.

## Decisions
- Separate greenfield workspace; preserve legacy project and database. New isolated Compose project/volumes, web 3000, admin 5174, API 4100, AI 8100, PostgreSQL 5433, Redis 6380, storage 9100/9101.
- Next.js/TypeScript web, Vite/TypeScript staff app, Express/TypeScript API, FastAPI/Python AI. PostgreSQL/PostGIS, Redis/BullMQ, Socket.IO, private S3-compatible storage, provider adapters. Node 22/24, Python 3.13. No production service yet.
- Blue customer, darker orange #C2410C worker text for contrast, warm theme. Original logo retained byte-for-byte; no other photos or hotlinks. English/Hindi/Marathi baseline translation keys; Hinglish problem text planned.
- Visitor browsing/matches allowed; booking requires sign-in. First-party secure sessions, Argon2id, CSRF; mandatory staff TOTP and server-side permissions planned. No private staff data in preview.
- Booking statuses: Requested, Accepted, Declined, Scheduled, InProgress, Completed, Cancelled, Disputed, Closed. Verification: Draft, Submitted, UnderReview, AdditionalInformationRequired, Approved, Rejected. Separate tracking stages. Human verification decisions with reasons and audit. Versioned platform-calculated final bill, informational estimate, customer can dispute but not approve/set final price.
- No Aadhaar numbers, private encrypted evidence and short-lived access; never send documents/videos to external AI; consent-based active-booking location with expiry; one review per completed booking; advisory fraud signals only.
- Nine advisory AI modules and 300+ held-out labelled examples; top-1/top-3, urgency F1, abstention and latency. No measured v2 classification accuracy yet.
- Feature branches and small PRs; mandatory ci-gate. Change reporting but no quality-job skipping. Team A web/admin, B API/DB/infra, C AI. Shared contract reviews. Stop after each phase.

## Windows verification on 2026-12-06

| Check | Observed result |
| --- | --- |
| Repository and archive | Read the original README and all seven Phase 0 documents. Created local baseline commit `9a5bd54` on `main`, validated the ZIP paths and existing-file collisions, and imported the foundation on `feat/phase-1-repo-foundation`. The logo hash matches the Phase 0 inventory. |
| Local tooling | Git 2.49.0, Node 24.18.0, npm 11.16.0, Python 3.13.17, Docker Engine 29.8.2 and Compose v5.6.0. The Python install manager installed the requested interpreter. The desktop user's Git trusts this specific workspace path. |
| Installation | Generated `package-lock.json` and both AI requirement locks. Windows `npm ci` succeeded. All registry URLs in the npm lock use the public npm registry. The AI development environment installed the pinned requirements and passed `pip check`. |
| Source gates | `scripts/check-phase1.ps1` exited 0 on the revised checkout. ESLint, seven workspace type checks, four shared tests, one API HTTP test, and the Vite, Next.js and Express builds passed. Ruff and both Python HTTP tests passed. Python bytecode compilation also passed. |
| Dependency security | npm audit reported zero vulnerabilities. Updating FastAPI to 0.165.2 resolved Starlette 1.10.0, and the repeated pip-audit reported no known vulnerabilities in the locked runtime packages. The test client emitted an HTTPX deprecation warning. |
| Secrets | Local credentials are in an ignored, untracked `.env`. Gitleaks 8.24.2 scanned the staged foundation and Git history with redaction. The CI secret check uses the upstream GHCR image. |
| Data services | The v2 database and Redis use dedicated named volumes and loopback ports. A SQL query returned PostGIS 3.5 and Redis returned `PONG`. The database healthcheck now executes the PostGIS query over TCP after initialization. |
| Object storage | The MinIO server from the digest-pinned Chainguard build runs as UID 65532 with the existing v2 storage volume. Its liveness, readiness and console endpoints returned HTTP 200. A signed S3 ListBuckets request succeeded and an anonymous request returned HTTP 403. |
| Container startup | Built all five project images and started all seven Compose services with `--wait`. All were healthy and every published port was bound to loopback. Serial builds succeeded after the first host attempt exhausted the Windows paging file. |
| Application smoke tests | Web, API and AI returned their Phase 1 health payloads. The web homepage served the original logo through Next.js image optimization. The admin homepage, JavaScript asset and client-side route fallback loaded. Web, API and AI ran as UID 1000 and admin as UID 101. |
| Container security | Trivy 0.58.2 scanned the running web, API, admin, AI and storage images. Each returned zero HIGH or CRITICAL findings on December 6. The final images use the standalone Next.js output, production API dependencies, patched Alpine packages, unprivileged Nginx and the MinIO server without its optional client. PostgreSQL/PostGIS and Redis received functional checks only. |

## Gate status

The Windows source, dependency, image and Compose checks passed on `feat/phase-1-repo-foundation`. The local preview is running. No Git remote is configured, so the pull request, the hosted Node 22/24 CI matrix and verification of the required `ci-gate` branch protection remain pending. Phase 2 awaits explicit approval.

Historical Phase 0 results are in `docs/PROJECT_AUDIT.md`. The supplied archive's authoring-environment results are in `docs/PHASE_1_REPORT.md` and `docs/test-output/`.
