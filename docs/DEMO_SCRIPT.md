# SkillSetu demo: run it and show it

## 1. Start everything (Windows PowerShell, from the repo root)

Back up the v2 database first if it holds data you care about. Migration 004 only adds the `marketplace` schema. It does not change existing accounts, applications or evidence.

```powershell
Set-Location 'C:\Users\Admin\Desktop\skillsetu_v2'
npm ci
$env:COMPOSE_PARALLEL_LIMIT = '1'      # avoids running out of memory on Windows
docker compose -p skillsetu_v2 up -d --build --wait --wait-timeout 300
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/init-demo.ps1
```

`init-demo.ps1` adds a demo-administrator TOTP secret to `.env` if one is missing, then loads the demo data. You can run it again safely: it skips anything that already exists.

Open:

- **Website**: http://127.0.0.1:3000/en. Use `127.0.0.1`, not `localhost`, because the secure session cookie is tied to that origin.
- **Staff console**: http://127.0.0.1:5174. It is not linked from the website.

## 1b. Low-memory laptop (8 GB): run the apps on the host

Run only the database and AI service in Docker, and the three apps on Windows. Use separate terminals and do not run `docker compose down -v`.

```powershell
docker compose -p skillsetu_v2 up -d --no-deps db ai
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/run-api-host.ps1 -Migrate   # applies 004-007, keeps data
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/run-api-host.ps1            # API on 127.0.0.1:4100
Set-Location apps/web; npx next build; $env:NODE_OPTIONS='--max-old-space-size=300'; npx next start --hostname 127.0.0.1 --port 3000
Set-Location apps/admin; npx vite build; npx vite preview --host 127.0.0.1 --port 5174 --strictPort
```

After changing the AI service, rebuild only that service: `docker compose -p skillsetu_v2 build ai`, then `docker compose -p skillsetu_v2 up -d --no-deps ai`. `scripts/demo-staff-code.ps1` works without the api container: it falls back to the host. Close other apps before running browser tests. If every API call starts taking 10 s and returning 503, the database is stuck: restart Docker Desktop.

## 2. Demo accounts (local only, all on the reserved `.demo@skillsetu.local` domain)

| Role | Email | Password |
|---|---|---|
| Customer | customer.demo@skillsetu.local | DemoCustomer123! |
| Professional (electrician, Kothrud) | rahul.patil.demo@skillsetu.local | DemoWorker123! |
| Other professionals | `<first>.<last>.demo@skillsetu.local`, e.g. imran.shaikh, sanjay.jadhav, meena.shinde | DemoWorker123! |
| Applicant waiting for review | pooja.wagh.demo@skillsetu.local | DemoWorker123! |
| Staff (super admin) | admin.demo@skillsetu.local | DemoAdminPass2026! + code from `scripts/demo-staff-code.ps1` |

New sign-ups work too. Email and phone codes appear in a yellow **Development mailbox** box on the account page (`DEV_MAILBOX=on`, local only).

## 3. Ten-minute college demonstration (five AI modules and the whole marketplace)

**Before the audience arrives (about 5 minutes):**
- API, web, admin and AI running (section 1 or 1b), plus storage for the videos: `docker start skillsetu_v2-storage-1`.
- Loaded once, in advance:
  - the demo video applicants (`scripts/run-api-host.ps1 -SeedVideo`);
  - the fraud scenarios (Phase C walkthrough);
  - one screened identity upload (Phase B walkthrough steps 1–2, which need the scanner; stop it afterwards).
- Two browser windows: the customer `customer.demo@skillsetu.local` and the professional `rahul.patil.demo@skillsetu.local`.
- A third tab on the staff console, signed in (`scripts/demo-staff-code.ps1` gives the code).

All demo data is synthetic and labelled so.

