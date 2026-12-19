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

## AI-03 round 2, 9 December 2026 (measured)

The problem: "my water motor is not working" returned no trade and only one way forward. The fix has four parts:

- **Lexicon v2.** `problem-lexicon-v2` adds tank, pressure, termite, roof seepage, gas stove, scooter and other terms in all four languages.
- **Motor rule.** A pump or motor phrase puts plumbing first and electrical second, and asks "Is the motor humming or burnt (electrical), or running without lifting water (plumbing)?". The rule switches off when another trade's object is named, for example a washing-machine or ceiling-fan motor.
- **Three choices every time.** Every answer now carries exactly three trade suggestions. When the classifier cannot decide, the Find page says "Couldn't decide? Choose the trade below" above the full list of eight trades.
- **Optional Ollama stage.** `app/llm.py` is used only when `OLLAMA_URL` is set and the lexicon is unsure:
  - temperature 0, 4 s timeout, JSON schema output, strict Pydantic validation;
  - emails and digit runs are removed from the text before it is sent;
  - any failure falls back to the lexicon silently;
  - `method` records which path answered.

Round 2 is a new set of 78 sentences in `data/problems_round2.jsonl`: 21 en, 18 hi, 18 hinglish, 18 mr, plus 3 unlabelled gibberish lines. It focuses on motors and pumps, typos, and the gaps found in the trade list. `problems_heldout.jsonl` was not edited. The before column is `problem-lexicon-v1` at commit `b417606`. The after column is the working tree, run with Python 3.13 in `services/ai/.venv`.

| Set | Labelled | Top-1 before | Top-1 after | Top-3 before | Top-3 after | Answers without three choices, before → after |
|---|---|---|---|---|---|---|
| Development | 115 (+3 unlabelled) | 1.000 | 1.000 | 1.000 | 1.000 | 118 → 0 |
| Held-out | 48 | 0.917 | 0.958 | 0.979 | 0.979 | 48 → 0 |
| Round 2 | 75 (+3 unlabelled) | 0.493 | 1.000 | 0.560 | 1.000 | 78 → 0 |

Before the change, 29 of the 78 round-2 sentences returned no trade at all. On the held-out set two errors remain after the change: painter→carpenter and appliance→electrician. p95 latency is under 1.2 ms per sentence.

Read these numbers with care:

- **Round 2 is not independent.** I wrote round 2 and then tuned the lexicon on it. Its 1.000 shows the new phrases are covered. It does not measure accuracy on new text.
- **The held-out set is no longer fully blind.** I looked at it while checking label conventions, and two of its four errors disappeared after the lexicon change. Treat 0.958 as an upper bound.
- **The Ollama stage was not run against a real model.** It was tested only against a fake local server: valid answer, invalid answer, timeout and unreachable server. No model is installed on the development laptop.
- **These remain unfinished:** a frozen, independently written 300+ case set, urgency macro-F1 and a trained comparator. (All three were added later; see the blind-set section below.)

Reproduce from `services/ai`:

```
python -m app.evaluate data/problems_dev.jsonl
python -m app.evaluate data/problems_heldout.jsonl
python -m app.evaluate data/problems_round2.jsonl
python -m unittest discover -s tests -v
```

## AI-03 blind set and trained comparator, 9 December 2026 (measured once)

**Set.** `services/ai/data/problems_blind_v1.jsonl` has 312 cases: English 82, Hinglish 80, Hindi 75 and Marathi 75. Of these, 279 carry a trade and 33 are out-of-scope or vague, with no trade. Every case also has an urgency label. Labelling rules and styles are in `services/ai/data/BLIND_SET.md`.

It was committed in `99dffbc` before its first run. No text matches the older sets. It was run exactly once, with the command below, and nothing was tuned afterwards.

**Comparator.** `problem-ml-v1` (`app/ml.py`) uses TF-IDF character 2–5-grams with a class-balanced logistic regression (C=10). It abstains below probability 0.30. It is trained on the 196 dev and round-2 rows only, and every setting was fixed before the run. On the training data alone, 3-fold cross-validation gives 0.54.

