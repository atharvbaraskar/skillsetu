# SkillSetu product blueprint

**Status: v0.2, all open questions decided on 9 December 2026; waiting for the go-ahead for Phase Q.** No feature code follows this document until the team approves it or asks for changes. After approval it is the source of truth for product behaviour. Every later phase follows it, and every change to it is recorded in §15.

SkillSetu is a home-services marketplace for verified local workers in Pune, the pilot city. It covers eight trades: electrician, plumber, carpenter, painter, AC technician, appliance technician, vehicle mechanic and mason.

Its own layer on top of the usual marketplace is:
- human-confirmed skill verification;
- explainable AI assistance (AI-01 to AI-05);
- trust signals that come only from real data.

This document learns *patterns* from mature service platforms. It copies no brand, wording, artwork or colour from them; SkillSetu keeps its Review-2 design language (teal and cream; Manrope and DM Sans).

How the numbers here were chosen: they are proposals based on how comparable platforms behave and on what a small academic pilot can enforce. Every number lives in one configuration table (§7.12) so the team can change it without code changes.

---

## 1. Product study: patterns from real service platforms

**Method.** No browsing was done for this draft. The patterns below come from general knowledge of how home-services, delivery and local-listing platforms work: on-demand home services, food delivery, local directories and task marketplaces. They are written as patterns, not as descriptions of any one company. A team member can check them against current public help pages before the viva; if they differ, record the difference in §15.

| # | Pattern | How mature platforms usually do it | Fit for a verified-worker marketplace in tier-2/3 towns |
|---|---|---|---|
| P1 | Location first | The first screen asks for an area or address. Everything after it (catalogue, prices, availability) depends on it. Outside the service area, the user is told honestly and can leave a request. | **Adopt.** SkillSetu already has an area selector; make it a gate for booking, not only a filter. Use localities (named areas), not exact GPS, until the user books. |
| P2 | Category → service → price card | Trade → concrete services ("fan installation", "tap replacement"), each with a fixed or starting price and what's included or excluded. | **Adopt partly.** Fixed labour rates for common jobs and an inspection charge for everything else. Prices must be marked *indicative* for the pilot; no invented market prices. |
| P3 | Visiting / inspection charge | A small fixed charge for coming and diagnosing, often adjusted against the bill if the customer goes ahead. | **Adopt.** It suits repair work, where the fault is unknown until someone looks. |
| P4 | Quote after inspection | The worker adds labour and parts lines; the customer approves each before work continues; a final itemised bill. | **Already built** (extra-work approval). Keep it, and add photo proof for parts above a threshold. |
| P5 | Slot picking from real availability | Days, then time windows, with full windows hidden. A slot is held for a few minutes during checkout. | **Adopt.** Use one-hour windows. Small towns have fewer workers, so show the next free day when today is full rather than a blank list. |
| P6 | Auto-assignment with timeout | The platform offers the job to one partner at a time. No answer within minutes moves it to the next. The customer sees "finding your professional". | **Adopt** as "Book best match". Few workers per area means a short cascade (3 offers) and an honest "no one available" ending. |
| P7 | Choose a specific partner | Directories and task marketplaces let the customer pick from profiles. | **Keep** ("Choose a professional"). Many customers in smaller towns prefer a known name. Both modes share one state machine. |
| P8 | Live order status | A step tracker (accepted, on the way, arrived, started, done), often with a map. | **Already built** as stage buttons. GPS map in Phase E with a no-GPS fallback. |
| P9 | Start code / OTP at the door | The customer tells the worker a code so the job can start; this proves arrival. | **Already built.** Keep. |
| P10 | Cancellation windows | Free before assignment or for a short time after. A charge once the partner has set out. Partner cancellations penalise the partner, not the customer. | **Adopt**, with a lateness exception that protects the customer (§7.4). |
| P11 | Rework / warranty | A short free-revisit window (days to weeks) for the same fault. | **Adopt.** 7 days. Same worker first, then support. |
| P12 | Two-way ratings | The customer rates the partner; the partner rates the customer privately. Low ratings ask for a reason. Some platforms publish both only after both are in (no retaliation). | **Adopt.** Customer ratings are public on the profile; worker ratings of customers are private, for operations only. |
| P13 | Help centre and tickets | Searchable articles; "Get help" from the booking itself creates a ticket that already has the booking attached; ticket status is visible. | **Adopt.** It replaces today's report-only flow for non-urgent issues. |
| P14 | Partner onboarding | Documents → verification → training or orientation → activation. | **Already built** (evidence + human review). Add document expiry and physical verification (Phase H). |
| P15 | Leads and partner app | Online/offline toggle, job offers with a countdown, accept/decline, daily earnings. | **Adopt** online/offline, a daily cap and an offer countdown. Earnings in Phase E. |
| P16 | Earnings and payouts | Ledger per job, weekly payout, platform commission shown. | **Defer** to Phase G. In the pilot, no real money moves and no commission is charged. |
| P17 | Operations console | Queues for disputes, verification, fraud and support, each with SLAs and audit. | **Already partly built.** Extend with SLAs, a fraud queue (Phase C) and support tickets. |
| P18 | Fraud controls | Rules on cancellations, price outliers, self-dealing reviews and duplicate identities; human review before penalties. | **Adopt** in Phase C, always with human decisions. |
| P19 | Local SEO pages | "<trade> in <area>" landing pages with prices and real workers. | **Adopt** (Phase Q). Show only real counts; a page with no worker says so. |

**Patterns we deliberately don't copy:**
- Surge pricing.
- Subscription or membership upsells.
- Ranking boosts paid for by workers.
- Dark-pattern cancellation fees.
- Hiding the worker until payment.
- Auto-penalties without a human.

They conflict with SkillSetu's trust goal and with the presentation's fairness claims.

---

## 2. Audit of the product as it stands (commit `cbdd8be`)

**Method.**
- **Code review** of every web, worker and staff screen and every API route.
- **Earlier browser sessions:** the axe runs and the end-to-end suites at 390 px in all three languages.
- **Still to do:** a fresh browser walk at 1366 px and 390 px, after Docker on the development laptop recovers. Findings from it will be added here before Phase Q starts.

Ranked by user impact: **H** blocks or misleads a user, **M** confuses or slows them, **L** is polish.

