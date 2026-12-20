# Phase Q: core product (catalogue, booking flow, availability, policies, help, legal, area pages)

**Branch** `pr/phase-q-core-product` → **base** `feat/phase-0-stabilise`. About 7,470 changed lines in 38 commits:
- about 1,465 lines of tests;
- 643 of content (help articles, legal drafts, 26 localities);
- 510 of synthetic dataset manifests.

**Larger than the 1,500-line guideline.** It was not split at the time. Phase B1 is already stacked on this branch, so splitting it now would change the history every later phase builds on. Please review it **commit by commit**: each commit is one self-contained step, in the order below.

## What
| Step | What it adds | Main files |
|---|---|---|
| Q1 consistency | One format for dates, prices and statuses; confirm dialogs; "Try again" on every error; a phone tab bar | `packages/ui/src/format.ts`, `kit.tsx` |
| Q2 catalogue | Settings with audit (migration 008); visit-charge bands and price cards (009); staff Catalogue editor | `services/api/src/catalogue.ts`, `apps/admin/src/Catalogue.tsx` |
| Q3 booking flow | Three-step booking (details, time, review) with a 10-minute slot hold; Book best match offers one verified professional at a time (up to 3 a round) with timeouts and reassignment; Search again | migrations 010–012, `dispatch.ts`, `booking-modal.tsx` |
| Q4 availability | Online and offline, weekly hours, daily cap and time off; only free one-hour windows are offered | `pro-availability.tsx`, `availability.ts` |
| Q5 policies | Cancellation terms and a visit charge after "On my way"; lateness and no-show; professional cancel with re-offer; auto-confirm and Payment due; cash recorded; rework once; two-way ratings with a publish rule and edit window | migration 013, `policies.ts`, `booking-policy.tsx` |
| Q6 help | Help centre with 12 articles in en/hi/mr and live rule numbers; help requests (014) with private messages, due times and closing with a reason; system requests; staff Support queue | `tickets.ts`, `help-centre.tsx`, `Support.tsx` |
| Q7 legal | Terms, Privacy, Cancellation and refunds, Partner terms, Community, Cookies in en/hi/mr, marked "Draft for an academic project; not legal advice" | `content/legal.ts` |
| Q8 area pages | 26 Pune locality hubs and 208 locality × trade pages per language, with live verified-professional counts, canonical, hreflang, JSON-LD and sitemap; unknown areas return 404 | `app/[locale]/pune`, `proxy.ts`, `content/localities.json` |
| Q9 consistency | API error messages in en/hi/mr following the page language; stale preview texts replaced; a content test keeps localities in step with the seed | `packages/ui/src/api.ts`, `tests/content.test.mjs` |
| Phase B preparation | Synthetic ID-card generator (every card marked SAMPLE, invented data), with tuning (seed 101) and frozen blind (seed 202) manifests committed before any analysis ran on them | `scripts/make_synthetic_ids.py`, `services/ai/data/synthetic_ids_*.jsonl` |

## Decisions
Recorded in the PRODUCT_BLUEPRINT decision log, 13–15 December 2026:
- the slot-hold length;
- offer windows and the 3-offer round;
- the visit-charge rule after "On my way";
- the 24-hour auto-confirm;
- the rating publish rule;
- support hours;
- area pages rendered on demand and cached for a day.

## Checks run (at the time; docs/TEST_REPORT.md, Phase Q)
- Typecheck, lint and unit tests pass.
- Integration 6/6 on a disposable PostGIS 16: catalogue, dispatch, policies, tickets, identity, onboarding.
- API flow 18/18 (`tests/marketplace/flow.mjs`).
- Full-stack browser suite 37/37, including booking flow, policies, help and catalogue.
- Public suite passes.

## Known limits at this phase
- Payments were simulated; Razorpay test mode came in Phase G.
- Chat came in Phase F.
- Reply and resolution due times count wall-clock hours.
- The legal pages have had no legal review.

🤖 Generated with [Claude Code](https://claude.com/claude-code)