**Hybrid.** Fixed in advance: the lexicon answers, and the ML answer is used only when the lexicon abstains.

The Ollama stage was off. Python 3.13 and scikit-learn 1.8.0 on the 8 GB development laptop. Raw output: `docs/test-output/ai03-blind-v1.json`.

| Method | Top-1 (279) | Top-3 | Abstention (all 312) | Out-of-scope or vague left without a trade | p50 / p95 latency |
|---|---|---|---|---|---|
| problem-lexicon-v2 | **0.867** | 0.914 (0.932 with the three chips shown) | 0.179 | 33/33 | 0.44 / 0.80 ms |
| problem-ml-v1 | 0.670 | 0.950 | 0.311 | 24/33 | 0.65 / 1.31 ms |
| Hybrid (lexicon, then ML) | 0.889 | 0.946 | 0.119 | 24/33 | 0.49 / 1.33 ms |

**Lexicon top-1 by language:**

| Language | Correct | Top-1 |
|---|---|---|
| English | 67/71 | 0.944 |
| Hindi | 61/68 | 0.897 |
| Hinglish | 61/72 | 0.847 |
| Marathi | 53/68 | 0.779 |

Most lexicon errors are abstentions: 23 of the 37 misses returned no trade. Marathi electrical and vehicle phrasing is the weakest area. The most frequent wrong answers are:

- mason → painter (damp walls)
- electrician → appliance-technician (fridge or AC voltage problems)
- mechanic → ac-technician ("car AC")

Mixed-problem sentences score 6/14 with every method.

**Urgency** (`problem-lexicon-v2`) has macro-F1 0.747:

| Class | F1 |
|---|---|
| normal | 0.938 |
| high | 0.609 |
| emergency | 0.694 |

11 of the 28 emergencies were rated normal, and 18 high-urgency cases were rated normal. This is the most important safety finding: urgency must stay advisory, and the safety text must not depend on it alone.

**Decision: keep `problem-lexicon-v2` live and do not ship the hybrid yet.** The hybrid adds 6 correct answers out of 279 (+2.2 points), a small difference on one set. It also gives a trade to 9 of the 33 requests that SkillSetu cannot serve, such as pest control or tutoring, where the lexicon correctly gave none. `problem-ml-v1` stays as the trained comparator and is not used by the API.

The choice among these three pre-registered options was made on this set. Any new variant, for example ML only above a higher confidence, must be judged on a new blind set (`problems_blind_v2`), not this one.

**Read with care:**

- **The 0.867 replaces 0.958 as the honest top-1 for new text.** The 0.958 came from a held-out set that had been looked at during tuning.
- **The set is blind to tuning but not to its author.** The same author wrote it and the lexicon. A teammate-written set would be stronger evidence.
- **The ML model is limited by data.** 196 training rows are too few for a fair test of trained classifiers. It needs several hundred real, consented customer descriptions.

Reproduce from `services/ai` (needs `pip install -r requirements-dev-lock.txt`):

```
python -m app.compare data/problems_blind_v1.jsonl
python -m unittest discover -s tests -v
```

## AI-05 request matching, 9 December 2026