| # | Impact | Finding | Where | Fix in |
|---|---|---|---|---|
| A1 | H | **A request can wait for ever and end in a dead end.** A Requested booking has no timeout. If the worker declines, the customer must start the search again; there is no "find me someone else". | API `/pro/bookings/:id/decline`, bookings page | Q3 |
| A2 | H | **No real availability.** The customer can pick any time. "Now" books the next quarter hour even if the worker is offline, busy or at their daily limit. Only an exact-slot collision is rejected. | API `POST /bookings`, booking modal | Q3, Q4 |
| A3 | H | **The price before booking is only the worker's visit fee.** There is no service price card, no labour rate, and no statement that the platform fee is ₹0. The customer cannot judge the likely total. | Find, profile and booking modal | Q2 |
| A4 | H | **Cancellation has no policy.** The customer can cancel free until work starts, even after the worker has set out. A worker cannot cancel after accepting, and there is no no-show path. | API `/bookings/:id/cancel` | Q5 |
| A5 | H | **A completed job can stay unpaid for ever.** Completed → Closed needs the customer to press Pay. There is no auto-confirm, cash collection is not recorded by the worker, and there is no follow-up. | API `/pay`, worker jobs | Q5 |
| A6 | H | **No confirmation before destructive actions.** Cancel booking, decline job, remove address, sign out and close report all act on one tap. | all web screens, staff console | Q1 |
| A7 | H | **Status words stay in English on Hindi and Marathi pages.** "Requested", "Disputed" and "Closed" appear as raw enum names on customer and worker booking cards. | `StatusBadge` in `bookings-page.tsx:84`, `pro-page.tsx:119,160,253` | Q1 |
| A8 | M | **Errors without a retry.** Bookings, worker jobs, profile, Find and the worker profile show a message but no retry button. | listed screens | Q1 |
| A9 | M | **No mobile app navigation.** At 390 px there is no bottom tab bar, and primary actions (Book, Pay, Accept) are not in a sticky bottom bar. | site header, booking screens | Q1 |
| A10 | M | **Four different date and time formats.** The shared formatter always prints English month names, even in Hindi and Marathi. Two formatters ignore IST. There is no "Today, 4:30 PM" style. | `api.ts:78`, `booking-care.tsx:10`, `notifications.tsx:98`, `worker-profile.tsx:133` | Q1 |
| A11 | M | **One concept, several words.** "worker", "professional", "कारीगर" and "पेशेवर" all mean the same person. Item approvals reuse booking-status colours ("Pending" shows as "Requested"). | footer, Find, `booking-parts.tsx:75` | Q1 |
| A12 | M | **No help centre or ticket per booking.** "Report a problem / SOS" records a report, but the customer cannot see its status or get a reply, and there is no "Get help with this booking" for ordinary issues. | bookings page, staff Reports tab | Q6 |
| A13 | M | **No rework claim, worker ratings of customers or review edits.** Reviews are final immediately and are one-way. | bookings, worker jobs | Q5 |
| A14 | M | **Policy pages don't match the rules.** Terms, Refunds and Privacy are short previews and don't state the actual cancellation and refund numbers. | public pages | Q7 |
| A15 | L | **The design system is bypassed.** Six button styles are used without a hierarchy rule, and 41 inline `style={{…}}` overrides exist across 11 files. | web and admin | Q1 |
| A16 | L | **The address is free text.** There is no map pin and the locality is optional, so distance-based matching can't use the booking address. | booking modal | Q3 |
| A17 | L | **No locality × trade landing pages,** sitemap entries or canonical tags for them. | public site | Q8 |

---

## 3. Personas and goals

| Persona | Who | Goals | Must never happen |
|---|---|---|---|
| **Customer** | A household in Pune: often on a mid-range Android phone, mixed English/Hindi/Marathi, sometimes booking for parents. | Describe a problem in their own words, see a fair price up front, get a verified person at a known time, pay only what they approved, and get help when something goes wrong. | Hidden charges; strangers arriving unannounced; being stuck with no next step. |
| **Worker (professional)** | Skilled tradesperson, often self-employed, phone-first, may read Marathi or Hindi best. | Steady nearby jobs that match their verified skills, control over hours, clear earnings, fair treatment in disputes. | Penalties without explanation; jobs outside their skill; unpaid work. |
| **Verifier** | Staff member who reviews applications and evidence. | A prioritised queue with evidence and AI hints in one place; record a reasoned decision fast. | Being pushed into an automatic decision; seeing more personal data than needed. |
| **Support** | Staff member who handles tickets, reports and disputes. | See the whole booking history, contact both sides, decide with a reason within the SLA. | Deciding without evidence; losing track of urgent reports. |
| **Finance** | Staff member who reconciles payments, refunds and payouts. | Ledger that balances; refunds and payouts with an audit trail. | Moving money without a record (none moves in the pilot). |
| **Super-admin** | Project lead. | Manage staff, catalogue, localities, configuration; see analytics and the audit log. | Changes without an audit entry. |

---

## 4. Sitemap and navigation

**Public site** (all under `/[locale]`, en/hi/mr):
- Home
- Find
- Services, and each trade's service page
- Locality × trade pages
- Professionals (public list) and each professional's profile and trust page
- How it works, Trust and verification, Coverage
- Help centre, with articles
- Contact
- Policies: Terms, Privacy, Refund & cancellation, Partner terms, Community guidelines, Cookies
- About
- Become a professional

**Customer app** (signed in):
- **Mobile, bottom tab bar:** **Home** (search and recent) · **Bookings** · **Help** · **Account**.
- **Desktop:** the same four items in the top header, with the area selector and the notification bell.
- **Booking flow:** Address → Service or problem → Professional (best match or choose) → Slot → Review & confirm → Booking detail.

**Worker app** (signed in as professional):
- **Mobile tabs:** **Today** (online toggle, offers, next job) · **Jobs** (upcoming, history) · **Earnings** · **Account** (profile, availability, documents, help).
  Until the earnings page exists (Phase E), the third tab is **Help**.
- **Guests on a phone:** **Home** · **Services** · **Help** · **Log in**.
- An incoming offer shows as a full-width card with a countdown on any tab.

**Staff console** (separate origin, never linked from the public site):
- **Left navigation:** Overview · Verification · Bookings · Dispatch (offers in flight) · Support (tickets, reports, disputes) · Fraud · Professionals · Customers · Catalogue · Localities · Analytics · Audit log · Settings.
- Each item is shown only to roles that may use it (§7.11).

---

## 5. Screen inventory

Each screen must design every state on the right. "Standard states" means:
- **loading:** skeleton matching the layout;
- **empty:** an explanation with one next action;
- **error:** plain message with a **Try again** button;
- **offline:** a banner, with cached content where safe;
- **no permission:** explanation with a sign-in or back link.

