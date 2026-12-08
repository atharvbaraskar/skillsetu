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

## 2. Demo accounts (local only, all on the reserved `.demo@skillsetu.local` domain)

| Role | Email | Password |
|---|---|---|
| Customer | customer.demo@skillsetu.local | DemoCustomer123! |
| Professional (electrician, Kothrud) | rahul.patil.demo@skillsetu.local | DemoWorker123! |
| Other professionals | `<first>.<last>.demo@skillsetu.local`, e.g. imran.shaikh, sanjay.jadhav, meena.shinde | DemoWorker123! |
| Applicant waiting for review | pooja.wagh.demo@skillsetu.local | DemoWorker123! |
| Staff (super admin) | admin.demo@skillsetu.local | DemoAdminPass2026! + code from `scripts/demo-staff-code.ps1` |

New sign-ups work too. Email and phone codes appear in a yellow **Development mailbox** box on the account page (`DEV_MAILBOX=on`, local only).

## 3. Ten-minute walkthrough

1. **Home page**: the trust-first message, the 8 trades and the verified professionals, who come from the database. Switch the language to हिंदी or मराठी.
2. **AI problem understanding**: type `My split AC is running but not cooling. I live in Kothrud`. The AI suggests AC service, the Filter care skill, normal urgency and the locality Kothrud. Then try the Marathi example `स्विचमधून ठिणगी येत आहे` to show the emergency safety warning.
3. **Explainable matching**: each card shows the reasons and the skill, trust, distance and experience bars. Only reviewer-approved professionals appear. New professionals carry a "New professional" badge instead of a made-up rating.
4. **Book**: sign in as the customer and book Rahul Patil from the electrician results (`My ceiling fan is making a grinding noise`). The booking appears in **My bookings** as Requested.
5. **Professional accepts**: in a second browser or private window, sign in as Rahul. **My jobs** shows the job, with the address hidden until he accepts. Click **Accept**.
6. **Start code at the door**: the customer's booking now shows a 4-digit start code. Rahul types it to start the job. A wrong code is refused.
7. **Extra work approval**: Rahul adds "Replace capacitor, 1 × ₹250" and clicks **Mark complete**. The customer must approve or decline the line before paying.
8. **Pay and review**: the customer pays (cash or simulated UPI; no money moves) and leaves a review. Rahul's trust score and earnings update.
9. **Staff verification**: in the staff console, open Verification, then Pooja Wagh, then Start review. Confirm each skill, write a reason and click Approve. Search electrical work in Deccan on the website: Pooja now appears. The audit history records every step.
10. **Monitoring**: the Overview shows counts, AI requests and customer corrections. The Bookings tab shows the lifecycle and lets staff resolve disputes.

## 4. Be honest about the scope

- Payments are simulated or cash-recorded. No payment gateway is connected.
- AI-03 is a lexicon baseline. It scored 0.917 top-1 on a small held-out set we wrote ourselves; see AI_EVALUATION_REPORT.md.
- AI-01 document screening, AI-02 video review, AI-04 fraud signals and live GPS tracking are not built yet.
- Seeded demo professionals were approved without uploaded evidence, and the approval reason says so. Real applicants use the onboarding wizard.

## 5. Checks

```powershell
npm run lint; npm run typecheck; npm test
node tests/marketplace/flow.mjs          # with the stack running and demo data loaded
npm run build --workspace @skillsetu/web
npx playwright test -c playwright.public.config.ts
Set-Location services/ai; py -3.13 -m unittest discover -s tests; py -3.13 -m app.evaluate data/problems_heldout.jsonl
```