| Time | Show | Say |
|---|---|---|
| 0:00 | Home page in English, then मराठी | "A Pune marketplace where every listed professional has skills a person checked." |
| 0:40 | **AI-03.** On Find, type `स्विचमधून ठिणगी येत आहे` (or tap the microphone), then `my water motor is not working` | Safety advice first; three trade choices; a clarifying question. "Advisory: you confirm the trade. 0.867 top-1 on a 312-case blind set; Marathi is the weakest language." |
| 1:40 | **AI-05 matching.** The ranked cards: skill, trust, distance and experience bars with reasons; a "New professional" badge | "Only approved, available professionals inside their radius can appear. The score only orders them. Newcomers start neutral." |
| 2:20 | Book Rahul Patil (`My ceiling fan is making a grinding noise`), pick a window | Slot hold, one offer at a time, re-offer if declined |
| 2:50 | Professional window: **Accept**, **On my way** (allow location, or **Simulate travel (demo)**) | Customer window: live map, ETA, chat with phone numbers masked |
| 3:40 | Professional types the customer's start code, adds "Replace capacitor ₹250", **Mark complete** | Customer approves the extra line, pays (cash or demo UPI; Razorpay test mode once keys are set), downloads the **Receipt (PDF)**, leaves a review |
| 4:40 | **AI-05 trust.** Professional Overview: trust score with six factors and "why it changed"; the public trust page | "Built only from recorded facts; review tone is a labelled estimate; never used to penalise anyone." |
| 5:20 | **AI-01.** Staff console → Verification: a case with "Suspicious anomaly", **Show heat map**, a near-duplicate link | "Screening orders the queue. A verifier decides, with a reason. Synthetic evaluation only." |
| 6:20 | **AI-02.** Case V0003: same footage as another applicant; **Watch and mark the rubric**: timeline, click-to-seek moments | "Checks the video is usable and original; it does not judge skill or identify tools." |
| 7:10 | **Physical check.** An electrician's case: Approve is blocked until a passed visit is recorded | "The database enforces it too." |
| 7:40 | **AI-04.** Fraud signals: open "Same demonstration footage (AI-02)" or a bill outlier; **Investigate** with a reason | "A reason to look, not proof. Nothing is suspended automatically." |
| 8:30 | **Operations.** Payouts ("No real money moves"), Analytics (the synthetic-data notice), Audit log filtered to today | Every decision is kept with who, when and why |
| 9:20 | **Honesty slide.** docs/KNOWN_LIMITATIONS.md | Synthetic evaluations, test-mode payments, no SMS, a free-tier host |

Backup if the AI service fails live: stop it and describe a problem. Find says automatic suggestions are unavailable and offers the trades by hand, and booking still works. That is itself part of the design (`ai-outage` tests).

## 3b. External demo: one booking from sign-up to review (about 8 minutes)

For visitors who want to see the product as a customer would use it. One new customer, one electrician, one job from start to finish, with the live map in the middle. Everything shown is synthetic and the screens say so.

**Before the audience arrives (10 minutes):**
- The stack is running (section 1b) and the laptop is online: the map tiles come from OpenStreetMap.
- As Rahul, check that **Overview → Online for urgent jobs** is switched on. Then the customer can book **"As soon as possible"**, so the visit, the work and the payment all happen today, as in a delivery app. A scheduled booking would take the next free window, often tomorrow, and the receipt would then show a booked time later than the work.
- **Window 1 (customer):** an ordinary browser window on http://127.0.0.1:3000/en, signed out. Pick **Kothrud** with the area chip next to the logo.
- **Window 2 (professional):** a private (incognito) window signed in as Rahul Patil, `rahul.patil.demo@skillsetu.local` / `DemoWorker123!`, on **My jobs**. A private window keeps the two sign-ins apart.
- Put the two windows side by side, or switch with Alt+Tab.
- Have a fresh email address ready for the sign-up, for example `yourname.demo1@skillsetu.local`. Each demo needs a new one. The sign-up limit is 8 per 15 minutes.
- Backup: the recorded run (below) in case the laptop or network fails.

