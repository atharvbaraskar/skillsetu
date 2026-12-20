# AI architecture: the SkillSetu brain

SkillSetu has five AI modules. Each is versioned, each produces advice for a person, and none of them approves, rejects, suspends or penalises anyone. Measured results are in docs/AI_EVALUATION_REPORT.md, one model card per module is in docs/model-cards/, and the sequences are in docs/DIAGRAMS.md.

## Where each module runs

| Module | Version | Runs in | Input | Output | Who acts on it |
|---|---|---|---|---|---|
| AI-01 document screening | `doc-v1`, signature `card-sig-1` | AI service (`documents.py`), called by the API's analysis worker | identity or certificate image, after virus scan and decryption | label (No obvious anomaly, Needs manual inspection, Suspicious anomaly, Insufficient quality), reasons, scores, near-duplicates, error-level heat map | the verifier |
| AI-02 skill-video review | `video-v2`, signature `vid-sig-1` | AI service (`video.py`), same worker | demonstration video | usability checks (visible, steady, continuous, activity), timestamped moments, duplicate-footage matches | the verifier, who marks the 10-item rubric |
| AI-03 problem understanding | `problem-lexicon-v2` (comparator `problem-ml-v1`; optional local model) | AI service (`problem.py`), called live by the API | the customer's problem text (typed or from browser speech) | trade, alternatives, skills, urgency, hazard advice, clarifying question | the customer, who confirms or changes the trade |
| AI-04 fraud signals | `fraud-rules-v1` | API (`fraud.ts`), periodic job | recorded events: bookings, cancellations, bills, reviews, AI-01/02 duplicates, location points | signals with severity, evidence and rule explanation | staff in the fraud queue, with a reason for every action |
| AI-05 trust and ranking | `trust-v1`, `match-v2` | API (`trust.ts`, `matching.ts`) | recorded facts about each professional's work | 0–100 trust score with factors; ranked, explained matches | customers choose; staff decide everything else |

## Evidence pipeline (AI-01 and AI-02)

1. **Upload.** The professional uploads a file. The API checks size and type (from the file's first bytes), scans it with ClamAV, encrypts it (AES-256-GCM) and stores it in private object storage.
2. **Queue.** Submission adds identity, certificate and video files to `onboarding.analysis_jobs`. Profile photos are not analysed.
3. **Screen.** The API's worker (`analysisTick`, every 15 seconds) takes one job, decrypts the file in memory and sends the bytes to the AI service over the private network.
   - It stores the result as an **advisory** finding (`verification.findings`, `advisory` always true) with the method version.
   - It stores a perceptual signature for duplicate checks (`verification.document_signatures`, `verification.video_signatures`). Signatures are compared only with other submitted evidence.
4. **Failure.** If the AI service is down or slow, the job is retried with a growing delay, up to a fixed number of attempts. After that it is marked failed, never passed. The verification queue then says screening is pending, and the verifier can still review manually.
5. **Order, not decide.** Suspicious or duplicate findings move a case up the verification queue. The verifier opens the evidence, sees the findings and heat map (AI-01) or timeline and rubric (AI-02), and records a per-skill decision with a reason. Trades that need it also require a physical check.

**Privacy:**
- ID documents and videos never leave the SkillSetu server: the AI service runs beside the API, and no external AI service is called.
- Aadhaar is not accepted, and identity numbers are never stored.
- Findings hold scores and reasons, not document text.

## Live path (AI-03)

`POST /market/interpret` → AI service `POST /v1/classify` with a 5-second timeout.
- The API stores only a keyed digest of the text with the result.
- If the AI service is unreachable or slow, the API answers `available: false`. The Find page then offers the trades for a manual choice, and matching continues without any AI call (`ai-outage.integration.ts`).
- The optional local model (Ollama) is off by default. It is asked only when the lexicon abstains or is unsure, and its answer must fit a strict schema.

## In-API modules (AI-04, AI-05)

- **AI-04** runs as a periodic job over recorded events. Seven explainable rules, with thresholds staff can change (with a reason):
  - urgent-booking burst;
  - repeated cancellations or no-shows;
  - bill far above the trade median;
  - many reviews between the same pair;
  - duplicate identity evidence (from AI-01);
  - duplicate demonstration footage (from AI-02);
  - impossible location jumps.

  A signal is a reason to look, never a verdict, and it never changes a trust score.
- **AI-05:**
  - trust-v1 is recomputed when the underlying facts change, and snapshots keep the history and the cause;
  - match-v2 ranks only eligible professionals.

  Formulas: docs/TRUST_SCORE_ALGORITHM.md and docs/MATCHING_ALGORITHM.md.

## Human oversight and monitoring

- **Every decision is a person's, with a recorded reason:** verification, physical checks, fraud actions, suspensions, disputes. The audit log shows all of them (staff console → Audit log).
- **Staff analytics show:** AI-03 request volume and correction rate (customers changing the suggested trade), verification turnaround, physical checks and fraud signals by rule.
- **Agreement:** verifiers' agreement with AI-02 rubric suggestions is measured (`GET /verification/video-agreement`).
- **Versions:** every finding and snapshot stores its method version, so a change of method is visible and older results stay explainable.

## What is not claimed

- No module is trained on real data, and none is calibrated: every score is a heuristic.
- AI-01 and AI-02 were evaluated on synthetic sets only. AI-02 does not identify trade tools.
- AI-03 was evaluated on a developer-written blind set. No speech accuracy is claimed.
- Details and numbers are in each model card's "Limits" section and in docs/KNOWN_LIMITATIONS.md.