| Screen | Purpose | Data | Primary action | Secondary actions | Extra states |
|---|---|---|---|---|---|
| Home | Start a booking | Area, popular services, verified professionals near the area | Describe your problem / pick a service | Change area, browse services | Area not served yet (leave email for launch; no fake ETA) |
| Area picker | Set the locality | Pune localities | Choose an area | Use current location (asks permission) | Location denied; outside coverage |
| Find (problem → trade) | Turn words into a trade | AI-03 answer: trade, three choices, urgency, safety | Confirm trade | Pick another trade; edit the problem | AI down → manual trade grid; emergency → safety card first |
| Service page | Explain a service and its price | Price card, inclusions and exclusions, FAQs, verified count in the area | Book this service | See professionals | No professional in area: "No verified professional in <area> yet" + notify me |
| Professionals list | Choose a professional | Ranked list with match reasons, rating or "New on SkillSetu", visit charge, next free slot | Book with this professional | Filter (trade, rating, availability), sort | None available today → next free day; no one in area |
| Professional profile | Trust a person | Verified skills, years, area, real reviews, trust breakdown (Phase C) | Book | Share profile, report profile | Suspended → "not taking bookings" |
| Booking: address | Where | Saved addresses, map pin, locality | Use this address | Add new address | Outside coverage; pin far from locality (confirm) |
| Booking: slot | When | Real free windows for the next 7 days; ASAP if eligible and online | Choose slot | Change day | No slots: next free day + "Book best match" across workers |
| Booking: review & confirm | Agree to price and policy | Service, worker or best-match, slot, address, price breakdown, cancellation policy summary, payment method | Confirm booking | Edit any step | Slot hold expired → choose again; price changed → show the difference first |
| Booking detail (customer) | Follow one booking | Status tracker, worker card, start code, bill lines, timeline, help | Depends on state: Approve item / Pay / Rate | Reschedule, Cancel (with fee shown), Get help, SOS | Finding a professional (countdown); no one found (options); late worker |
| Bookings list | All bookings | Upcoming, past | Open booking | Filter | Empty: "No bookings yet" + Find a professional |
| Help centre | Self-service answers | Articles in three languages, search | Open article | Contact support | No results → suggest Get help |
| Ticket | Support conversation | Ticket status, messages, linked booking | Reply | Close ticket | Waiting for support (SLA shown) |
| Account / profile | Personal data | Name, phone, email, addresses, language, notification settings | Save | Sign out (confirm), delete account (confirm + rules §8) | Unverified email/phone |
| Notifications | Updates | Events (§7.13) | Open related screen | Mark all read | Empty |
| Worker: Today | Earn today | Online toggle, offers with countdown, next job, today's count against the cap | Go online / Accept offer | Decline (reason) | Not verified yet; cap reached; documents expiring |
| Worker: Job detail | Do the job | Customer area (exact address after acceptance), problem, slot, stages, start code entry, bill lines | Next stage button | Call (masked, later), Cancel (with consequence shown), Get help | Customer cancelled; customer not reachable |
| Worker: Availability | Control hours | Weekly schedule, time off, daily cap | Save | Copy to all days | Conflicts with accepted jobs → warn |
| Worker: Earnings (Phase E) | See money | By week/month from closed jobs | — | Export | Empty |
| Worker: Application | Get verified | Skills, evidence, status, reviewer notes | Submit | Upload more | Information needed; rejected with reason and re-apply date |
| Staff: each queue | Decide | Items sorted by urgency, SLA timer, evidence | Decide with reason | Assign, add note, escalate | Empty queue; item locked by another staff member |

---

## 6. End-to-end journeys

**J1. Customer booking (best match)**
1. Area (or saved address).
2. Problem → trade confirmed.
3. Service and price card.
4. "Book best match".
5. Slot.
6. Review: price, policy, cash or online.
7. Confirm.
8. "Finding your professional" (up to 3 offers × 10 min).
9. Accepted: name, photo, verified skills, start code.
10. On the way → Arrived.
11. Customer gives the start code → In progress.
12. Extra items approved or declined.
13. Completed.
14. Pay (cash recorded by worker, or online).
15. Rate within 48 h.
16. Closed.
17. Optional rework within 7 days.

**J2. Customer booking (choose a professional).** As J1, but the customer picks from the ranked list and the offer goes only to that professional. If they decline or don't answer within the offer window, the customer sees **Book best match instead** (one tap, same details) or can choose another professional.

**J3. Worker onboarding to first payout**
1. Register.
2. Verify phone and email.
3. Application: skills, evidence, ID.
4. AI screening (advisory).
5. Verifier review → information needed or a decision.
6. Physical verification if the trade requires it (Phase H).
7. Approved skills.
8. Set area, visit charge (within the trade band), weekly hours and daily cap.
9. Go online → offers → first job → closed → earnings ledger → payout marked by finance (Phase G, no real money).

**J4. Verification.**
1. A case is submitted and joins the queue, flagged first.
2. The verifier opens it, sees evidence and AI findings, and ticks the rubric per skill.
3. They approve, reject or request information, always with a reason.
4. Audit entry and worker notification.
5. Later: revoke a skill, with a reason, and appeal.

**J5. Dispute**
1. Raised by the customer within 24 h of Completed, or from a closed booking's ticket within 7 days.
2. The booking or claim is frozen.
3. Support collects evidence (bill, photos, timeline, chat) and asks both sides within 24 h.
4. Decision within 72 h, one of:
   - no action;
   - rework;
   - partial or full refund (test mode);
   - worker warning.
5. Reason recorded, both sides notified, trust inputs updated (Phase C).

**J6. Rework**
1. Closed booking → **Claim a free revisit** within 7 days.
2. The customer describes the fault and adds an optional photo.
3. The same worker has 24 h to offer a slot within 72 h.
4. Otherwise support reassigns or refunds the labour.
5. Rework labour is free. New parts are charged only if support agrees it is a different fault.

**J7. Refund (test mode)**
1. Support decision.
2. Refund created against the original payment.
3. Provider test refund, or cash credit note.
4. Customer notified with the amount and reference.
5. The finance ledger balances.

---

## 7. Business rules (proposals with numbers)

### 7.1 Pricing
- **Visit & inspection charge.**
  - Each trade has a published band, for example ₹149–₹299, editable by super-admin.
  - Each worker sets their own charge within the band.
  - The charge is shown on every card and on the review screen.
  - **Team decision (9 Dec 2026): the visit charge is waived when work is done.** It is charged only when the visit ends without work: inspection only, the customer declines the quote, or the customer cancels after the professional set out (§7.4).
  - Example with a ₹199 visit charge, ₹500 labour and a ₹300 part:
    - inspection only: ₹199;
    - work done: ₹500 + ₹300 = **₹800**, with no visit charge on the bill.
  - **Minimum labour charge (team decision, 9 Dec 2026).** Each rate-card job has a minimum labour charge, so a small job never costs less than its published minimum. Staff set it per job in the catalogue.
- **Rate card.**
  - Common jobs per trade have a fixed labour price or a "from" price, for example fan installation or tap replacement.
  - Rate cards are labelled **indicative, set by SkillSetu staff for the pilot**.
  - Workers may quote below the card, never above it, without the customer's explicit approval of a line explaining why.
- **Materials.**
  - Itemised, with quantity and unit price.
  - Each needs customer approval before work continues.
  - Lines over ₹500 need a photo of the bill or part.
- **The bill always equals the sum of the approved lines.** The visit charge appears only when no work was done. No other fees.
- **Platform fee: ₹0 during the pilot**, stated on the review screen as "Platform fee ₹0".

### 7.2 Booking modes
- **Book best match.**
  - The system offers the job to the top-ranked eligible worker (match-v1/v2), one at a time.
  - Offer window: **10 min** for ASAP and **30 min** for scheduled slots.
  - **At most 3 offers.**
  - If nobody accepts: "No verified professional accepted in time", with a choice of other slots, choose-a-professional, or a notification when someone in the area becomes available.
  - Never claim a worker is "on the way" before acceptance.
- **Choose a professional.**
  - Same window and the same state machine, with one offer only.
  - On decline or timeout, show the J2 options.
- Ranking never uses paid boosts.

### 7.3 Slots
- **Windows.**
  - One-hour windows, 08:00–20:00 IST, for the next 7 days.
  - Earliest scheduled slot: 2 h from now.
- **Workers.**
  - Each worker sets a weekly schedule and time off.
  - **Daily cap: default 6 jobs**, editable from 1 to 10.