| Time | Window | Do | Say |
|---|---|---|---|
| 0:00 | Customer | Home page; switch to मराठी and back | "SkillSetu: verified local professionals in Pune, in three languages." |
| 0:30 | Customer | **Log in → Create account**: name, email, mobile, password, accept the terms | "Sign-up is checked with a one-time code by email." |
| 1:00 | Customer | Type the email code, **Verify**; then the phone code, **Verify** | Locally the codes appear in the yellow *Development mailbox* box, because no email is sent in local mode. "On the hosted pilot the code arrives by real email." |
| 1:40 | Customer | Find: type `My ceiling fan is making a grinding noise`, **Find help** | "The AI suggests the trade, here Electrical work. It's advisory: you can change it. Then it ranks verified electricians near Kothrud and explains why." |
| 2:30 | Customer | **Book** on Rahul Patil: address, then **As soon as possible**, **Next: review** | "Book for now, or pick a time slot for later. A clear price before booking: the visit charge, waived if the work is done, and the cancellation rule." |
| 3:00 | Customer | **Confirm booking** | "The request goes to Rahul. Only he sees it, and he has a deadline to accept." |
| 3:20 | Professional | **Accept** on the new request | The customer's card now shows Accepted and a **start code**. |
| 3:40 | Professional | **On my way** → *Go without sharing* → **Simulate travel (demo)** | "On a phone he would share his live GPS, only with this customer and only until he arrives. For the demo we simulate the ride, and the screen says so." |
| 4:00 | Customer | **My bookings**: the tracking panel | "Like a food-delivery app: *Arriving in 15 min*, and the scooter moves along the road to your area's pin, with the distance by road counting down. The pin is your area, not your house. Location points are deleted after 24 hours." The ride takes about a minute; let it run, and tap the round button to fit the whole route. |
| 5:00 | Professional | **Arrived** | Customer card: "Your professional has arrived. Share the start code at the door." |
| 5:20 | Professional | Type the customer's 4-digit start code, **Start job** | "The start code proves he is really at your door before work begins." |
| 5:40 | Professional | Add `Replace fan capacitor`, ₹250, *Parts*, **Add for approval**; then **Mark complete** | "Extra work never appears on the bill without the customer's approval." |
| 6:10 | Customer | **Approve** the capacitor line; the bill shows ₹299 + ₹250 = ₹549 | "Pay after the job, against an itemised bill." |
| 6:40 | Customer | **Pay with UPI (demo)**, then **Receipt (PDF)** | "Demo payment: no money moves. Online payment uses Razorpay in test mode once the keys are added. The receipt shows when it was booked for, when the work was completed and when it was paid." |
| 7:10 | Customer | **Leave review**: 5 stars and a sentence, **Submit review** | "Reviews come only from real, paid bookings, and they feed the professional's trust score." |
| 7:40 | Professional | **Overview**: trust score and earnings | "Every number is explained, and nothing is decided automatically about him." |

**If something goes wrong:**
- No map tiles (no internet): the distance and arrival time still update, and the page says the tiles could not load.
- "Too many requests": wait one minute. Each account is limited to 120 requests a minute.
- Rahul not listed: check the area chip says Kothrud and the trade is Electrical work.

**Recorded backup.** This command plays the same journey in two browser windows and records it:

```powershell
$env:DEMO_RECORD='demo-recording'; $env:DEMO_PACE_MS='1500'
npx playwright test -c playwright.stack.config.ts tests/e2e/demo-journey.spec.ts --reporter=line --retries=0
Remove-Item Env:DEMO_RECORD, Env:DEMO_PACE_MS
```

`demo-recording/` (not in Git) then holds:
- `1-customer-view.webm` and `2-rahul-professional-view.webm` (they play in Chrome or VLC); rename the `page@….webm` files;
- 18 numbered screenshots;
- the receipt PDF.

On an 8 GB laptop with other programs open, record only the customer's window and cap the test runner's memory:
`$env:DEMO_RECORD_PRO='off'; $env:NODE_OPTIONS='--max-semi-space-size=2 --max-old-space-size=384'`.

**The road route** for the demo ride comes from the free OSRM router (`ROUTING_URL` in `.env`). Only the two public area centres are sent, never anyone's GPS. Without internet, or with `ROUTING_URL=off`, the ride moves in a straight dashed line instead.

Without the two settings it is an ordinary browser test of the whole journey.

**Real email codes.** To show a code arriving in a real inbox, put your own Gmail app password in `.env` yourself:
- `OTP_PROVIDER=smtp`
- `SMTP_HOST=smtp.gmail.com`, `SMTP_PORT=587`
- `SMTP_USER`, `SMTP_PASS` and `MAIL_FROM`

Then restart the API and sign up with a real inbox you can open on screen. In this mode every email code goes out by email, so a `@skillsetu.local` address would receive nothing. Never paste the app password into chat or Git. On 22 December Gmail accepted the app password on the development laptop (a sign-in check that sends nothing); a code arriving in an inbox has not been confirmed yet, so test it once before the audience arrives. Use an email and a phone number that have no account yet: for a registered email or phone, sign-up deliberately sends nothing. The phone code still appears in the development mailbox, because there is no SMS provider.

