# Diagrams

Mermaid diagrams of SkillSetu as built (GitHub renders them). The two state machines match the database triggers `marketplace.booking_transition` and `onboarding.transition`. The full ER diagram of every foreign key is generated in docs/DATABASE_DOCUMENTATION.md; the one below shows the core.

## 1. System architecture

```mermaid
flowchart LR
  subgraph Users
    C["Customer / professional browser (web app, installable PWA)"]
    S["Staff browser (staff console)"]
  end
  subgraph Server["One server (Docker Compose)"]
    CADDY["Caddy: HTTPS, routing, console headers"]
    WEB["Web: Next.js, prerendered pages"]
    ADM["Staff console: static Vite build (nginx)"]
    API["API: Express 5 (Node)"]
    AI["AI service: FastAPI (Python)"]
    DB[("PostgreSQL 16 + PostGIS")]
    OBJ[("Private object storage (MinIO), encrypted files")]
    AV["ClamAV virus scanner"]
    BK["Daily backup (pg_dump)"]
  end
  RZP["Razorpay (test mode)"]
  SMTP["Gmail SMTP (e-mail codes)"]
  OSM["OpenStreetMap tiles"]
  C -->|HTTPS| CADDY
  S -->|HTTPS| CADDY
  CADDY -->|"/"| WEB
  CADDY -->|"/ (staff address)"| ADM
  CADDY -->|"/api"| API
  API --> DB
  API --> OBJ
  API --> AV
  API -->|"private network"| AI
  API --> SMTP
  API <--> RZP
  C --> RZP
  C --> OSM
  BK --> DB
```

## 2. Component architecture

```mermaid
flowchart TB
  subgraph Web["apps/web (Next.js)"]
    W1["Public pages and help centre (en/hi/mr)"]
    W2["Find: AI-03 card, matches, booking modal, voice input"]
    W3["Bookings: bill, pay, receipt, tracking, chat, reviews"]
    W4["Professional: jobs, availability, earnings, payouts, trust, application"]
  end
  subgraph Admin["apps/admin (staff console)"]
    A1["Verification + physical checks"]
    A2["Bookings, support, reports, fraud"]
    A3["People, payouts, analytics, catalogue, audit log"]
  end
  subgraph Api["services/api"]
    I["identity: sessions, origin check, rate limits"]
    P["permissions: staff matrix"]
    O["onboarding + verification"]
    M["marketplace: catalogue, booking lifecycle"]
    D["dispatch + availability + policies (timed jobs)"]
    T["trust + matching (AI-05)"]
    F["fraud (AI-04)"]
    PAY["payments, receipts, payouts"]
    TR["tracking (SSE) + chat + tickets + help bot"]
    SO["staff-ops: people, visits, analytics, audit"]
    AN["analysis worker (AI-01/AI-02 jobs)"]
  end
  subgraph Ai["services/ai"]
    X1["problem.py (AI-03)"]
    X2["documents.py (AI-01)"]
    X3["video.py (AI-02)"]
    X4["llm.py (optional local model)"]
  end
  Web --> I
  Admin --> I
  I --> P
  I --> O & M & D & T & F & PAY & TR & SO
  M --> X1
  AN --> X2 & X3
  O --> AN
```

## 3. Use cases

```mermaid
flowchart LR
  Cu(["Customer"])
  Pr(["Professional"])
  Ve(["Verifier"])
  Su(["Support"])
  Fi(["Finance"])
  SA(["Super admin"])
  Cu --> U1["Describe a problem and get trades (AI-03)"]
  Cu --> U2["See ranked, explained matches (AI-05)"]
  Cu --> U3["Book, reschedule, cancel"]
  Cu --> U4["Approve extra work, pay, get a receipt"]
  Cu --> U5["Track arrival, chat, review, dispute, SOS"]
  Pr --> U6["Apply with evidence and skill videos"]
  Pr --> U7["Set area, hours, go online"]
  Pr --> U8["Accept, start with code, complete"]
  Pr --> U9["See earnings, payouts and trust"]
  Ve --> U10["Review cases with AI-01/AI-02 findings"]
  Ve --> U11["Schedule and record physical checks"]
  Su --> U12["Resolve disputes, answer tickets, handle reports"]
  Su --> U13["Suspend or reactivate with a reason"]
  Fi --> U14["Prepare and record payouts"]
  SA --> U15["Catalogue, localities, settings, audit log, analytics"]
  Ve & Su --> U16["Investigate fraud signals (AI-04)"]
```