- **What customers see.**
  - Only windows where at least one eligible worker is free (best match), or where the chosen worker is free.
  - **ASAP** is offered only when an eligible worker is **online** within their radius and under their cap. Target arrival is "within about 90 min", labelled estimated.
- **Slot hold.**
  - Starting the review step holds the slot for **10 min**.
  - When the hold expires, the slot is released and the customer chooses again.
  - The database prevents double booking of a worker's window.

### 7.4 Cancellation and lateness
| Who | When | Charge | Recorded |
|---|---|---|---|
| Customer | Before acceptance | Free | — |
| Customer | After acceptance, before "On my way" | Free | Count of late cancellations (ops only) |
| Customer | After "On my way" | Visit charge may apply (shown before confirming) | Yes |
| Customer | Worker more than **30 min** late against the window start | Free, whatever the stage | Lateness on the worker |
| Worker | After acceptance | — | Worker cancellation (reliability, AI-04, trust-v1); booking re-offered automatically |
| Worker | No arrival **45 min** after the window start | — | No-show on confirmation by the customer; free cancel or re-offer |

### 7.5 Start and finish
- The start code is required at the door: 4 digits, **5 attempts**, then the job is locked for support.
- Before and after photos are optional and encouraged. They are private, virus-scanned and visible to the customer, the worker and support during a dispute.
- **Completion.**
  - The worker marks the job completed with the final bill.
  - The customer confirms, or raises a dispute, within **24 h**.
  - Without a response, the booking auto-confirms with notice to both.
- **Payment.**
  - Cash: the worker records "cash received" and the customer confirms.
  - Online: the customer pays in the app (Phase G).
  - A confirmed and paid booking becomes **Closed**.
  - Unpaid after 24 h → **Payment due**, and a support ticket opens automatically.

### 7.6 Rework or warranty
- Claim within **7 days** of Closed, once per booking. J6 covers the full flow.

### 7.7 Ratings
- The customer rates the worker (1–5 plus optional text) on a closed, paid job, **once, editable for 48 h**. A rating of 2 or less asks for a reason (tags and text).
- The worker rates the customer (1–5, private, used only for operations and AI-04).
- **Publishing.** A rating appears on the public profile when both sides have rated or after 48 h, whichever comes first. This prevents retaliation.
- **Reviews** show the first name and locality only.
- **Workers with no ratings** show "New on SkillSetu", never a made-up rating.

### 7.8 Disputes and refunds
- **Raising a dispute.**
  - Within 24 h of Completed, from the booking.
  - Within 7 days of Closed, through a rework claim or a ticket.
- **Evidence:** bill lines, photos, booking timeline, chat (Phase F) and reports.
- **SLA:**
  - first response **24 h**;
  - decision **72 h**;
  - urgent safety reports acknowledged in **1 h** during support hours.
- **Support hours (team decision): 10 AM – 6 PM IST, Monday to Saturday.** Reports outside these hours are answered the next working day. The Contact page, the help centre and every report form show the hours. SOS always points to 112 first.
- **Outcomes:** no action, rework, partial refund, full refund, worker warning, escalation to suspension review. Each outcome needs a written reason.
- Refunds go to the original method, in test mode. Cash refunds are recorded as a credit note.

### 7.9 Worker account
- **Online/offline toggle.** It auto-offlines after **3 unanswered offers in a row**, with notice.
- **Daily cap**, weekly hours and time off.
- **Document expiry** reminders at 30 and 7 days. Expired identity evidence pauses new offers until it is renewed.
- **Suspension.**
  - Only staff can suspend, with a reason.
  - The worker can **appeal within 14 days**.
  - Nothing is automatic.
- **Reliability shown to the worker:** acceptance rate, completion rate, cancellations and no-shows, each with "why it matters".

### 7.10 Privacy rules that affect screens
- The exact address and phone number are visible to the worker only after acceptance, and only until 24 h after Closed.
- Phone calls go through masked numbers when a provider exists. Until then, show "Call" only after acceptance.
- Location points are deleted after 24 h (Phase E).

### 7.11 Staff roles
| Role | May |
|---|---|
| super_admin | everything, including staff, configuration, catalogue, localities, audit log |
| verifier | Verification, physical verification, professional records (read) |
| support | Bookings, Support (tickets, reports, disputes), Customers, Professionals (read, suspend with reason), Fraud (investigate) |
| finance | Payments, refunds, payouts, analytics (money) |

Enforced on the API (Phase H); the console only hides what the API already forbids.

### 7.12 Configuration table (one place for every number)
`marketplace.settings` (key, value, updated_by, updated_at, audit). It holds:
- offer windows (10 and 30 min) and the 3-offer limit;
- the slot hold (10 min);
- lateness (30 min) and no-show (45 min);
- auto-confirm (24 h);
- the rework window (7 days);
- the rating edit window (48 h);
- dispute SLAs (24 h and 72 h);
- the default daily cap (6);
- the visit-charge bands per trade;
- the material photo threshold (₹500);
- start-code attempts (5);
- the location retention (24 h).

### 7.13 Notifications
In-app now. Email for account and money events when SMTP is configured. SMS and push later.

| Event | Customer | Worker | Staff |
|---|---|---|---|
| Booking requested / offer sent | ✓ (finding) | ✓ (offer, countdown) | — |
| Offer expired, re-offered | ✓ (still finding) | ✓ (missed offer) | — |
| No one accepted | ✓ (options) | — | Dispatch metric |
| Accepted (start code) | ✓ | ✓ | — |
| On the way / arrived / started | ✓ | — | — |
| Extra item added | ✓ (approve) | — | — |
| Item approved / declined | — | ✓ | — |
| Completed (confirm within 24 h) | ✓ | — | — |
| Auto-confirmed | ✓ | ✓ | — |
| Paid / payment due | ✓ | ✓ | Finance if due |
| Cancelled (by whom, charge) | ✓ | ✓ | — |
| Rating received (published) | — | ✓ | — |
| Rework claimed | — | ✓ | Support after 24 h |
| Ticket / dispute update | ✓ | ✓ | Assigned staff |
| Verification decision | — | ✓ | — |
| Document expiring | — | ✓ | — |
| Suspension / appeal | — | ✓ | Support |
| Urgent report (SOS) | ✓ (acknowledged) | — | ✓ Support, immediately |

---

## 8. State machines

Every transition below is enforced in the API, inside a transaction, and writes an event row. Timers run in one scheduled job (every minute), which is idempotent.

### 8.1 Booking
```mermaid
stateDiagram-v2
  [*] --> Requested: customer confirms (slot held)
  Requested --> Accepted: worker accepts offer
  Requested --> Unassigned: 3 offers declined/expired, or chosen worker declined/expired
  Unassigned --> Requested: customer retries (best match / other slot)
  Requested --> Cancelled: customer cancels (free)
  Accepted --> Cancelled: customer cancels (free before On my way; fee after)
  Accepted --> Requested: worker cancels or no-show (auto re-offer)
  Accepted --> InProgress: correct start code
  InProgress --> Completed: worker marks done with bill
  Completed --> Disputed: customer disputes within 24 h
  Completed --> PaymentDue: confirmed or auto-confirmed, unpaid after 24 h
  Completed --> Closed: confirmed and paid
  PaymentDue --> Closed: paid / cash confirmed
  Disputed --> Closed: support decision
  Closed --> [*]
  Cancelled --> [*]
```