## 4. Be honest about the scope

- **AI-01 and AI-02** are evaluated on synthetic data only, and each blind set was run once. There are no consented real documents or clips yet. AI-02 does not identify trade tools.
- **AI-03** scores 0.867 top-1 on a 312-case developer-written blind set. Urgency misses some emergencies, so safety text never depends on it. No speech accuracy is claimed; the browser does the speech recognition.
- **AI-04 and AI-05** are explainable rules and formulas, not trained models, and they are uncalibrated. match-v2 is not measurably better than match-v1 on the synthetic set.
- **Money:**
  - payments are cash, a demo UPI button, or Razorpay **test mode** (the live test-key run is pending);
  - payouts are recorded, never transferred;
  - receipts are not tax invoices.
- **Phones** are not verified on the public pilot (no SMS provider). Local development shows codes in the development mailbox.
- **SOS** does not contact anyone. It records a report for staff and points to 112.
- **Demo professionals** were approved without uploaded evidence, and their approval reason says so.

## 5. Checks

```powershell
npm run lint; npm run typecheck; npm test
node tests/marketplace/flow.mjs          # with the stack running and demo data loaded
npm run build --workspace @skillsetu/web
npx playwright test -c playwright.public.config.ts
sh scripts/run-e2e-stack.sh                # full-stack browser specs, one file at a time (stack on 127.0.0.1)
Set-Location services/ai; py -3.13 -m unittest discover -s tests; py -3.13 -m app.evaluate data/problems_heldout.jsonl; py -3.13 -m app.evaluate data/problems_round2.jsonl
```

## Phase Q walkthrough (about 8 minutes)

Accounts: customer `customer.demo@skillsetu.local` / `DemoCustomer123!`, painter `meena.shinde.demo@skillsetu.local` / `DemoWorker123!`, staff `admin.demo@skillsetu.local` / `DemoAdminPass2026!` with the code from `scripts/demo-staff-code.ps1`. All data is synthetic.

1. **Book best match.** As the customer, open Find, describe "bedroom wall paint is peeling", choose Hadapsar, tap **Book best match**. Walk the three steps: details, a free one-hour window, review (visit charge "waived when the work is done", the hold countdown). Confirm.
2. **Offer and accept.** In a second browser sign in as Meena. The offer shows "Accept by …". Accept; the customer now sees the start code.
3. **Policies.** As Meena tap **On my way**. As the customer tap Cancel: the dialog names the visit charge before anything happens. Keep the booking.
4. **Help request.** On the booking tap **Get help**, pick "Payment or bill", send. Show "Support will reply by …".
5. **Support queue.** In the staff console open **Support**: urgent first, due times, the booking timeline. Reply with "Wait for the requester", then show **New reply** and "Waiting for your reply" on the customer side in Marathi (`/mr/help/requests`). Close with a reason.
6. **Help centre and legal.** Open `/hi/help`, search "स्टार्ट कोड". Open Cancellation and refunds: the minutes come from the live settings. Show the "Draft for an academic project; not legal advice" line.
7. **Area pages.** Open `/en/pune/hadapsar/painter`: the live count of verified painters who serve Hadapsar, the price card and nearby areas. `/en/pune/nowhere` returns 404.

## Phase B walkthrough: AI-01 document screening (about 5 minutes)

Needs storage and scanner for uploads: `docker compose up -d storage scanner` (stop them afterwards, they use a lot of memory). Run the AI service on the host: `cd services/ai; .venv\Scripts\python -m uvicorn app.main:app --host 127.0.0.1 --port 8100`. Make the synthetic cards: `python scripts/make_synthetic_ids.py`. Every card says SAMPLE and NOT VALID.

1. **Upload.** Sign in as a new professional and upload `services/ai/data/synthetic_ids/tune/<n>_pasted.jpg` as the identity document. Submit.
2. **Screening.** Within about 15 s the staff queue shows the case first with "Suspicious: check first".
3. **Findings.** Open the case. The panel reads "Suspicious anomaly, AI-01 · doc-v1 · advisory, not a decision", with the reason "One area has almost none of the camera noise…". Tap **Show heat map**: the pasted name is outlined in cyan.
4. **Duplicate.** As a second professional upload `<m>_clean.jpg`, and as a third the matching `<m>_duplicate.jpg`. The third case lists "Possible same card in other applications" with an **Open that case** button.
5. **Human decision.** Start review, then request information or reject with a written reason. Point out that AI-01 never changed the case status by itself.
6. **Evaluation.** Show docs/model-cards/AI-01.md: synthetic blind-set numbers, the duplicate recall drop, and why there is no OCR.

