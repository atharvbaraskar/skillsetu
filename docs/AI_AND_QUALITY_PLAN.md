# AI, quality and security plan
## AI stable contract
All responses: schema_version, model_version, advisory=true, abstained, confidence [0,1], reasons[], result (typed per module with score or label or explicit abstention), method (rule/ml/llm), request correlation ID. Failure/timeout must produce safe manual path, not invented recommendations. Provider redaction and bounded retries; no identity files/videos, exact addresses or phone numbers sent to third parties. Separate model versions from configurable ranking/pricing rules.

| Module | Deterministic baseline | Later measured upgrade / acceptance |
|---|---|---|
| Problem understanding | multilingual trade/symptom lexicon; ambiguity abstention, up to 2 questions | schema-validated LLM or multilingual classifier, offline eval |
| Matching | hard eligibility: approved, non-suspended, compatible, coverage, available; weighted normalized factors | configurable versioned weights, per-factor reasons, tie-break stable; cold-start neutral trust/rating |
| Trust | verified evidence/completion/reliability and shrunk review average | snapshots, fairness by new vs established workers, explainable no automatic sanctions |
| Documents | private MIME/size/resolution/blur/metadata/OCR sanity/duplicate hash | internal image analysis; flags never authenticity proof |
| Skill video | duration/resolution/audio presence | local quality scoring, no automatic approval |
| Fraud | bounded frequency/cancellation/review/price/location anomaly flags | evaluate precision/recall with synthetic scenarios, human adjudication |
| Estimate | category + past completed comparable job quantiles with minimum sample | calibrated ranges; informational only, no final bill control |
| Support | approved FAQ retrieval, abstain or create ticket | grounded retrieval with escalation |
| ETA | route distance and recent speed with bounded range | compare error vs baseline; demo clearly labelled |

Evaluation Phase 6: at least 300 unique authored problem descriptions across eight trades and four language groups; stratified frozen holdout, separate development cases, ambiguous/unknown and multi-trade examples, anonymized. Report top-1/top-3 trade accuracy, urgency macro-F1, abstention rate and latency p50/p95 on documented hardware; also conditional accuracy/coverage. No tuning on holdout, no claims before actual runs. Existing 50/50 is not this benchmark. Consent-gated correction logs, no personal data.

## STRIDE starter threat register
| Area | Risk | Mitigations and tests |
|---|---|---|
| Authentication / spoofing | stolen session, OTP guessing, staff impersonation | Argon2id, revocable session, rotation, CSRF, TOTP + recovery controls, throttling; login/role tests |
| Booking / tampering, repudiation | IDOR, double slots, replay, status bypass | ownership + role, transactions, exclusion/transition DB constraints, idempotency, history; concurrent tests |
| Verification / disclosure | forged evidence, malware, file leakage, decision denial | private quarantine/scan, short signed URLs, AES-backed storage, least privilege, human reason/audit; expired/wrong-user URL tests |
| Payment / spoofing, tampering | forged webhook, duplicate debit/refund | provider signature, verified amount/order, unique event, immutable ledger, test mode; replay tests |
| Location / disclosure | tracking outside active booking, room hijack | consent, scoped auth every message, TTL/revoke on end, throttle, no persistent history; cross-booking and completion tests |
| Public API / denial | abuse, scraping, costly LLM, upload bombs | size limits, Redis rate limits, timeouts, quotas and circuit breakers; load and negative tests |
| Staff / privilege escalation | role bypass, audit alteration | staff-only origin, mandatory MFA, explicit permissions, append-only audit, least privilege; role matrix tests |

Target OWASP ASVS L2 and WCAG 2.2 AA, not certification. Privacy/legal draft and retention rules need Indian counsel review (DPDP applicability, terms, cancellation/refunds, worker contract, payments/tax and grievance handling). No real identities in test fixtures. Phase 13 threat-model review, SAST, gitleaks, dependency/container scans, axe + manual keyboard/contrast/reduced motion, backup restore and data export/delete tests.

## Quality gates
Every phase: scope and acceptance tests, actual outputs, PR and ci-gate, update state, stop for confirmation. Integration PostgreSQL+PostGIS/Redis/object storage on CI; contract validation OpenAPI; Playwright customer/worker/staff with fake providers; k6 search/booking latency; accessibility. Target p95 search <400ms, LCP <2.5s mid-range mobile measured in representative environment (not asserted yet). CI gate always runs, checks required results, intentional change-detection skips explicit, failures/cancellations block. Staging E2E with real test-mode providers, restore rehearsal and launch checklist before production. No live payment or staff production approval until gates passed.