| Transition | Who | Time limit | Side effects |
|---|---|---|---|
| → Requested | Customer | slot hold 10 min | Offer #1 created; customer notified "finding" |
| Requested → Accepted | Offered worker | within offer window | Start code; exact address revealed; others' offers withdrawn |
| Requested → Unassigned | System | after offer 3 or the single chosen offer | Customer options; dispatch metric |
| Requested/Accepted → Cancelled | Customer | §7.4 | Fee line if after On my way; slot released |
| Accepted → Requested | Worker cancel, or system on confirmed no-show | — | Reliability event; next offer; customer notified |
| Accepted → InProgress | Worker with the code | 5 attempts | Trip stages stop |
| InProgress → Completed | Worker | — | Bill frozen except pending items; 24 h confirm timer |
| Completed → Disputed | Customer | 24 h | Freeze; ticket with 24/72 h SLA |
| Completed → Closed / PaymentDue | Customer or system | 24 h | Rating window opens (48 h); payment record |
| Disputed → Closed | Support | 72 h SLA | Outcome, refund or rework; trust inputs |

Today's `Declined` status becomes a per-offer outcome. Existing Declined bookings stay readable and are migrated as Unassigned (migration with rollback).

### 8.2 Offer and dispatch
```mermaid
stateDiagram-v2
  [*] --> Offered
  Offered --> Accepted: worker accepts
  Offered --> Declined: worker declines (reason optional)
  Offered --> Expired: window passes
  Offered --> Withdrawn: booking cancelled or another offer accepted
```
Eligibility at offer time:
- a confirmed skill in the trade;
- online, or free in the weekly schedule for a scheduled slot;
- within the worker's radius of the locality;
- under the daily cap;
- not suspended;
- no clash with an accepted booking.

### 8.3 Verification case
```mermaid
stateDiagram-v2
  [*] --> Draft
  Draft --> Submitted: worker submits
  Submitted --> UnderReview: verifier opens
  UnderReview --> AdditionalInformationRequired: verifier asks (reason)
  AdditionalInformationRequired --> Submitted: worker adds evidence
  UnderReview --> Approved: per-skill decisions with reasons (physical check if required)
  UnderReview --> Rejected: reason; re-apply after 30 days
  Approved --> Approved: skill revoked/added (reason, appeal)
```

### 8.4 Payment (Phase G)
States: `Unpaid → Pending (order created) → Paid | Failed`; `Paid → PartiallyRefunded | Refunded`. Only a verified webhook or server-side signature check moves a payment to Paid. Processing is idempotent by provider event ID.

### 8.5 Payout (Phase G)
States: `Accrued (closed booking) → Scheduled (weekly) → Paid (finance marks, reason, reference) | OnHold (dispute or fraud review)`. No real money moves in the pilot.

### 8.6 Dispute
`Open → UnderReview → Resolved(outcome) | Withdrawn`. Every move requires the actor and a reason. Resolved is final, apart from an appeal ticket.

### 8.7 Complaint / report and ticket
`Open → Acknowledged → WaitingForCustomer ↔ Open → Closed`. Urgent reports skip the queue, get a 1 h acknowledgement target, and always show 112 guidance.

---

## 9. Edge cases and exact behaviour

| Case | Behaviour |
|---|---|
| Worker goes offline while an offer is open | The offer stays valid until its window ends. Going offline withdraws it at once and moves to the next worker. |
| Customer address outside the service area | Booking blocked before the slot step, with "We don't serve <area> yet". Offer to save interest; no fake promise. |
| Two customers pick the same window | The first to reach review gets the hold. The second sees "Just taken, here are the nearest free windows". A database constraint prevents a double booking even if two requests race. |
| Payment succeeds but the webhook is late | The booking shows "Payment processing". It moves to Paid only on the verified webhook. A reconcile job checks pending orders every 5 min. |
| AI service down | Find shows the manual trade grid; matching falls back to distance and skill with a note. Verification shows "AI hints unavailable, review manually". Booking never blocks. |
| Refresh during checkout | The draft and slot hold live on the server for 10 min; the review screen restores. After expiry: "Your slot was released". |
| Two tabs open | State is read from the server on focus. Actions use an idempotency key, so a second tap or tab gets the same result, not a duplicate. |
| Account deleted with open bookings | Deletion is blocked until bookings are closed or cancelled (with the normal rules). The account is then disabled; personal data is removed after the legal retention period, and bookings keep only anonymised references. |
| Worker suspended with accepted jobs | Jobs within 24 h are re-offered at once, with customer notice. Later jobs are re-offered the same day. |
| Customer unreachable at the door | Worker taps "Customer not available", waits 15 min, then may cancel. The visit charge applies only if support agrees. |
| Price changes between list and review | Review shows the new price and the difference; confirming requires a fresh tap. |

---

## 10. Design system rules

**Tokens.** Keep the Review-2 tokens in `packages/ui/src/skillsetu.css`: teal and cream, Manrope for headings, DM Sans for body text, radius and spacing scale. No new colours outside tokens. Status colours are a fixed set:

| Meaning | Colour | Used for |
|---|---|---|
| Waiting | amber | Requested, Pending |
| Active | teal | Accepted, InProgress |
| Done | green | Completed, Closed, Approved |
| Problem | red | Disputed, Rejected, Unassigned |
| Neutral | grey | Cancelled, Expired |

**Components** (built once in `packages/ui`, then reused):
- AppHeader, BottomTabBar, StickyActionBar, PageTitle
- Card, ListItem, StatusChip (translated labels, semantic colour)
- Button (primary, secondary, quiet, danger), IconButton
- Field (text, phone with +91 mask, OTP), Select, Checkbox, RadioCards, SlotPicker, PriceBreakdown
- Toast, ConfirmDialog, Modal or Sheet
- Skeleton, EmptyState, ErrorState (with Try again), OfflineBanner
- Stepper (booking tracker), Countdown, Rating

**Button hierarchy.**
- **Primary:** one per screen.
- **Secondary:** outline.
- **Quiet:** text.
- **Danger:** red outline, always followed by a ConfirmDialog.

`btn-dark` is retired. `btn-light` (white) remains only for a button on the dark trust band, where an outline button would not be readable.
Exception: the **Call 112** link uses the danger style but has no confirm dialog, because an emergency call must never be delayed.

**Formats** (one helper each in `packages/ui`):

| What | Format |
|---|---|
| Date and time | IST and the page's locale. "Today, 4:30 PM", "Tomorrow, 9:00 AM", "Thu 12 Dec, 4:30 PM" (localised month and day names). |
| Price | "₹1,249", or "₹1,249.50" only when there are paise. |
| Phone | "+91 98765 43210", masked as "+91 98••• ••210" for others. |
| Distance | "2.4 km". |
| Durations | "10 min", "2 h". |

**Copy tone.** Plain, warm and short.
- Say what happened and what to do next: "Payment didn't go through. Try again or pay cash to the professional."
- No blame and no jargon (never "state 409").
- Numbers come from data; say "estimated" when they are.

**Glossary (one term per concept).** Native-speaker team members must review it before Phase Q.