## Phase C walkthrough: trust score, ranking and fraud signals (about 7 minutes)

API, web and admin running as in section 1; no storage or scanner needed. The synthetic fraud scenarios are already in the dev database (`node scripts/make_fraud_scenarios.mjs --set demo`, then apply `services/ai/data/fraud_scenarios_demo.sql` with psql as the database owner).

1. **Trust breakdown.** Sign in as meena.shinde.demo@skillsetu.local. On Overview, "Your trust score" shows 72/100 with six factor bars, including "Tone of review comments (estimate)". The change line names the last cause (for example a new review), and the History chart shows earlier scores.
2. **Public trust page.** Tap **Public trust page**, or open the profile and tap **Trust score 72/100** (`/mr/professionals/<id>/trust` in Marathi). It shows only checked facts and says it is "not a government certificate or a licence". Use **Share this page**.
3. **Ranking.** As the customer, describe a problem and look at the results: each card's reasons include the trust score. Show docs/model-cards/AI-05.md: match-v2 is better than distance-only and skill-only, not measurably better than match-v1, and the weights were not tuned on the evaluation set.
4. **Dispute outcome.** In the staff console, resolve a disputed booking: an outcome (customer, professional or shared) is required. Only "customer" lowers the professional's dispute factor.
5. **Fraud queue.** Open **Fraud signals**. Point out "a reason to look, not proof" and that nothing is suspended automatically. Open a high-severity "Duplicate identity evidence (AI-01)" signal: the evidence and **Open case** links.
6. **Act with a reason.** On an urgent-booking burst choose **Investigate** and type a reason, then **Escalate**. Sign in as support: the signal now waits for a super-admin. As super-admin, **Dismiss** it (for example, a real emergency) and confirm; the history shows every step with its reason.
7. **Rules and thresholds.** Show the thresholds panel and **Change** (it needs a reason and is kept in the settings history), then docs/model-cards/AI-04.md: per-rule precision and recall on synthetic data, with honest false alarms such as a real flood emergency.

## Phase D walkthrough: AI-02 video review (about 6 minutes)

Run the AI service on the host as in Phase B. Start only storage: `docker start skillsetu_v2-storage-1`, or `docker compose up -d storage` the first time. Then start the API with `powershell -ExecutionPolicy Bypass -File scripts/run-api-host.ps1 -SeedVideo`. That adds three synthetic applicants (V0001, V0002, V0003) with generated workbench clips, labelled synthetic, in local storage only. Within about 30 s the worker has analysed them. Make the clips first, if they are missing, with `python scripts/make_synthetic_videos.py --set demo`.

1. **Recording tips.** Sign in as a new professional, reach the demonstration step and read the four tips (switch to हिन्दी or मराठी).
2. **Queue.** In the staff console open **Verification**. V0003 is first, tagged "Suspicious: check first"; V0002 "Needs inspection"; V0001 "No obvious anomaly".
3. **Finding.** Open V0003. The video finding reads "AI-02 · video-v2 · advisory, does not judge skill". The reason is the same footage or scene as another application, 38 % of keyframes.
4. **Watch and mark.** Tap **Watch and mark the rubric**. The timeline shows usable, unusable and activity parts. Tap a moment (for example "Hands-on activity") and the player jumps there. **Open that case** goes to V0001. Point out "Trade compatibility: not assessed" and why (model card: COCO has no trade tools).
5. **Rubric.** Mark all ten items. The five machine items show the AI suggestion, and the other five are for the reviewer only, including the safe setup for the trade. Write a note and save. The case status has **not** changed: the skill decision is still made in the case with a reason.
6. **Fraud signal.** Open **Fraud signals** (the rules run every 10 minutes; a super-admin can run them now): "Same demonstration footage (AI-02)" with both case links. Nothing was suspended.
7. **Evaluation.** Show docs/model-cards/AI-02.md: blind v1, then v2 on a fresh blind set; the weakest copy exactly at the threshold; synthetic only, no consented clips yet.

