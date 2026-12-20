# Software requirements specification (traceable)

Each requirement comes from docs/MASTER_REQUIREMENTS.md (section numbers in brackets). Each row names where it is implemented and the test that is evidence for it.

**Status:**
- **Met**: implemented and tested;
- **Partial**: implemented with a stated gap;
- **Not met**;
- **Future**: section 27 scope.

Measured numbers are in docs/TEST_REPORT.md and docs/AI_EVALUATION_REPORT.md. The feature-level map is docs/VISION_TRACEABILITY.md.

Test paths are abbreviated: `it:` means `services/api/test/*.integration.ts`, `unit:` means `services/api/test/*.test.ts` or `tests/*.test.ts`, `e2e:` means `tests/e2e/*.spec.ts`, `pub:` means `tests/public/public.spec.ts`, `ai:` means `services/ai/tests`.

## 1. Product scope and users [3–4]
| ID | Requirement | Implementation | Evidence | Status |
|---|---|---|---|---|
| SRS-01 | Three applications: customer website, professional website, separate staff console | `apps/web` (customer and professional areas), `apps/admin` | e2e: navigation, staff-console, sweep | Met |
| SRS-02 | Pune pilot with localities and the main trades | 26 localities and 8 trades in the catalogue, editable by staff | it: catalogue, staff-ops | Met |

## 2. Public website [6]
| ID | Requirement | Implementation | Evidence | Status |
|---|---|---|---|---|
| SRS-03 | Multilingual public site (English, Hindi, Marathi): home, services, how it works, trust, coverage, help, legal | `apps/web/app/[locale]` | pub: (5 tests); e2e: sweep (116 public pages) | Met; legal pages are unreviewed drafts |
| SRS-04 | Locality and locality × trade pages | `/[locale]/pune/...` (702 pages) | pub: sitemap test | Met |
| SRS-05 | Accessible, mobile-first, fast | axe on every page template, 390 px layouts; prerendered pages | e2e: sweep, a11y-signed-in | Met (automated checks only) |

## 3. Authentication and user management [7]
| ID | Requirement | Implementation | Evidence | Status |
|---|---|---|---|---|
| SRS-06 | Registration with e-mail and phone verification by code, sign-in, sign-out, forgotten password | `identity.ts`, `auth-page.tsx` | it: identity, public-deploy; e2e: otp | Partial: no SMS provider, so the public pilot verifies e-mail only and marks phones not verified |
| SRS-07 | Sessions expire and can be revoked; profile management; consent recorded | `sessions`, `consent_logs`, `/me` | it: identity | Met |
| SRS-08 | Separate staff sign-in, no public staff registration, mandatory 2FA | staff origin, TOTP with replay protection, `staff.mjs` provisioning | it: identity | Met |
| SRS-09 | Staff roles (super admin, verifier, support, finance) enforced on the backend | `permissions.ts` | it: permissions (312 checks) | Met |
| SRS-10 | Login throttling and audit logging | rate limits; `auth_audit`; audit log view | it: identity, staff-ops | Met |
| SRS-11 | Account status management (suspend and reactivate with a reason) | `staff-ops.ts`, migration 022 | it: staff-ops; e2e: staff-console | Met |

## 4. Professional onboarding and verification [8]
| ID | Requirement | Implementation | Evidence | Status |
|---|---|---|---|---|
| SRS-12 | Profile, trades, skills, area, radius, experience, hours | onboarding draft; `pro/profile`, `pro/availability` | it: onboarding; unit: availability | Met |
| SRS-13 | Identity and certificate upload (Aadhaar refused) with private, encrypted, virus-scanned storage | `onboarding.ts`, `evidence.ts` | it: onboarding; `scripts/upload-check.ts`; e2e: worker-lifecycle | Met |
| SRS-14 | Safe practical skill demonstration video per skill | per-skill instructions; video upload | e2e: worker-lifecycle | Met |
| SRS-15 | AI-assisted screening, advisory only | analysis worker, AI-01 and AI-02 | it: analysis, video | Met |
| SRS-16 | Human decisions per skill (approve, reject, request information, confirm, revoke) with reasons | `verification.decide` | it: onboarding, staff-ops | Met |
| SRS-17 | Verification statuses Draft, Submitted, UnderReview, AdditionalInformationRequired, Approved, Rejected | `onboarding.transition` trigger | it: onboarding | Met |
| SRS-18 | Physical verification where the trade requires it (FR-14/15) | site visits; database guard | it: staff-ops; e2e: staff-console | Met |
| SRS-19 | Public verification profile: identity badge, confirmed skills, reviews, trust breakdown | professional and trust pages | it: trust; e2e: trust | Met |

