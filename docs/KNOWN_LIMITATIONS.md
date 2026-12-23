# Known limitations

An honest list of what SkillSetu does not do, or has not proven, as of 20 December 2026. Each item says why, and what would close it.

## Evidence and AI
| Limitation | Why | What would close it |
|---|---|---|
| AI-01 has only been evaluated on synthetic ID cards | Real identity documents need consent and careful handling | A consented, redacted real set; measure reviewer time saved |
| AI-02 has only been evaluated on synthetic clips; it does not identify trade tools | No consented real demonstration videos; no detector covers the tools | At least 20 consented real clips per the work order; a tool detector if one exists |
| AI-03 top-1 is 0.867 on a developer-written blind set; Marathi is weakest (0.779); urgency misses some emergencies | One author; no real customer text | A teammate-written or real, consented set (`problems_blind_v2`) |
| AI-04 location-jump rule was checked on constructed cases only; no Isolation Forest | No real event data | Labelled real incidents |
| AI-05 trust and match are uncalibrated heuristics; match-v2 is not significantly better than match-v1 on the synthetic set | Developer-written rubric labels | Independent relevance judgements |
| No speech recognition was built; the browser's own service is used | No free model for Marathi fits this laptop | Measure accuracy, or a provider with consent |
| Chat translation is not offered | No free offline model covers Marathi within the memory | docs/TRANSLATION_FEASIBILITY.md |

## Product and operations
| Limitation | Why | What would close it |
|---|---|---|
| Sign-up never says that an email or phone number is already registered; it sends no code and shows a hint instead | Privacy: the page must not reveal who has an account | None needed; by design |
| Real email codes through Gmail are configured on one laptop; delivery to an inbox is not yet confirmed | Needs the user's own app password and a real inbox | One sign-up with a real inbox |
| Phones are not verified on the public pilot | SMS in India needs a paid, DLT-registered provider (team decision) | An SMS provider |
| Payments are Razorpay **test mode**; the live test-key run is still pending | No test keys supplied yet | Add test keys to `.env` and run a payment |
| Payouts are only recorded; no money is transferred | Pilot rule: no real money moves | A payout provider and a registered business |
| Refunds are a note for support, not automated | Out of pilot scope | Razorpay refunds in test mode |
| Live location works only while the professional's page is open | A web app has no background location | A native app |
| One API process: live updates, jobs and limits are in-process or in PostgreSQL | Simplicity on an 8 GB laptop and a free server | Redis or a queue if the API runs as several processes |
| Legal pages (terms, privacy) are drafts without legal review | Academic project | Review by a qualified person before real users |
| Support hours and contact details are pilot placeholders | No staffed support | A real support rota |
| The hosted deployment is prepared but not yet running | Waiting for the Oracle machine | docs/DEPLOYMENT_GUIDE.md |
| Oracle may reclaim an idle Always Free machine | Free-tier policy | Pay-as-you-go account (no charge within free limits), or watch usage |
| Backups stay on the same server until someone copies them | Free tier, no second site | Regular off-server copies (runbook) |
| Accessibility is checked automatically (axe on every page template, 390 px layouts), not by manual keyboard or screen-reader testing | Time | Manual keyboard passes and testing with screen-reader users |

## Data
- All demonstration data is synthetic and labelled so. Staff analytics state how much of each window comes from demo, test or scenario accounts.
- There is no real-user evaluation of the marketplace. Every number in docs/TEST_REPORT.md is from automated tests or synthetic sets.