Stop storage afterwards to free memory: `docker stop skillsetu_v2-storage-1`.

## Phase E walkthrough: live tracking and earnings (about 6 minutes)

API (`scripts/run-api-host.ps1`, which turns on `DEMO_TOOLS`), web and AI running as in section 1b; no storage needed. Use two browser windows: the customer, and a demo professional such as prakash.gaikwad.demo@skillsetu.local (mechanic, Katraj).

1. **Book and accept.** As the customer, book the professional for a time in Katraj. As the professional, accept it under **Jobs**.
2. **Consent.** Tap **On my way**. The dialog says who sees the location, until when, and that points are deleted after 24 hours. Choose **Share location** and allow it in the browser. The card says "Sharing your live location… Keep this page open while you travel."
3. **Customer map.** In the customer's **My bookings**, the card shows the live map: OpenStreetMap with attribution, the customer's area as a circle (never the exact address), the marker, "About x km away in a straight line. Estimated arrival around…", and "Live from the professional's phone".
4. **Simulate travel (demo).** On a laptop without real travel, tap **Stop sharing**, then **Simulate travel (demo)**. The customer's map updates by itself (Server-Sent Events) and is labelled "Simulated travel (demo), not real GPS".
5. **Arrival ends it.** Tap **Arrived**: the map disappears, the stages show "arrived", and the server refuses further points. Point out that a professional can also choose **Go without sharing**; the stages and the estimate still work.
6. **Earnings.** As the professional, open **Earnings**: earned this week, all time, waiting for the customer, and commission ₹0 ("none in the pilot"). Switch to **By month**, use **Show as table** and **Export CSV**. Open **Job history** for the reviews received.
7. **Fraud rule.** In the staff console, open **Fraud signals** → rules: "Impossible location jumps" with its thresholds. Simulated points never count, and the evidence keeps no coordinates (model card AI-04).

## Phase F walkthrough: voice, chat and the help assistant (about 6 minutes)

API (`scripts/run-api-host.ps1`), web, admin and AI running as in section 1b. Use Chrome or Edge on a laptop with a microphone (Firefox shows the fallback note instead). Two browser windows: a customer, and a demo professional such as prakash.gaikwad.demo@skillsetu.local.

1. **Speak the problem.** Switch the page to मराठी, open **Find a professional** and tap the microphone. The note says the browser turns speech into text and SkillSetu receives only the text. Say "पंख्यातून आवाज येतो" and the words appear in the box. Edit them if needed, then tap **Find help**. Mention that in Firefox the same tap shows a polite note and typing works as before.
2. **Chat after acceptance.** Book the professional. There is no **Messages** button yet; it appears once the professional accepts. As the customer, open **Messages** and send "Call me on 98765 43210". It shows as "[phone hidden]" with a toast: the number was never stored. Point out "Translation coming soon" and the notice that support can read the chat only in a dispute.
3. **Unread and reply.** As the professional, open **Jobs**: the card says **Messages** with a badge. Reply; within 10 seconds the customer's open chat shows it.
4. **Support only inside a dispute.** After the job is started, completed and disputed, open the staff console → **Bookings** → **Disputed** → **Read chat**. A confirmation explains that the read is logged and both sides are told. The booking history now says "Support read the chat for the dispute". (Before the dispute, the same request is refused.)
5. **Help assistant.** Open **Help** and use the assistant: tap **The start code**, then type "can I pay by UPI?" Each answer has links. Type "which medicine for a shock": it refuses medical advice and gives 112 and 108. On the Hindi page, type "रसोई में गैस की गंध आ रही है": the safety answer comes first.
6. **Honesty points.** The help answers are fixed text from our help pages, not a person. Optional rewording by a local model is off by default and labelled when used. Chat translation was not built because no free offline model covers Marathi on this machine (docs/TRANSLATION_FEASIBILITY.md).

## Phase G walkthrough: payments, receipts and payouts (about 6 minutes)

API, web, admin and AI running as in section 1b. **No real money moves at any step.**