## 4. Class diagram (domain)

```mermaid
classDiagram
  class Account { id; role; displayName; email; phone; enabled }
  class Case { owner; status; revision; version }
  class Claim { skill; outcome }
  class Evidence { id; kind; mime; skill; idType }
  class Finding { modelVersion; label; flagged; advisory }
  class SiteVisit { scheduledFor; place; status; outcome }
  class ProProfile { locality; radiusKm; visitFee; online }
  class Booking { ref; status; slotStart; paymentStatus; platformFee }
  class BillItem { kind; label; quantity; unitPaise; approval }
  class Offer { round; status; expiresAt }
  class Review { rating; tags; comment }
  class Payment { orderId; paymentId; amountPaise; status }
  class Receipt { number; snapshot }
  class LedgerEntry { kind; amountPaise; settlement }
  class Payout { ref; status; amountPaise; reference; reason }
  class TrustSnapshot { version; score; factors; cause }
  class FraudSignal { rule; severity; status }
  Account "1" --> "0..1" Case : applies
  Case "1" --> "*" Claim
  Case "1" --> "*" Evidence
  Evidence "1" --> "*" Finding
  Case "1" --> "*" SiteVisit
  Account "1" --> "0..1" ProProfile
  Account "1" --> "*" Booking : customer
  Account "1" --> "*" Booking : professional
  Booking "1" --> "*" BillItem
  Booking "1" --> "*" Offer
  Booking "1" --> "0..1" Review
  Booking "1" --> "*" Payment
  Booking "1" --> "0..1" Receipt
  Booking "1" --> "*" LedgerEntry
  Payout "1" --> "*" LedgerEntry
  Account "1" --> "*" TrustSnapshot
  Account "1" --> "*" FraudSignal : subject
```

## 5. ER diagram (core tables)

```mermaid
erDiagram
  ACCOUNTS ||--o| CASES : "owner"
  CASES ||--|{ SUBMISSIONS : "revision"
  SUBMISSIONS ||--|{ CLAIMS : "skills"
  CASES ||--o{ EVIDENCE : "files"
  EVIDENCE ||--o{ FINDINGS : "AI-01/02"
  SUBMISSIONS ||--o{ SITE_VISITS : "physical check"
  ACCOUNTS ||--o| PRO_PROFILES : "professional"
  LOCALITIES ||--o{ PRO_PROFILES : "base"
  ACCOUNTS ||--o{ BOOKINGS : "customer / professional"
  BOOKINGS ||--|{ BILL_ITEMS : "bill"
  BOOKINGS ||--o{ OFFERS : "dispatch"
  BOOKINGS ||--o{ BOOKING_EVENTS : "history"
  BOOKINGS ||--o| REVIEWS : "rating"
  BOOKINGS ||--o{ PAYMENTS : "Razorpay"
  BOOKINGS ||--o| RECEIPTS : "number"
  BOOKINGS ||--o{ EARNINGS_LEDGER : "job"
  PAYOUTS ||--o{ EARNINGS_LEDGER : "paid in"
  ACCOUNTS ||--o{ TRUST_SNAPSHOTS : "trust-v1"
  ACCOUNTS ||--o{ FRAUD_SIGNALS : "subject"
  FRAUD_SIGNALS ||--o{ FRAUD_ACTIONS : "staff actions"
  ACCOUNTS ||--o{ ACCOUNT_ACTIONS : "suspend / reactivate"
```