## 5. The five AI modules [9–10]
| ID | Requirement | Implementation | Evidence | Status |
|---|---|---|---|---|
| SRS-20 | AI-01 document authenticity screening | `documents.py` `doc-v1`; card AI-01 | ai: tests; synthetic blind set run once | Partial: synthetic evaluation only |
| SRS-21 | AI-02 skill-video review assistant | `video.py` `video-v2`; card AI-02 | ai: tests; two blind sets run once | Partial: synthetic only; tools not identified |
| SRS-22 | AI-03 problem-to-trade matching in four language forms with urgency and safety | `problem.py` `problem-lexicon-v2`; card AI-03 | 312-case blind set: top-1 0.867 | Partial: developer-written set; urgency misses some emergencies |
| SRS-23 | AI-04 fraud and anomaly detection, advisory | `fraud.ts` `fraud-rules-v1`; card AI-04 | it: fraud; e2e: fraud | Met (rules; no learned model without real data) |
| SRS-24 | AI-05 trust score and intelligent ranking, explainable | `trust.ts`, `matching.ts`; card AI-05 | it: trust; ranking evaluation | Met (uncalibrated heuristics) |
| SRS-25 | Versioned outputs, no automatic decisions about people, human review | method versions stored; staff decide with reasons | all AI tests; audit log | Met |
| SRS-26 | Timeouts and manual fallback when the AI service fails | timed clients; manual trade list; retries | it: ai-outage; e2e: ai-outage | Met |

## 6. Customer journey [11]
| ID | Requirement | Implementation | Evidence | Status |
|---|---|---|---|---|
| SRS-27 | Describe a problem (typed or spoken) and get trades | Find page, voice input | e2e: find-ai, chat-help | Met (browser speech; no accuracy claimed) |
| SRS-28 | Ranked, explained matches; choose or book best match | `match`, `professionals` | e2e: booking-flow | Met |
| SRS-29 | Saved addresses, notifications, bookings dashboard | profile, bell, bookings page | e2e: customer-profile, notifications | Met |

## 7. Professional dashboard [12]
| ID | Requirement | Implementation | Evidence | Status |
|---|---|---|---|---|
| SRS-30 | Offers and jobs with accept, decline, start code, extra work and completion | `/pro/bookings/:id/:action` | e2e: booking-flow, policies, worker-lifecycle | Met |
| SRS-31 | Online toggle, weekly hours, daily cap, time off | `pro/availability`, `pro/online` | unit: availability; it: dispatch | Met |
| SRS-32 | Earnings, job history, payouts, trust breakdown | `pro/earnings`, `pro/history`, `pro/payouts`, `pro/trust` | it: tracking, payments, trust | Met |

## 8. Staff console [13]
| ID | Requirement | Implementation | Evidence | Status |
|---|---|---|---|---|
| SRS-33 | Verification workspace with AI findings, heat map, video review | `Verification.tsx`, `VideoReview.tsx` | e2e: video-review, worker-lifecycle | Met |
| SRS-34 | Fraud investigation workspace | `Fraud.tsx` | e2e: fraud | Met |
| SRS-35 | Platform operations: bookings, disputes, support, reports, people, catalogue, payouts | console pages | e2e: staff-console, payments, catalogue | Met |
| SRS-36 | AI monitoring and analytics from real data | `Analytics.tsx`, `/staff/analytics` | it: staff-ops | Met |
| SRS-37 | Audit-log viewer | `Audit.tsx`, `marketplace.audit_log` | it: staff-ops; e2e: staff-console | Met |

## 9. Booking engine [14]
| ID | Requirement | Implementation | Evidence | Status |
|---|---|---|---|---|
| SRS-38 | Booking states with authorised transitions enforced in the database | `booking_transition` trigger | it: policies, dispatch | Met (Accepted serves as "Scheduled") |
| SRS-39 | Idempotent creation, slot holds, double-booking prevention | idempotency key; holds; unique constraint | it: dispatch | Met |
| SRS-40 | Acceptance timeout, decline handling, re-offer, unassigned state | `dispatch.ts` | it: dispatch | Met |
| SRS-41 | Cancellation rules, rescheduling, no-show, lateness, auto-confirm, rework | `policies.ts`, `marketplace.ts` | it: policies; e2e: policies, booking-care | Met |
| SRS-42 | Booking history | `booking_events`, shown in three languages | unit: booking-events | Met |