| Concept | English | Hindi | Marathi |
|---|---|---|---|
| The worker | professional | पेशेवर | व्यावसायिक |
| A job request | booking | बुकिंग | बुकिंग |
| Visit & inspection charge | visit charge | विज़िट शुल्क | भेट शुल्क |
| Start code | start code | शुरू करने का कोड | सुरुवात कोड |
| Extra work line | extra item | अतिरिक्त काम | अतिरिक्त काम |
| Free revisit | free revisit | मुफ़्त दोबारा विज़िट | मोफत पुन्हा भेट |
| Dispute | dispute | विवाद | वाद |
| Support ticket | help request | सहायता अनुरोध | मदत विनंती |
| Verified | verified | सत्यापित | सत्यापित |
| Area / locality | area | इलाका | परिसर |

---

## 11. SEO and pages

**Locality × trade pages.**
- Path: `/[locale]/services/<trade>/<locality>`, for example "Electrician in Kothrud". Generated from the catalogue and the locality list.
- Content: the price card, real verified counts and the next free slot.
- If no worker is verified there, the page says so honestly and links to nearby areas.
- Structured data: `Service` with `areaServed`, and `BreadcrumbList`.

**Service detail pages.** Price card, inclusions and exclusions, FAQs and the cancellation summary.

**Help centre.** At least 12 articles in three languages:
- how to book;
- start code;
- prices and the visit charge;
- cancellation;
- payment;
- free revisit;
- ratings;
- disputes;
- verification;
- safety and SOS;
- account and privacy;
- becoming a professional.

**Policies.** Terms, Privacy, Refund & cancellation (the §7 numbers), Partner terms, Community guidelines and Cookies. Each carries **"Draft for an academic project; not legal advice"**.

**About page.**

**Technical.** `sitemap.xml` with hreflang alternates, canonical URLs per locale, `robots.txt`, and Open Graph tags.

---

## 12. Gap list (what exists → what the blueprint needs → phase)

| Area | Exists | Needed | Phase |
|---|---|---|---|
| Design consistency | Review-2 tokens, some shared components | Single components and formats (§10); tab bar; confirm dialogs; translated status chips; retry on every error | Q1 |
| Catalogue and price | Trades, skills, per-worker visit fee | Services, rate cards, trade fee bands, price breakdown, admin editor | Q2 |
| Booking flow | Choose a professional; free date-time; free-text address | Address + pin, slot picker from availability, review & confirm, slot holds, best match with offers and timeouts, Unassigned state | Q3 |
| Availability | `available` flag, radius | Weekly hours, time off, online toggle, daily cap, auto-offline | Q4 |
| Policies in code | Cancel before start; extra-item approval; pay → close; reviews | §7.4–7.7 rules, auto-confirm, PaymentDue, rework, two-way ratings with publish rule, photos | Q5 |
| Help and support | Report a problem / SOS; staff Reports tab | Help centre, tickets per booking, ticket states and SLAs, staff Support queue | Q6 |
| Legal pages | Preview policies | Full drafts matching §7 | Q7 |
| SEO | Static public pages, JSON-LD on pages | Locality × trade pages, sitemap with hreflang, canonical URLs | Q8 |
| Configuration | Constants in code | `marketplace.settings` with audit | Q2 (first use) |
| AI-01, AI-02, AI-04, AI-05 v2 | Queued jobs only; match-v1 | As in the work order | B, C, D |
| Tracking, earnings | Stage buttons | GPS map, earnings, job history | E |
| Chat, voice, help bot | — | As in the work order | F |
| Payments | Cash and simulated UPI | Razorpay test mode, receipts, payouts | G |
| Staff completeness | Verification, bookings, directory, reports | Roles enforced, suspension, physical verification, analytics, audit viewer | H |

**New items the slides don't cover**, all added by this blueprint and scheduled in Phase Q:
- Best-match dispatch
- Slot holds
- Cancellation and lateness rules
- PaymentDue
- Rework
- Two-way ratings with the publish rule
- Tickets
- The settings table
- Locality × trade pages

---

## 13. Migrations planned for Phase Q

Each migration is numbered from 008 and has a down script that keeps the data.

| Migration | Adds |
|---|---|
| 008 | `marketplace.settings` with audit |
| 009 | Services, rate cards, trade fee bands |
| 010 | Worker availability: weekly hours, time off, online status, daily cap |
| 011 | `marketplace.offers` and booking states Unassigned and PaymentDue; Declined bookings mapped to Unassigned |
| 012 | Slot holds |
| 013 | Rework claims, customer ratings by workers, review edit window, private photos |
| 014 | Support tickets and messages |

---

## 14. Open questions for the team

1. ~~Numbers in §7?~~ **Decided:** approved as written.
2. ~~Glossary?~~ **Decided:** "professional / पेशेवर / व्यावसायिक" everywhere in customer copy; "worker" and "कारीगर" are retired.
3. ~~Is the visit charge adjusted against labour when work goes ahead?~~ **Decided:** the visit charge is waived when work is done (§7.1).
4. ~~Support hours?~~ **Decided:** 10 AM – 6 PM IST, Monday to Saturday (§7.8).

---

## 15. Decision and change log

