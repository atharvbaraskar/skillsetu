# Security threat model

STRIDE analysis of SkillSetu as built. Controls are described in docs/SECURITY.md. "Test" names the check that proves each control; "residual" is what remains.

## Assets
1. Personal data: names, e-mail, phone, addresses, bookings, chats, reviews, live location (24 hours).
2. Professional evidence: identity and certificate images, skill videos (encrypted).
3. Accounts and sessions, including staff accounts with authority over verification, suspension and payouts.
4. Integrity of decisions: verification, physical checks, disputes, suspensions, payouts, trust scores.
5. Payment state (Razorpay test mode) and the earnings ledger.
6. Secrets: database passwords, encryption keys, Razorpay test keys, the SMTP app password.

## Trust boundaries
- Browser ↔ Caddy (public internet, HTTPS);
- Caddy ↔ web, admin and API (private Compose network);
- API ↔ database, storage, ClamAV and the AI service (private network);
- Razorpay ↔ webhook (public, signed);
- API ↔ Gmail SMTP (outbound only).

## Threats and controls

| STRIDE | Threat | Control | Test | Residual |
|---|---|---|---|---|
| Spoofing | Stolen or guessed passwords | Argon2id hashes; sign-in limits per e-mail and IP; staff need TOTP with replay protection | identity.integration.ts | No SMS second factor for members (pilot decision) |
| Spoofing | Session theft | Random 256-bit tokens stored hashed; HTTP-only, `SameSite=Strict`, `Secure` on the public server; 8 h or 1 h lifetime; suspension deletes sessions | identity, staff-ops, public-deploy integration tests | XSS would still act within the page (mitigated by CSP) |
| Spoofing | Cross-site request forgery | Exact Origin check on every request; `X-SkillSetu-Request` and JSON required for changes; Strict cookies | identity.integration.ts | none known |
| Spoofing | Fake payment success from the browser | Server-made order; signature check plus fetching the payment from Razorpay; signed, idempotent webhook | payments.integration.ts (stand-in Razorpay) | Live test-mode run pending keys |
| Spoofing | Fake identity documents or videos | AI-01 and AI-02 advisory screening; human verifier; physical check for electrical work | analysis, video, staff-ops integration tests | Screening evaluated on synthetic data only |
| Tampering | SQL injection | Parameterised queries only; zod validation of every body and query | lint and review; integration tests | none known |
| Tampering | Changing another person's booking or evidence | Ownership checks on every member route (404 to non-parties); evidence links signed per person, 60 s | member-isolation (259 checks), onboarding integration | none known |
| Tampering | Staff exceeding their role | One permission matrix enforced on the API; console only mirrors it | permissions.integration.ts (312 checks) | A super admin can do everything (by design) |
| Tampering | Approving electrical skills without a check | Database trigger refuses confirmation without a passed visit | staff-ops.integration.ts | Owner-run maintenance scripts bypass it (not the app) |
| Tampering | Malicious uploads | Size, encoding, first-byte type check, quota, ClamAV scan, sandboxed download headers | upload-check.ts; worker-lifecycle spec | ClamAV signatures only catch known malware |
| Repudiation | Staff deny a decision | Every decision stored with who, when and why; read-only audit log view | staff-ops.integration.ts (audit section) | Sign-in events are not tamper-evident (no hash chain) |
| Info disclosure | Leaking personal data in logs | Request logs hold id, method, status and duration; errors by class and code only; secrets never printed | code review; SECURITY.md | Docker and host logs are not shipped anywhere |
| Info disclosure | Revealing that accounts or bookings exist | Generic answers for sign-up, reset and codes; 404 for others' bookings; suspension is revealed only after the right password | identity, member-isolation, staff-ops tests | Timing differences not measured |
| Info disclosure | Evidence exposure | AES-256-GCM before storage; storage not reachable from outside; no external AI calls | upload-check.ts (direct access 403) | A server compromise exposes keys and data together |
| Info disclosure | Contact details in chat | Phone, e-mail and UPI IDs masked before storage; staff read chats only in disputes (logged, shown to both sides) | chat.integration.ts | Masking is best effort (numbers written in words pass) |
| Info disclosure | Location tracking abuse | Shared only on the way to a job, with consent; points deleted after 24 h | tracking.integration.ts | The phone's own accuracy is trusted |
| Denial of service | Request floods | Per-account, per-IP and outside-route limits; proxy-aware; body size limits | public-deploy.integration.ts; perf.mjs | No upstream DDoS protection on the free host |
| Denial of service | AI service down or slow | Timeouts, manual fallback, screening retries | ai-outage.integration.ts | Screening waits until the AI service returns |
| Elevation of privilege | XSS leading to session actions | React escaping; CSP with no third-party scripts except Razorpay and no eval in production; JSON-LD escaped | sweep.spec.ts (no CSP violations on 142 pages) | `'unsafe-inline'` scripts allowed on the static web pages (documented decision) |
| Elevation of privilege | Vulnerable dependencies | npm audit and pip-audit in CI; dependency review on pull requests; gitleaks | CI | New advisories appear over time; keep CI green |

## Abuse cases specific to a marketplace
- **Fake demand and harassment:** urgent-booking bursts and repeated cancellations raise AI-04 signals for staff.
- **Review manipulation:** the review-pair rule. Trust uses only published reviews, with priors.
- **Overcharging:** extra work needs the customer's approval; the bill-outlier rule; disputes.
- **Location spoofing:** the impossible-jump rule.
- **Duplicate identities or reused footage:** AI-01 and AI-02 duplicate checks feed AI-04.

None of these act automatically; staff decide with a reason.