## 10. Tracking and ETA [15]
| ID | Requirement | Implementation | Evidence | Status |
|---|---|---|---|---|
| SRS-43 | Trip stages, map, ETA, last update, connection state | `tracking.ts`, `live-tracking.tsx` (SSE, OpenStreetMap) | it: tracking; e2e: tracking | Partial: location only while the professional's page is open |
| SRS-44 | Consent, limited to the active booking and its parties, stops at arrival, 24-hour deletion | consent prompt; purge job | it: tracking | Met |

## 11. Pricing, billing and payments [16]
| ID | Requirement | Implementation | Evidence | Status |
|---|---|---|---|---|
| SRS-45 | Itemised final bill; extra work only with customer approval | `bill_items` approvals | e2e: booking-flow | Met |
| SRS-46 | Server-created orders, signature verification, verified webhooks, idempotent processing | `payments.ts` | it: payments (stand-in Razorpay) | Partial: live test-key run pending |
| SRS-47 | Payment status reconciliation | open orders are reused; webhook settles late payments | it: payments | Partial: no periodic reconciliation job |
| SRS-48 | Refund records | a second payment is recorded for support to refund | it: payments | Partial: refunds are not processed or tracked |
| SRS-49 | Receipts and invoices | receipt PDF (not a tax invoice) | it: payments; e2e: payments | Met |
| SRS-50 | Professional earnings and payout ledger | `earnings_ledger` trigger, payouts with reasons | it: payments | Met (no real money moves) |

## 12. Reviews, complaints and safety [17]
| ID | Requirement | Implementation | Evidence | Status |
|---|---|---|---|---|
| SRS-51 | Reviews only for the customer's own closed bookings, one per booking, enforced in the database and API | unique booking key; API checks | it: policies | Met |
| SRS-52 | No invented reviews; protection against suspicious reviews | only real reviews; review-pair rule | it: fraud | Met |
| SRS-53 | Complaints, disputes, safety reports (SOS with 112), staff investigation, recorded resolution | reports, disputes, tickets | it: tickets, policies | Met |
| SRS-54 | Report or block a user | report a problem on a booking; staff suspension | it: staff-ops | Partial: no self-service block between users |

## 13. Data, API and security [18, 19, 21]
| ID | Requirement | Implementation | Evidence | Status |
|---|---|---|---|---|
| SRS-55 | Normalised schema with integrity constraints and migrations that keep data | 23 migrations; docs/DATABASE_DOCUMENTATION.md | it: every suite checks rollback | Met |
| SRS-56 | Versioned REST API with validation | `/api/v1`, zod; docs/API_DOCUMENTATION.md | unit: api-doc | Met |
| SRS-57 | Security: origin checks, CSRF header, CSP, rate limits, upload checks, no PII in logs | docs/SECURITY.md | it: member-isolation, public-deploy; e2e: sweep | Met |
| SRS-58 | Privacy: no external AI for documents, masked contacts, location deletion, keyed digests | design throughout | it: chat, tracking, analysis | Met |
| SRS-59 | Responsible AI: advisory labels, human decisions, honest evaluation | model cards, AI architecture | AI evaluation report | Met |

## 14. Quality and delivery [20, 22–26]
| ID | Requirement | Implementation | Evidence | Status |
|---|---|---|---|---|
| SRS-60 | Production-quality UI: every state designed, confirmations, toasts | shared kit | e2e: all specs | Met |
| SRS-61 | Automated tests and CI | unit, integration (18 suites), e2e; CI with audits and gitleaks | docs/TEST_REPORT.md | Met |
| SRS-62 | Performance: p95 under 300 ms for matching and bookings | migration 023 | `scripts/perf.mjs` (p97.5 ≤ 112 ms) | Met |
| SRS-63 | Installable PWA with offline page | manifest, service worker | e2e: pwa | Met |
| SRS-64 | Deployment | `deploy/`, docs/DEPLOYMENT_GUIDE.md | CI: deploy-check | Partial: prepared, not yet deployed |
| SRS-65 | Documentation set, diagrams, model cards, ten-minute demo | docs/ (this set) | — | Met |
| SRS-66 | Future scope: regional voice, offline sync, worker development, more trades | not built | — | Future |