1. **Without test keys (default).** As a customer, finish a booking with a demo professional (accept, start with the code, complete). The bill shows the lines and, if the platform fee setting is above 0, a separate "SkillSetu platform fee" line. Tap **Pay with UPI (demo)** or **I paid cash**. The job closes.
2. **Receipt.** Tap **Receipt (PDF)**. Open the file: number `SSR-2026-…`, approved lines only, the platform fee ("none in the pilot"), the method, and "not a tax invoice". Switch to हिन्दी: the button reads **रसीद (PDF)**. As the professional, the same receipt is in **Job history**.
3. **Earnings and payouts.** As the professional, open **Earnings** and scroll to **Payouts**: owed to you (online only), paid out, cash you collected (already with you) and demo UPI (nothing collected).
4. **With Razorpay test keys** (set `RAZORPAY_KEY_ID=rzp_test_…`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` in `.env`, restart the API). The demo button is gone; tap **Pay online (test mode)**. Razorpay Checkout opens in test mode; pay with a Razorpay test card or test UPI ID from Razorpay's documentation. The server checks the signature and the payment before the booking closes; the history says "Paid online (Razorpay test mode, no real money moved)". Close Checkout instead and a toast says nothing was charged.
5. **Finance.** In the staff console open **Payouts**: the professional now appears under **Owed to professionals**. **Prepare payout**, then **Mark paid** with a reference such as `TEST-UTR-001` and a reason. Cancel a second payout with a reason to show its jobs return to "owed". Every decision shows who and when. **Bookings → Closed → Receipt** downloads the same PDF for staff.
6. **Honesty points.** Test mode only (live keys are refused). The browser cannot mark a payment as paid. Payout "Mark paid" records a transfer made outside SkillSetu. Webhooks need a public URL, so on a laptop the checkout verification alone settles the payment.

## Phase H walkthrough: staff roles, people, physical checks, analytics and audit (about 7 minutes)

API, web and admin running as in section 1b. Sign in to the staff console as the demo super admin.

1. **Roles.** The menu shows every page for a super admin. Explain that a verifier sees only Overview, Verification, Fraud signals and Professionals, and that the API refuses the rest (the permission-matrix test checks 300 route and role pairs).
2. **Physical check.** Open **Catalogue**: Electrical shows "Physical check: required". Open **Verification**, open an electrician's case and point to the **Physical verification** panel. **Approve** is disabled with an explanation. Schedule a visit, then **Record outcome** as Passed with notes; Approve becomes available. (A plumbing-only case needs no visit.)
3. **People.** Open **Customers**, search for a test customer, open the record: masked contacts, a Synthetic tag, bookings, history. Write a reason and **Suspend…**: the confirmation says the person is signed out, which bookings are cancelled and that they can appeal within 14 days. Then **Reactivate…** with a reason.
4. **Audit log.** Open **Audit log**, choose Area: Accounts, type part of the reason, **Apply filters**: both decisions with who, when and why.
5. **Analytics.** Open **Analytics**: the notice says almost all bookings come from demo, test or scenario accounts. Point to acceptance, completion, AI correction rate, verification turnaround, fraud by type and **Show as table**.
6. **Catalogue.** Show the **Skills** and **Pune localities** lists; editing a locality to retired removes it from new choices without touching existing bookings.
7. **Honesty points.** Nothing is suspended automatically; every decision has a reason and is in the audit log. Analytics counts only real rows and labels synthetic data.

## Phase I walkthrough: security, speed and offline (about 5 minutes)

1. **Headers.** In the browser's developer tools, open any page's response headers: Content-Security-Policy, X-Frame-Options DENY, Permissions-Policy. The staff console's policy allows scripts only from itself.
2. **Speed.** Show `node scripts/perf.mjs` output (TEST_REPORT): at 10 concurrent connections, matching and the bookings list answer with p97.5 under 115 ms. Explain the rate-limit counter fix in one sentence.
3. **Install.** In Chrome, use "Install SkillSetu" from the address bar; it opens in its own window with shortcuts to Find and My bookings.
4. **Offline.** In developer tools set Network to Offline and open My bookings: the SkillSetu offline page in three languages with **Try again**. Nothing personal was stored on the device.
5. **AI down.** Stop the AI service and describe a problem on Find: "Automatic suggestion is unavailable right now", choose the trade by hand, and matching still works.
6. **Booking history in Marathi.** Switch a customer's bookings page to मराठी: the history line is translated.
7. **Uploads.** Show `scripts/upload-check.ts` output: the antivirus test file is caught, files are encrypted at rest, and the screening findings arrive after submission.