`services/api/src/matching.ts` (`match-v1`) filters first (approved, reviewer-confirmed skill in the trade, available, inside the professional's radius) and then scores skill fit 40, trust 30 (Bayesian prior of 3.5 stars weighted as three reviews, so new professionals start neutral), distance 20 and experience 10. Each result returns its factor contributions and plain-language reasons. Unit tests cover eligibility exclusions, a better-skilled worker outranking a nearer one, cold-start neutrality and score bounds. The distance-only versus skill-and-trust comparison on labelled suitability judgements has not been run yet.

## Phase Q (15 December 2026): no model changes

Phase Q built the core product (booking, availability, policies, help, legal and area pages). No AI model, threshold or dataset changed, so no new evaluation was run. Book best match orders offers with the existing match ranking (match-v1); its ranking evaluation is planned for Phase C (AI-05). No frozen test set was opened.

## AI-01 document screening, 15 December 2026 (synthetic, blind set run once)

Method `doc-v1`; full description, thresholds, rejected approaches and limits are in [model-cards/AI-01.md](model-cards/AI-01.md). **All data is synthetic**: cards from `scripts/make_synthetic_ids.py`, marked SAMPLE, with invented names and no faces.

- Fixture source: team-authored generator, no licence or consent needed. The manifests have SHA-256 per image: tuning `services/ai/data/synthetic_ids_tune.jsonl` (seed 101, 80 base cards, 200 images) and blind `services/ai/data/synthetic_ids_blind.jsonl` (seed 202, 130 base cards, 310 images). The originals and all their variants stay in one set.
- Tuning used only the tuning set. The blind manifest was committed in f668459 before any analysis ran on it. The method was frozen in aa37f9c and the blind set was then run once (`cd services/ai && python -m app.evaluate_documents --set blind`). Its summary is committed as `services/ai/data/synthetic_ids_blind-summary.json`. Nothing was retuned afterwards.
- Hardware: the 8 GB Windows development laptop, CPU only, Python 3.13, OpenCV 4.14.0.94, NumPy 2.5.5, Pillow 12.0.0.

| Blind set (310 synthetic images) | Value |
|---|---|
| Flagging precision / recall / F1 (tampered + duplicate vs benign) | 0.960 / 0.800 / 0.873 (TP 72, FP 3, 90 positives, 160 negatives) |
| False-positive rate on clean cards | 0.008 (1 of 130) |
| Quality recall / false alarm | 1.0 / 0.0 |
| Recall by variant | copy-move 0.633, pasted text 1.0, duplicate 0.767 |
| Benign by variant | clean 0.992, recompressed 0.933 |
| Accuracy over the four expected outcomes | 0.932 |
| Latency p50 / p95 (no heat map) | 934 / 1146 ms |

**Tuning set (same command with `--set tune`):** precision 0.944, recall 0.850, F1 0.895, clean FPR 0.025, accuracy 0.94. Duplicate recall fell from 1.0 (tuning) to 0.767 (blind): the near-duplicate threshold sits close to where different cards start (closest different card 0.164 on the blind set), so the tuning margin was optimistic. This is reported, not fixed. Tuning against it would need a new blind set.

**Not measured:** real documents, human review time and agreement with verifiers. No reviewer has used the panel yet.

## AI-05 trust-v1 and match-v2 ranking evaluation, 15 December 2026 (synthetic, developer rubric labels)

Full method, factors and limits: [model-cards/AI-05.md](model-cards/AI-05.md).

- **Data.** `services/ai/data/ranking_eval_v1.jsonl` comes from `node scripts/make_ranking_eval.mjs` (seed 505). It holds 64 synthetic requests and 455 synthetic candidates.
- **Labels.** Suitability labels 0–3 follow `rubric-v1`; the counts are 91/95/194/75. The labels were committed in afa168c, before any ranker ran.
- **Who labelled.** The developer wrote the labels from a rubric. They are not independent human judges, and the rubric shares facts with trust-v1.
- **Command.** `node node_modules/tsx/dist/cli.mjs scripts/evaluate_ranking.ts`, which runs the production `rank()` and `computeTrust()`. The output is in `services/ai/data/ranking_eval_v1-results.json`.

| Ranker | Top-1 suitable | Precision@3 | NDCG@3 | Newcomer in top 3 |
|---|---|---|---|---|
| distance-only | 0.750 | 0.734 | 0.710 | 0.766 |
| skill-only | 0.750 | 0.802 | 0.733 | 0.609 |
| match-v1 | 0.828 | 0.766 | 0.779 | 0.531 |
| match-v2 | 0.906 | 0.797 | 0.787 | 0.641 |

**NDCG@3 difference, paired bootstrap with a 95 % interval:**
- match-v2 against distance-only: +0.076 (0.031 to 0.120).
- match-v2 against skill-only: +0.054 (0.006 to 0.115).
- match-v2 against match-v1: +0.007 (−0.016 to 0.032). This difference is **not significant**.

**Weight sensitivity.** Moving any single weight by ±10 points changed NDCG@3 by at most 0.03 and kept top-1 suitability between 0.844 and 0.906. Lowering the experience weight scored better, because the rubric ignores experience. **The weights were not changed**, since doing so would mean tuning on the evaluation set.

**Not measured:** real customer outcomes, and labels from independent people.

## AI-04 fraud-rules-v1, 15 December 2026 (synthetic scenarios, labels written first)

Full description, thresholds and limits are in [model-cards/AI-04.md](model-cards/AI-04.md).

**Data.**
- `node scripts/make_fraud_scenarios.mjs --set eval` (seed 404) creates 136 synthetic accounts and 427 bookings.
- The labels (fraud or not, per person) were committed in 689d8a4, before any rule ran.
- The set includes evasive fraud and honest-but-unusual people on purpose.

**Run.** On a disposable PostGIS, as the runtime role: `node node_modules/tsx/dist/cli.mjs scripts/evaluate_fraud.ts eval`.

| Rule | Precision | Recall |
|---|---|---|
| urgent_burst | 0.800 | 0.800 |
| repeat_cancellation | 0.917 | 0.846 |
| bill_outlier | 0.500 | 0.857 |
| review_pair | 0.833 | 0.833 |
| duplicate_identity | 0.833 | 1.000 |
| **All** | **0.761** | **0.854** |

**Other results:**
- 4 of 81 ordinary or near-threshold people were flagged (0.049), all by the bill rule.
- Detection over the set took 32 ms.
- The false alarms are the honest emergencies and large approved jobs the set was built to contain.
- The misses are the evasive cases.

**What was not done:**
- Thresholds were **not** tuned on this set.
- After the per-professional grouping change, the set was run once more to confirm that the subject-level results are identical. They are.
- Isolation Forest was not attempted: there is no real event data.
- No real outcomes are measured.

## AI-02 video-v2, 16 December 2026 (synthetic clips, two blind sets each run once)

Full method, rubric, limits and the COCO class check are in [model-cards/AI-02.md](model-cards/AI-02.md).

**Data.** `python scripts/make_synthetic_videos.py --set <name>`. Seeds: tune 301, blind 302, tune2 311, blind2 312. Each clip is a drawn workbench with a moving "hand" and tool; no people. Ground truth comes from the generation parameters. Every manifest was committed before its set was first run. The clips themselves are git-ignored and reproducible from the seed.

**Run.** From `services/ai`: `python -m app.evaluate_video --set <name>`. Results are in `data/synthetic_videos_<name>-results.json`.

| Set | Method | Labels | Problem flagged | Clean passed | Copies found | False pairs | Median / max ms |
|---|---|---|---|---|---|---|---|
| tune | video-v2 | 29/29 | 19/19 | 10/10 | 2/2 | 0/404 | 722 / 2011 |
| tune2 | video-v2 | 27/27 | 9/9 | 18/18 | 6/6 | 0/345 | 800 / 2002 |
| blind v1 (run once) | video-v1 | 34/36 | 23/24 | 12/12 | 1/3 | 0/627 | 583 / 1769 |
| **blind v2 (run once)** | **video-v2** | **37/37** | **24/24** | **13/13** | **4/4** | **0/662** | **662 / 1677** |

Blind v2 details:
- Every measurable rubric item agreed with the ground truth on every clip. There were no false alarms or misses for duration, visible, steady, continuous or activity.
- Abstention: quality 0.243, trade compatibility 1.000 (never assessed).
- Time-weighted segments: unusable precision 1.000, recall 0.976; activity precision 0.999, recall 0.916.
- Duplicate scores: the highest unrelated pair was 0.125; the lowest true copy was exactly 0.375, the threshold. There was **no margin**.

**Protocol note.** Blind v1 was run once with video-v1, and the per-clip errors were read. The method was then changed only on tune and the new tune2. Blind v2 was generated and its manifest committed before any run. Blind v1 is no longer a blind set.

**What was not done.**
- No consented real clips; the protocol above asks for them, split by performer.
- No reviewer agreement or review time. The agreement endpoint exists, but no real reviews do.
- No object or activity detector, because no available pretrained classes cover the trades' tools.
- Synthetic results are not real-world accuracy.

## AI-04 location_jump, 16 December 2026 (constructed cases only)

Phase E adds the `location_jump` rule to fraud-rules-v1 (thresholds and limits in [model-cards/AI-04.md](model-cards/AI-04.md)). It was checked on four constructed cases in `services/api/test/tracking.integration.ts`; these are tests, not an evaluation:

| Case | Expected | Result |
|---|---|---|
| Two separate jumps, each followed by staying put | flagged, count 2 | flagged, count 2 |
| One accurate spike out and back | not flagged | not flagged |
| The same jumps with 900 m accuracy | not flagged | not flagged |
| Simulated points | not flagged | not flagged |

No precision or recall is claimed: there is no labelled location data, real or synthetic. The Phase C fraud evaluation set has no location points, so its per-rule figures are unchanged.

## Phase F, 16 December 2026: voice input, help assistant and translation (no model trained or tuned)

**Voice input.** The microphone uses the browser's own Web Speech API (`en-IN`, `hi-IN`, `mr-IN`). We did not build or evaluate a recogniser, so **no accuracy is claimed**. The words it produces go into the same AI-03 pipeline as typed text, and the person can correct them before sending. Audio never reaches SkillSetu. The browser may use its vendor's speech service; the on-screen note says so.

**Help assistant `help-faq-v1`.** It is a set of keyword rules, not a model. Each of 10 topics has fixed answers in three languages. Keywords match whole words, or a word start where marked, so "pain" does not match "painter" and "आग" (fire) does not match "आगे" (ahead). Refusal rules (medical, legal) are checked first, then safety, then the best-scoring topic. Checked on **22 constructed questions** written alongside the rules (`services/api/test/chat-help.test.ts`): 22/22 go where intended. This is a regression check, not an evaluation: there is no held-out or real-user question set, so no accuracy figure is reported. Optional rewording through the local Ollama model is tested only against a stand-in server (`services/ai/tests/test_help.py`, 5/5). A rewording is kept only if it passes the API's faithfulness check (same numbers, no links, length 0.5–1.6×, same script, no new medical or legal words). It was not run against a real model because Ollama is not installed here.

**Chat translation.** Not built. No free, offline model covering Marathi fits within the free memory. Evidence and the conditions for adding it are in docs/TRANSLATION_FEASIBILITY.md.

## Phase G, 18 December 2026: no AI change

Payments, receipts and payouts use no AI method. No model, rule set, threshold or test set changed, and no frozen set was opened. The AI service was only started for the browser regression runs.

## Phase H, 19 December 2026: no AI change

Staff operations use no AI method. The new analytics page reports the AI-03 request volume and correction rate from logged requests (a correction is a customer choosing a different trade from the suggested one); it does not evaluate a model. No model, rule set, threshold or test set changed, and no frozen set was opened.

## Phase I, 19 December 2026: dependency upgrade recheck and outage behaviour

**Pillow 12.0.0 → 13.0.0** (security advisories). AI-01's error-level analysis re-encodes JPEG, so a new Pillow could shift its scores. Before pinning, the AI-01 **tuning** set was re-run (`cd services/ai && python -m app.evaluate_documents --set tune`): precision 0.944, recall 0.850, F1 0.895, accuracy 0.94, identical to the recorded figures. The blind set was not opened. AI unit tests: 58/58.

**AI outage.** `services/api/test/ai-outage.integration.ts` points the real AI clients at a refused port and at a server that never answers (budget 600 ms). Problem interpretation returns the manual trade list within the budget; matching and the help assistant keep working; document and video screening fail fast so their jobs retry later. Nothing is decided without the AI, and nothing waits on it to book. `tests/e2e/ai-outage.spec.ts` checked the Find page with the AI service stopped.

**End-to-end screening on real uploads.** `scripts/upload-check.ts` uploaded a synthetic tuning-set ID card and a demo-set video through the virus scanner and encrypted storage. After submission the API's worker produced advisory findings from AI-01 (`doc-v1`) and AI-02 (`video-v2`) in 33 s. No model, threshold or test set changed.
