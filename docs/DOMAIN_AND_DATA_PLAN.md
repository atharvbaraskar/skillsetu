# Domain and data plan — proposed
## Booking status policy
Exactly the required nine statuses. Travel is independent and does not grant authority to mutate status.
```mermaid
stateDiagram-v2
 [*] --> Requested
 Requested --> Accepted: assigned worker accepts
 Requested --> Declined: declines or response expires
 Requested --> Cancelled: customer cancels
 Accepted --> Scheduled: reserve valid slot
 Accepted --> Cancelled: permitted cancellation
 Scheduled --> InProgress: worker starts after arrival code
 Scheduled --> Cancelled: permitted cancellation
 InProgress --> Completed: worker submits work and bill generated atomically
 Completed --> Disputed: customer opens dispute
 Completed --> Closed: settlement and dispute window ended
 Disputed --> Closed: staff resolution and financial settlement
 Declined --> [*]
 Cancelled --> [*]
 Closed --> [*]
```
Proposed: declines/timeouts terminal for an individual booking; dispatch creates a new linked attempt only with customer opt-in to next offer (no surprise reassignment). Dispute before work completion handled as support/safety ticket, not fictitious completed booking. Exceptional cancellation while in progress requires staff review and documented compensation policy; exact cancellation/refund windows decided with business owner before implementation. Separate stage events `Accepted`, `OnTheWay`, `Arrived`, `WorkStarted`, `Completed`, scoped to active booking. Realtime location ends at completion/cancellation; no location history by default. Worker consent can be revoked. Idempotent event keys and transaction/row locks plus DB transition guard, actor permission checks and immutable history. Slot exclusion constraint for overlapping active intervals; store UTC with IST display.

## Verification state policy
```mermaid
stateDiagram-v2
 [*] --> Draft
 Draft --> Submitted: professional submits
 Submitted --> UnderReview: verifier claims
 UnderReview --> AdditionalInformationRequired: reason required
 AdditionalInformationRequired --> Submitted: resubmit
 UnderReview --> Approved: human decision
 UnderReview --> Rejected: human decision
 Rejected --> Draft: new application version
 Approved --> UnderReview: documented reverification
```
Decision reason and evidence version are mandatory. Suspension is a separate account flag with reason and audit; not an AI decision. Review/reverification rules may temporarily remove eligibility. Never store Aadhaar numbers; masked copies only after validation and redaction if accepted by policy.

## Billing and payments
Completion records validated work item quantities, applicable approved price-rule version and amounts in integer paise. Pricing rules are versioned, effective-dated and finance-admin configurable. No fixed invented production fees. Save immutable bill + item snapshots + calculation provenance in transaction, unique booking bill; corrections by auditable adjustment/credit notes, not silent mutation. Customer sees estimate as informational and final bill as itemized, can dispute, never sets/approves final price. Payment and refund states separate from booking; provider-signed webhook verification, unique event/order/idempotency keys, ledger reconciliation and test mode first. Closure requires resolution/settlement policy. Exact taxes, cancellation policy, fees and payout handling require owner/legal/finance review.

## Data model overview
```mermaid
erDiagram
 USERS ||--o| CUSTOMER_PROFILES : owns
 USERS ||--o| PROFESSIONAL_PROFILES : owns
 USERS ||--o{ ADDRESSES : saves
 SERVICE_CATEGORIES ||--o{ SKILLS : groups
 PROFESSIONAL_PROFILES ||--o{ PROFESSIONAL_SKILLS : has
 SKILLS ||--o{ PROFESSIONAL_SKILLS : linked
 PROFESSIONAL_PROFILES ||--o{ AVAILABILITY_SLOTS : offers
 CUSTOMER_PROFILES |o--o{ PROBLEM_REQUESTS : claims
 PROBLEM_REQUESTS ||--o{ AI_ANALYSIS_RESULTS : interpreted
 PROBLEM_REQUESTS ||--o{ BOOKINGS : dispatches
 PROFESSIONAL_PROFILES ||--o{ BOOKINGS : assigned
 BOOKINGS ||--o{ BOOKING_STATUS_HISTORY : records
 BOOKINGS ||--o{ BOOKING_STAGE_EVENTS : tracks
 BOOKINGS ||--o| WORKER_LOCATIONS : current
 BOOKINGS ||--o| FINAL_BILLS : produces
 PRICING_RULES ||--o{ FINAL_BILLS : versions
 FINAL_BILLS ||--|{ BILL_ITEMS : itemizes
 FINAL_BILLS ||--o{ PAYMENT_RECORDS : paid
 PAYMENT_RECORDS ||--o{ REFUNDS : refunds
 BOOKINGS ||--o{ PAYOUT_LEDGER : accounts
 BOOKINGS ||--o| REVIEWS : receives
 BOOKINGS ||--o{ DISPUTES : disputed
 BOOKINGS ||--o{ MESSAGES : contains
 PROFESSIONAL_PROFILES ||--o{ TRUST_SCORE_SNAPSHOTS : scored
 PROFESSIONAL_PROFILES ||--o{ VERIFICATION_CASES : submits
 VERIFICATION_CASES ||--o{ VERIFICATION_EVIDENCE : includes
 USERS ||--o{ NOTIFICATIONS : receives
 USERS ||--o{ NOTIFICATION_PREFERENCES : configures
 USERS ||--o{ CONSENT_LOGS : consents
 USERS ||--o{ DATA_REQUESTS : requests
 USERS ||--o{ SUPPORT_TICKETS : opens
 USERS ||--o{ AUDIT_LOGS : acts
 BOOKINGS ||--o{ FRAUD_SIGNALS : flagged
```
Guests can describe problems and view matches. Store a guest draft with an expiring opaque owner token. On sign-in, verify the token and atomically attach the draft to its customer. Require an authenticated customer ID on every booking. Discard unclaimed drafts on expiry.

Also feature_flags, content_pages, sessions, staff_roles/permissions, dispatch_attempts, idempotency_keys, outbox_events, webhook_events, services (distinct from trade/skill), professional_services, localization/content versions. Index foreign keys and frequent status/time/search queries; spatial GiST indexes; unique user contacts, review/bill per booking, latest worker location per active booking, versioned rule keys. Audit entries append-only with minimized metadata, no secrets. Retention and delete/export policies defined before launch. Legacy IDs/statuses not blindly copied; separate optional ETL with mapping, quarantined incompatible records and reconciliation before cutover.