## 6. Data-flow diagram, level 0 (context)

```mermaid
flowchart LR
  Cu["Customer"] -->|"problem, booking, payment, review"| SYS(("SkillSetu"))
  SYS -->|"matches, status, receipt, notices"| Cu
  Pr["Professional"] -->|"application, evidence, job updates, location"| SYS
  SYS -->|"offers, decisions, earnings"| Pr
  St["Staff"] -->|"decisions with reasons"| SYS
  SYS -->|"queues, findings, analytics, audit"| St
  SYS -->|"order, verification"| RZ["Razorpay (test)"]
  RZ -->|"signed webhook"| SYS
  SYS -->|"e-mail codes"| ML["Gmail SMTP"]
```

## 7. Data-flow diagram, level 1

```mermaid
flowchart TB
  Cu["Customer"] --> P1["1. Interpret problem (AI-03)"]
  P1 --> P2["2. Match and rank (AI-05)"]
  P2 --> P3["3. Book and dispatch offers"]
  Pr["Professional"] --> P4["4. Onboard and submit evidence"]
  P4 --> P5["5. Screen evidence (AI-01/AI-02)"]
  P5 --> P6["6. Human verification + physical check"]
  P6 --> DS1[("Confirmed skills")]
  DS1 --> P2
  P3 --> P7["7. Job lifecycle: accept, track, start, extras, complete"]
  P7 --> P8["8. Pay, receipt, earnings ledger, payouts"]
  P7 --> P9["9. Reviews, disputes, reports"]
  P9 --> P10["10. Trust score (AI-05)"]
  P10 --> P2
  P7 & P8 & P9 --> P11["11. Fraud rules (AI-04)"]
  P11 --> St["Staff queue"]
  P3 & P7 & P8 --> DS2[("Bookings, events, ledger")]
```

## 8. Booking sequence

```mermaid
sequenceDiagram
  actor Cu as Customer
  participant W as Web
  participant A as API
  participant DB as Database
  actor Pr as Professional
  Cu->>W: choose a one-hour window
  W->>A: POST /market/holds
  A->>DB: hold the slot for 10 minutes
  Cu->>W: confirm booking
  W->>A: POST /market/bookings (idempotency key)
  A->>DB: booking Requested, offer to best match (10 or 30 min)
  Pr->>A: POST /pro/bookings/:id/accept
  A->>DB: Accepted, start code issued
  Pr->>A: on-the-way, arrived
  Pr->>A: start with the customer's code
  A->>DB: InProgress
  Pr->>A: items (extra work) and complete
  Cu->>A: approve or decline extra work
  A->>DB: Completed, auto-confirm after 24 h if silent
  Cu->>A: pay (cash or online), then review
  A->>DB: Closed, ledger row, trust refresh
```

## 9. Verification sequence

```mermaid
sequenceDiagram
  actor Pr as Professional
  participant A as API
  participant Q as Analysis worker
  actor V as Verifier
  Pr->>A: draft profile, upload files (scanned, encrypted)
  Pr->>A: submit with consent
  A->>Q: queue identity, certificate and video jobs
  Q-->>A: advisory findings (AI-01, AI-02)
  V->>A: open case (suspicious cases first)
  V->>A: Start review
  opt trade needs a physical check
    V->>A: schedule visit, record Passed or Failed with notes
  end
  V->>A: Approve or Reject per skill, with reasons
  A->>A: database refuses approval without a passed visit where required
  A-->>Pr: decision and reasons shown on the application
```

## 10. AI evidence-processing sequence

```mermaid
sequenceDiagram
  participant A as API worker
  participant DB as Database
  participant S as Object storage
  participant AI as AI service
  A->>DB: claim next pending job
  A->>S: read encrypted file
  A->>A: decrypt in memory
  A->>AI: POST /v1/documents/analyze or /v1/videos/analyze
  alt AI answers
    AI-->>A: label, reasons, scores, signature
    A->>DB: finding (advisory), signature, mark job done
    A->>AI: compare signature with other submitted evidence
    AI-->>A: near-duplicates
    A->>DB: duplicate flags feed AI-04 signals
  else AI down or slow
    A->>DB: retry later with a growing delay, then Failed (never Passed)
  end
```

