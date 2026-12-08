# AI evaluation register

At the Phase 1 checkpoint the v2 FastAPI service exposes liveness. No research module has a running inference endpoint or a measured result. The earlier 50/50 score belongs to a different legacy implementation and its bundled examples. The following protocols define what will count as evidence for the five presentation modules.

| Module | Dataset and split | Baseline and comparator | Required report |
|---|---|---|---|
| AI-01 document screening | Use licensed or team-authored synthetic documents. Keep an original and all transformations in the same partition. Include benign recompression, edits, blur and duplicates. | Evaluate quality/OCR and duplicate checks first. Evaluate tamper classifiers only with representative labelled data. | Precision, recall, F1, false positives by transformation, processing time, unreadable cases and observed human-review time where reviewers participate. |
| AI-02 video review | Obtain permission for safe demonstration clips. Split by performer and source clip. Annotate trade relevance, timestamps, visibility and ambiguous cases. | Compare technical-quality checks with frame-sampled object/activity evidence. Evaluate relevance separately from quality. | Agreement with reviewers, class-level errors, false alarms, abstention, latency and representative unsupported activities. |
| AI-03 problem interpretation | Team-authored examples across eight trades in English, Hindi, Marathi and Hinglish. Freeze 300+ held-out cases independently from development data and paraphrases. | Keyword rules versus a trained multilingual classifier. Include mixed symptoms and out-of-scope problems. | Top-1/top-3, urgency macro-F1, coverage and abstention, p50/p95 latency, per-language errors and correction flow. |
| AI-04 anomalies | Generate documented synthetic booking sequences with both benign peaks and unusual bursts, cancellations and prices. Split by scenario family or time. | Rules versus a statistical anomaly method when enough representative observations exist. | Precision, recall, false positives, alert volume and investigator disposition. Preserve the original score after dismissal for audit. |
| AI-05 trust and ranking | Freeze requests, eligible candidate sets and independent suitability labels. Include new and established workers, missing history and ineligible candidates. | Compare distance-only, skill-only and versioned combined ranking on the same candidates. | Top-1 suitability, Precision@K, NDCG@K, cold-start exposure, sensitivity to weights, factor explanations and latency. |

For each run record fixture source, consent/licence, manifest hash, split, label instructions, method version, configuration, seed, hardware, commit and exact command. Keep private evidence out of reports and Git. A human agreement or time-saving claim requires actual reviewer observations. Report synthetic results as synthetic. Reserve customer-facing accuracy or trust claims until the corresponding measurements exist.

## AI-03 baseline, 9 December 2026 (measured)

`services/ai/app/problem.py` (`problem-lexicon-v1`) is a transparent multilingual lexicon classifier behind `POST /v1/classify`. It returns a trade, alternatives, skill slugs from `onboarding.skills`, symptoms, urgency with reasons, hazard safety guidance, a clarifying question and a heuristic (not calibrated) score. The API logs only a keyed digest of the text. When the service is down the API answers `available:false` and the customer picks the trade manually.

| Set | Cases | Top-1 | Top-3 | Notes |
|---|---|---|---|---|
| Development (`data/problems_dev.jsonl`) | 115 labelled + 3 unlabelled | 1.000 | 1.000 | Written while building the lexicon. Shows coverage only, not accuracy. |
| Held-out (`data/problems_heldout.jsonl`) | 48 (24 en, 8 hi, 8 hinglish, 8 mr) | 0.917 | 0.979 | Written separately and evaluated once, without tuning. Errors: electrician→carpenter, carpenter→mason, painter→carpenter, appliance→electrician. |

p95 latency was under 0.5 ms per request on the development container. Both sets are developer-authored and synthetic. The 300+ case independent set, urgency F1 and a trained comparator are still required. Reproduce with `python -m app.evaluate data/problems_heldout.jsonl` from `services/ai`.

## AI-05 request matching, 9 December 2026

`services/api/src/matching.ts` (`match-v1`) filters first (approved, reviewer-confirmed skill in the trade, available, inside the professional's radius) and then scores skill fit 40, trust 30 (Bayesian prior of 3.5 stars weighted as three reviews, so new professionals start neutral), distance 20 and experience 10. Each result returns its factor contributions and plain-language reasons. Unit tests cover eligibility exclusions, a better-skilled worker outranking a nearer one, cold-start neutrality and score bounds. The distance-only versus skill-and-trust comparison on labelled suitability judgements has not been run yet.