| Date | Decision | Reason |
|---|---|---|
| 2026-12-09 | Draft v0.1 written from the code audit and pattern study; waiting for approval | Phase P |
| 2026-12-09 | Visit charge waived when work is done; charged only for inspection-only visits and late cancellations | Team decision (open question 3) |
| 2026-12-09 | Every rate-card job has a minimum labour charge | Team decision: keeps small jobs fair to the professional once the visit charge is waived |
| 2026-12-09 | §7 numbers approved; one term "professional / पेशेवर / व्यावसायिक"; support hours 10 AM – 6 PM, Mon–Sat | Team decisions (open questions 1, 2, 4) |
| 2026-12-09 | AI-03 stays `problem-lexicon-v2`; the hybrid with `problem-ml-v1` is not shipped | Blind set: +2.2 points top-1 but 9/33 out-of-scope requests given a trade (AI_EVALUATION_REPORT) |
| 2026-12-13 | Professional tab bar shows Help in place of Earnings until Phase E; the white button stays on the dark band; Call 112 is never behind a confirm | Q1 build: no earnings page yet, readability, safety |
| 2026-12-13 | Booking windows are whole IST hours from 08:00 to 20:00, at least 2 hours ahead and up to 7 days out; "as soon as possible" is offered only when a matching professional is online | Q3: fixed windows make availability, holds and conflicts checkable; ASAP without someone online would be a false promise |
| 2026-12-13 | One live offer per booking. Offer window: 10 minutes for ASAP, 30 for scheduled (never past 15 minutes before the slot); best match tries up to 3 professionals a round, then the booking is Unassigned and the customer chooses "Search again" or cancels | Q3: settings 008 (admin-editable); no silent auto-assignment |
| 2026-12-13 | The dispatcher runs inside the API every 30 seconds (expire overdue offers, offer the next professional); bookings.professional holds the professional currently offered | Q3: no extra service on an 8 GB laptop; single API process in the pilot |
| 2026-12-13 | A best-match booking names nobody to the customer until a professional accepts; declining an offer never lowers trust or ranking | Q3: avoids implying a commitment; declines are a professional's right |
| 2026-12-13 | The old status Declined stays for existing rows instead of being migrated to Unassigned | Q3: preserving migration; history is not rewritten |
| 2026-12-13 | A review step holds the chosen window for 10 minutes (one live hold per customer); other customers do not see that professional free in the window meanwhile | Q3: avoids two customers confirming the same window |
| 2026-12-13 | The weekly-hours editor sets one span a day (the API accepts several); the daily cap defaults to 6 and can be 1–10 | Q4: simplest editor that fits how the demo professionals work |
| 2026-12-13 | A confirmed no-show makes the booking Unassigned (search again or cancel, both free) instead of re-offering at once | Q5: the original window has passed, so the customer must pick a new time |
| 2026-12-13 | A professional who cancels after accepting gives a reason; the job is re-offered at once as best match in a new round, and neither they nor a no-show professional is offered that job again | Q5: §7.4; reliability facts are stored for operations only and never trigger an automatic penalty |
| 2026-12-13 | The cancellation charge after "On my way" is the professional's agreed visit charge from the booking; the customer must accept it in the dialog, and it can be paid without reopening the booking | Q5: §7.4, no surprise charges |
| 2026-12-13 | Auto-confirm after 24 h: extra lines still awaiting approval are declined; if the professional recorded cash the booking closes as paid in cash, otherwise it becomes Payment due | Q5: §7.5; the bill is only what the customer approved |
| 2026-12-13 | Reviews publish through one view (published_reviews) used by the directory, ranking and public profiles; the customer always sees their own review | Q5: §7.7 publish rule in one place |
| 2026-12-13 | Before/after photos move to Phase F (they need private storage and the virus scanner); "customer not available at the door" and declined rework go to the Q6 support tickets | Q5 scope on an 8 GB laptop; both need a support decision |
| 2026-12-13 | Help requests (migration 014) replace free-text email for support: categories, optional booking, private messages, one system request per booking and reason (Payment due, declined rework, customer not available) | Q6: §11 help centre and tickets; system requests are idempotent so the 30-second worker cannot open duplicates |
| 2026-12-13 | Reply and resolution due times count wall-clock hours (24 h first reply, 72 h resolution, safety 1 h and urgent), shown to the requester next to the support hours 10 AM–6 PM Mon–Sat | Q6: business-hours clocks need a holiday calendar; wall-clock is stricter and honest about night-time requests |
| 2026-12-13 | Requesters see "SkillSetu support", never a staff name; staff replies are flagged "New reply" on the request list rather than in the header bell | Q6: privacy of staff; the bell stays booking-only for now |
| 2026-12-13 | Help articles state configurable numbers as tokens filled from the live settings, with the defaults rendered for search engines | Q6: one source of truth for §7 numbers |
| 2026-12-13 | Customer not available: only after "Arrived" and once the booked window has started; the customer is told; the professional may cancel 15 minutes later; no charge and no reliability mark are applied automatically: support decides the visit charge in the system request | Q6: blueprint §7 row; humans decide penalties |
| 2026-12-16 | Live tracking uses Server-Sent Events, not Socket.IO: one-way updates, no new dependency, less memory on the 8 GB laptop. If the stream cannot stay open, the page asks every 15 s. Events are announced in-process (one API process in the pilot; several would need Postgres LISTEN/NOTIFY). | Phase E: build prompt E3, "whichever is lighter on memory" |
| 2026-12-16 | Location sharing is optional and asked per booking at "On my way". The stages and the area-distance estimate still work without it. Points are accepted only while On the way, at most one every 4 s, shown only to that booking's customer and professional, never after "Arrived", and deleted 24 hours after recording (a constant, not a staff setting). | Phase E: privacy rules; consent |
| 2026-12-16 | The customer map shows the customer's locality as an 800 m circle, not the exact address, which is never geocoded. The ETA is straight-line distance at 18 km/h and is labelled "estimated". | Phase E: privacy; no geocoding service |
| 2026-12-16 | "Simulate travel (demo)" runs on the server (15 points, every 4 s, ending just short of the area) only when DEMO_TOOLS=on and never in production. Simulated points are stored as simulated, shown with a "simulated, not real GPS" label, and ignored by the location-jump rule. | Phase E: E5 |
| 2026-12-16 | The 019 rollback deletes location points (every other row is kept): without runtime access the 24-hour purge cannot run. | Phase E: the privacy promise outranks row preservation for this table |
| 2026-12-16 | Earnings come from Closed bookings only: visit charge plus approved extra work, by the IST week (Monday start) or month the job closed. Finished but unconfirmed or unpaid work shows separately as "waiting", and disputed jobs are not counted. The commission is ₹0 in the pilot. The Overview "Earned" card uses the same definition (it used "paid"). | Phase E: E2; one definition of earnings |
| 2026-12-16 | The professional phone tab bar becomes Today · Jobs · Earnings · Account, as planned in §4. Help stays in the menu, the footer and on every job. | Phase E: blueprint §4 |
| 2026-12-16 | Voice input uses the browser's own Web Speech API in the page language; the recognised text goes into the box for the person to check. No audio is recorded or uploaded by SkillSetu, and the note says that the browser's speech service does the conversion. | Phase F: work order; no paid speech service; honest about where audio goes |
| 2026-12-16 | Booking chat polls every 10 s while open instead of pushing over the Phase E stream: chat is not time-critical, polling needs no extra open connection per booking, and the per-account stream cap stays free for live tracking. | Phase F: 8 GB laptop, simplicity |
| 2026-12-16 | Contact details are masked **before** a chat message is stored (phone numbers of 10+ digits, e-mail addresses and UPI IDs), so the original is never kept. Masking is best effort and the chat says so in its notice. | Phase F: keep contact and payment on the platform; privacy by design |
| 2026-12-16 | A chat belongs to the booking and its current professional. If the job passes to another professional, the earlier conversation is hidden from both professionals (and from the customer's current view); support sees all of it during a dispute. | Phase F: a customer's access notes should not reach a professional who never accepted |
| 2026-12-16 | Support reads a chat only while the booking is Disputed, after a confirmation. Every read is logged and the first read by each person is shown in the booking history. | Phase F: work order ("only inside a dispute"); transparency to both sides |
| 2026-12-16 | No chat translation: "Translation coming soon". No free, offline model covers Marathi within the free memory (docs/TRANSLATION_FEASIBILITY.md). | Phase F: work order condition not met |
| 2026-12-16 | The help assistant is rule-based and answers on the server in the page language. Medical and legal questions get fixed refusals, danger words always get the safety answer first, and optional local-model rewording is checked for faithfulness and never applied to safety or refusal text. Questions are not stored. | Phase F: work order; no medical or legal advice; no invented facts |
| 2026-12-18 | Razorpay runs in test mode only; the API refuses to start with a key that is not `rzp_test_`. The server makes the order and decides the amount, checks the checkout signature **and** fetches the payment before closing a booking, and a signed webhook settles the same way. The browser's "success" is never trusted. | Phase G: work order; no real money; never trust the frontend |
| 2026-12-18 | The Razorpay webhook is mounted outside the session routes (Razorpay cannot send our Origin or `X-SkillSetu-Request` header). It verifies its own HMAC on the raw body, is rate limited, stores only ids and the outcome (no payload, no payer contact) and is idempotent by event id. | Phase G: security model kept where it can apply |
| 2026-12-18 | Earnings ledger rows are written by a database trigger when a booking closes, not by each route, so cash, online, demo, auto-confirm and dispute closings are all covered once (UNIQUE booking and kind). | Phase G: one source of truth for payouts |
| 2026-12-18 | Only money collected online is owed to a professional. Cash is already with them and the demo UPI button collected nothing; both are shown but never paid out. Payouts are recorded by finance with a reference and reason; nothing is transferred by SkillSetu. | Phase G: "no real money moves" |
| 2026-12-18 | Receipts are numbered on first request and keep an immutable snapshot; they list only included and approved lines and the platform fee, and state they are not tax invoices (no GST registration). | Phase G: honest billing; academic project |
| 2026-12-18 | The platform fee is fixed on each booking when it is made and shown as its own line; it is 0 in the pilot and never mixed with advisory estimates or the professional's earnings. | Platform billing separate from advisory estimates (AGENTS.md) |
| 2026-12-18 | The demo UPI button is retired only when test keys are configured, so a team without keys can still demonstrate a full booking. | Phase G: work order item 3 |
| 2026-12-19 | Staff permissions live in one matrix (`permissions.ts`) that every staff route reads; the console asks the API what to show. A test walks every staff route for every role and fails on any route missing from the table. | Phase H: "enforce the four staff roles on the backend, with a permission-matrix test" |
| 2026-12-19 | Verifiers no longer read the bookings list, and finance reads bookings and receipts but cannot resolve disputes or read chats. This follows §7.11 exactly; earlier phases let every staff role read bookings. | §7.11 role table; least privilege |
| 2026-12-19 | Suspension ends sessions at once and moves open work rather than stranding it: a professional's offers and accepted jobs go to the next best match with a notice; a customer's not-started bookings are cancelled with no charge. Work in progress is left to support. Every suspension and reactivation needs a reason and records what it did. | Blueprint §7.9 and §9 (worker suspended with accepted jobs); "a human decides, with a recorded reason" |
| 2026-12-19 | A suspended person learns their account is suspended only after entering the right password; anyone else gets the ordinary error, so suspension status is not revealed to someone guessing. | Privacy and account-enumeration safety |
| 2026-12-19 | Physical verification is per application revision and per trade setting; electrical work requires it by default in the pilot. The rule is enforced by a database trigger for the running application as well as in the console, and visit notes stay private to staff. | FR-14/15; electrical safety risk; defence in depth |
| 2026-12-19 | Skills and localities are retired, never deleted, so history, bookings and approvals stay intact. Locality centres must lie inside the Pune metropolitan area. | Preserve existing data |
| 2026-12-19 | Analytics counts only database rows and marks how much comes from accounts on reserved domains (skillsetu.local and any .invalid domain). Finance sees money and booking figures; AI, verification and fraud figures are super admin only. | Honesty rules: real data only, synthetic labelled; §7.11 |
| 2026-12-19 | The audit log is a database view over the existing records rather than a second copy, so it cannot drift from what happened; sign-ins are hidden unless asked for. | One source of truth |
| 2026-12-19 | The web CSP is a fixed header that allows `'unsafe-inline'` scripts (Next's inline bootstrap) rather than a per-request nonce. Every other directive is strict, and Razorpay and OpenStreetMap are the only outside hosts. A nonce would force every page, the home page included, to render per request; that conflicts with the work order's static or cached home page and the 8 GB budget. The staff console, a plain SPA, gets `script-src 'self'`. | Phase I: "strict CSP" and "a static or cached home page" conflict for a statically generated Next app; recorded resolution |
| 2026-12-19 | Rate-limit counters live in an UNLOGGED table (migration 023). Measured: a counter update took about 37 ms waiting for a disk flush, so ten concurrent requests from one account queued behind each other (p97.5 above 900 ms). Unlogged, it takes 3.9 ms and p97.5 is under 115 ms. Losing the counters in a crash only restarts a one-minute window. | Phase I: p95 < 300 ms for match and bookings |
| 2026-12-19 | Routes outside the authenticated API (health, readiness, webhooks, unknown paths) get a small in-memory per-IP limit; unexpected errors are logged by class and database code only. | Phase I: "rate limits on every route", "no secrets or PII in logs" |
| 2026-12-19 | Pillow upgraded from 12.0.0 to 13.0.0 (79 advisories). Because AI-01's error-level analysis depends on JPEG re-encoding, the AI-01 tuning set was re-run before pinning: precision 0.944, recall 0.850, F1 0.895 and accuracy 0.94, unchanged. The blind set was not opened. | Phase I: pip-audit with no high findings; honesty about AI metrics |
| 2026-12-19 | The service worker shows a designed offline page for any SkillSetu page, but caches nothing else: no API responses, no personal data, no signed-in pages. | PWA without storing personal data on the device |
| 2026-12-19 | The virus scanner address is configuration (`CLAMAV_HOST`, `CLAMAV_PORT`). Compose keeps `scanner:3310`; the host-run API uses a loopback-only published port. | Phase I work order |
| 2026-12-19 | Booking history events stay stored under fixed English names (stable for audits and analytics) and are translated in the web app. A unit test scans the API for any event name without a translation. | Phase I: translate booking-history event names |
| 2026-12-19 | Browser specs share one staff session (the session lasts one hour), and a fresh sign-in waits for an unused authenticator code. Signing in separately in ten specs hit the sign-in limit and code-replay protection, both of which work as designed. | Reliable full-suite runs without weakening security |
| 2026-12-20 | Host: Oracle Cloud Always Free (ARM, 2 OCPU, 12 GB), the team's choice from docs/HOSTING_OPTIONS.md. Images are built on the server (ARM natively); `postgis/postgis` and ClamAV's Alpine image are x86-only, so production uses a PostGIS image built from the official postgres image plus the PostgreSQL project's package, and ClamAV's official Debian image. | Phase J: team choice, ₹0 |
| 2026-12-20 | Public sign-up verifies the e-mail only (Gmail app password). The phone is kept and shown as not verified, because SMS in India needs a paid DLT-registered provider. The API refuses this mode without SMTP, HTTPS and secure cookies. | Team decision (asked 20 Dec); honest labelling |
| 2026-12-20 | Free sslip.io addresses (site and staff) with Caddy's automatic HTTPS. Each address serves the API under /api, so cookies stay first-party and Strict SameSite works with no CORS. | Team decision (asked 20 Dec); zero cost; simpler security |
| 2026-12-20 | No demo accounts on the public server (their passwords are in the repository). Staff are created with fresh passwords and authenticator codes. | Security |
| 2026-12-20 | Reviews are stamped with the application clock that decides when they are published, not the database's. A date-dependent test failure exposed the mismatch. | Correctness |
| 2026-12-20 | Delivery-style tracking for the demo (team request): arrival banner, a moving scooter marker on a road route to a pin on the customer's area, one arrival estimate. The demo ride's route comes from the free OSRM router, sent only the two public area centres; real phone locations are never sent to any outside service and show a straight dashed line. Off in production (demo tools only). | Team request; privacy; no cost |