## 11. Customer matching sequence

```mermaid
sequenceDiagram
  actor Cu as Customer
  participant W as Web
  participant A as API
  participant AI as AI service
  participant DB as Database
  Cu->>W: describe the problem (typed or spoken)
  W->>A: POST /market/interpret
  A->>AI: POST /v1/classify (5 s timeout)
  alt AI answers
    AI-->>A: trade, skills, urgency, safety advice
    A->>DB: keyed digest and result only
    A-->>W: three trade choices with advice
  else AI unavailable
    A-->>W: available false, manual trade list
  end
  Cu->>W: confirm or change the trade
  W->>A: GET /market/professionals or POST /market/match
  A->>DB: eligible professionals (confirmed skill, available, in radius)
  A->>A: match-v2 score with trust-v1 and reasons
  A-->>W: ranked list with reasons
```

## 12. Payment sequence (Razorpay test mode)

```mermaid
sequenceDiagram
  actor Cu as Customer
  participant W as Web
  participant A as API
  participant R as Razorpay
  Cu->>W: Pay online
  W->>A: POST /bookings/:id/pay/order
  A->>A: amount = approved lines + platform fee
  A->>R: create order
  R-->>A: order id
  A-->>W: order id, key id (test)
  W->>R: Checkout
  R-->>W: payment id, signature
  W->>A: POST /bookings/:id/pay/verify
  A->>A: check HMAC signature
  A->>R: fetch payment (order, amount, INR), capture if authorised
  A->>A: settle once (row lock), close booking, ledger row
  R->>A: webhook (signed, event id) settles the same way if needed
  A-->>W: Paid, receipt available
```

## 13. Tracking sequence

```mermaid
sequenceDiagram
  actor Pr as Professional
  participant A as API
  participant DB as Database
  actor Cu as Customer
  Pr->>A: On my way (consent to share location)
  loop while on the way and the page is open
    Pr->>A: POST /pro/bookings/:id/location
    A->>DB: store point (deleted after 24 h)
    A-->>Cu: server-sent event: stage, position, ETA
  end
  Pr->>A: Arrived
  A-->>Cu: arrived, sharing stops
```

## 14. Booking state machine

```mermaid
stateDiagram-v2
  [*] --> Requested
  Requested --> Accepted: professional accepts
  Requested --> Declined
  Requested --> Unassigned: no one accepted in time
  Requested --> Cancelled: customer cancels
  Unassigned --> Requested: search again
  Unassigned --> Cancelled
  Accepted --> InProgress: start code verified
  Accepted --> Requested: professional cancels or is suspended (re-offered)
  Accepted --> Unassigned: professional did not arrive
  Accepted --> Cancelled: customer cancels (visit charge after On my way)
  InProgress --> Completed
  Completed --> Closed: paid
  Completed --> PaymentDue: auto-confirmed after 24 h
  Completed --> Disputed
  PaymentDue --> Closed: paid
  PaymentDue --> Disputed
  Disputed --> Closed: staff resolve with a reason
  Closed --> [*]
  Cancelled --> [*]
  Declined --> [*]
```

## 15. Professional verification state machine

```mermaid
stateDiagram-v2
  [*] --> Draft
  Draft --> Submitted: professional submits with consent
  Submitted --> UnderReview: verifier starts review
  UnderReview --> AdditionalInformationRequired: verifier asks, with a reason
  AdditionalInformationRequired --> Submitted: professional adds evidence
  UnderReview --> Approved: per-skill decisions with reasons (passed physical check where required)
  UnderReview --> Rejected: reason recorded
  Approved --> Approved: skill revoked with a reason
  Approved --> [*]
  Rejected --> [*]
```
