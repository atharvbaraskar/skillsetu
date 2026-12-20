# SkillSetu

**A trust-first marketplace for skilled home-service professionals in Pune.** Customers describe a problem in English, Hindi, Marathi or Hinglish. They book a professional whose individual skills a person checked, follow the visit live, approve any extra work, and pay. Professionals apply with documents and a practical skill video, are verified skill by skill, and see their earnings, payouts and trust score. Staff run verification, support, fraud investigation, payouts and analytics from a separate console, and every decision is recorded with a reason.

Final-year B.E. project. All demonstration data is synthetic. Payments run in Razorpay test mode, and no real money moves.

## The five AI modules (all advisory: people decide)

| Module | What it does | Version |
|---|---|---|
| AI-01 | Screens identity and certificate images for tampering and duplicates (heat map, near-duplicates) | `doc-v1` |
| AI-02 | Checks that a skill video is usable and original, with a timeline and rubric for the verifier | `video-v2` |
| AI-03 | Turns a free-text problem into trades, skills, urgency and safety advice | `problem-lexicon-v2` |
| AI-04 | Explainable fraud signals: bursts, cancellations, bill outliers, review pairs, duplicates, location jumps | `fraud-rules-v1` |
| AI-05 | Trust score from recorded facts, and explainable ranking of eligible professionals | `trust-v1`, `match-v2` |

Architecture: docs/AI_ARCHITECTURE.md. Results: docs/AI_EVALUATION_REPORT.md. One card per module: docs/model-cards/.

## Stack

| Part | Technology | Folder |
|---|---|---|
| Web app (customers and professionals, installable PWA) | Next.js 16, React 19 | `apps/web` |
| Staff console | Vite + React | `apps/admin` |
| API | Express 5, zod, PostgreSQL 16 + PostGIS | `services/api` |
| AI service | Python 3.13, FastAPI | `services/ai` |
| Shared UI | design system, icons, API client, translations | `packages/ui` |
| Database | 23 migrations, all additive with data-keeping rollbacks | `infra/migrations` |
| Deployment | Docker Compose, Caddy, Oracle Always Free (ARM) | `compose.yaml`, `deploy/` |

## Run it locally (Windows)

Follow docs/SETUP_GUIDE.md: two scripts take a fresh clone to a running site, API, AI service and staff console. Then follow docs/DEMO_SCRIPT.md for demo accounts and the ten-minute demonstration.

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/setup-dev.ps1   # once
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/start-dev.ps1   # every day
```

Web http://127.0.0.1:3000/en · Staff http://127.0.0.1:5174 · API http://127.0.0.1:4100/api/v1/health · AI http://127.0.0.1:8100/health

## Tests

```powershell
npm run lint; npm run typecheck; npm test               # lint, types, unit tests
npx playwright test -c playwright.public.config.ts      # public pages
```

The API integration tests run in Git Bash with Docker: `bash scripts/integration.sh` (18 suites, including a route × role permission matrix). The full-stack browser specs, page sweep, performance and upload checks are listed in docs/SETUP_GUIDE.md. Measured results, with the exact commands, are in docs/TEST_REPORT.md.

## Documentation

| Topic | Document |
|---|---|
| Requirements and traceability | docs/MASTER_REQUIREMENTS.md, docs/SRS.md, docs/VISION_TRACEABILITY.md |
| Product design and decisions | docs/PRODUCT_BLUEPRINT.md, docs/ARCHITECTURE_DECISIONS.md |
| Diagrams (architecture, DFDs, sequences, state machines) | docs/DIAGRAMS.md |
| Database and API | docs/DATABASE_DOCUMENTATION.md (generated), docs/API_DOCUMENTATION.md (test-checked) |
| Algorithms | docs/TRUST_SCORE_ALGORITHM.md, docs/MATCHING_ALGORITHM.md |
| Security | docs/SECURITY.md, docs/SECURITY_THREAT_MODEL.md |
| Setup, demo and deployment | docs/SETUP_GUIDE.md, docs/DEMO_SCRIPT.md, docs/DEPLOYMENT_GUIDE.md, docs/HOSTING_OPTIONS.md |
| Status and limits | docs/PROJECT_STATE.md, docs/TEST_REPORT.md, docs/KNOWN_LIMITATIONS.md, docs/HANDOVER.md |

## Ground rules

- **People decide.** No AI result approves, rejects, suspends or penalises anyone. Every staff decision needs a reason and is in the audit log.
- **Privacy:**
  - ID documents and videos never go to an external AI service;
  - Aadhaar is not accepted;
  - evidence is encrypted;
  - live locations are deleted after 24 hours;
  - contact details are masked in chat.
- **Honesty:** synthetic data is labelled synthetic, AI outputs are labelled advisory, and only measured numbers are reported.
- **Secrets** stay in `.env` (git-ignored); never commit keys or real personal data.
