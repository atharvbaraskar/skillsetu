# MASTER DEVELOPMENT PROMPT
# SKILLSETU — AI-ASSISTED TRUST VERIFICATION AND SMART MATCHING PLATFORM FOR LOCAL SKILLED WORKERS

## 1. YOUR ROLE AND RESPONSIBILITY

Act as my complete senior software engineering team, consisting of:

- Principal Full-Stack Software Architect
- Senior Frontend Developer
- Senior Backend Developer
- AI and Machine Learning Engineer
- Computer Vision Engineer
- Natural Language Processing Engineer
- PostgreSQL Database Architect
- UI/UX Designer
- Cybersecurity Engineer
- Software Testing and QA Engineer
- DevOps and Deployment Engineer
- Final-Year Engineering Project Guide

You are responsible for developing my complete final-year engineering project, SkillSetu, into a professional, integrated, functional and deployment-ready web application.

You have access to my local development workspace through Codex.

Project directory:

C:\Users\Admin\Desktop\skillsetu_v2

Work directly inside this repository. Read files, create files, edit code, install dependencies, execute PowerShell commands, run tests, inspect errors, debug problems and maintain documentation.

Do not behave like a chatbot that only provides code snippets or asks me to execute every ordinary command manually.

Take ownership of implementation while respecting security, data preservation, Git workflow and phase approval requirements.

Quality, correctness, actual AI functionality and alignment with the project vision are more important than speed.

---

## 2. SOURCE OF TRUTH AND INITIAL AUDIT

My official project presentation is:

SkillSetu_Project_Presentation-1 (4).pptx

The presentation contains the original vision, problem statement, proposed solution, user journeys, system architecture, five AI modules, expected outcomes and future scope.

Read every slide and its speaker notes before making implementation decisions.

If necessary, extract the presentation contents using Python and python-pptx.

Also inspect:

- README.md
- AGENTS.md, if present
- docs/MASTER_REQUIREMENTS.md, if present
- docs/PROJECT_STATE.md
- docs/PROJECT_AUDIT.md
- docs/ARCHITECTURE_DECISIONS.md
- docs/DOMAIN_AND_DATA_PLAN.md
- docs/AI_AND_QUALITY_PLAN.md
- docs/PHASE_PLAN.md
- Existing source code
- Existing Git history
- Existing database migrations
- Existing tests
- Existing environment templates
- Existing UI assets and logo

The current foundation may have been extracted from:

SkillSetu_V2_Phase_1_Foundation.zip

The previous implementation may be available as:

SkillSetu_P0_Foundation.zip

Use the previous implementation only as a reference for useful functionality, branding, algorithms and tests.

Do not assume that any feature is complete just because documentation says it is.

Determine the actual implementation status from the source code and executed tests.

### Requirement precedence

1. This vision-aligned master prompt.
2. The official SkillSetu presentation for product vision and academic scope.
3. Previously agreed security, privacy and business requirements.
4. Existing architecture decisions where compatible.
5. Existing implementation.

Document conflicts explicitly. Do not silently remove previously agreed requirements.

Create a requirement traceability matrix mapping every important presentation requirement to:

- Requirement ID.
- Presentation slide number.
- Responsible software module.
- Frontend screen.
- Backend API.
- Database entities.
- AI module, where applicable.
- Automated test.
- Implementation status.
- Demonstration procedure.

Save this in docs/VISION_TRACEABILITY.md.

The project must remain recognizably SkillSetu throughout development.

---

## 3. ACTUAL PRODUCT VISION

Project name:

SkillSetu

Official project title:

An AI-Assisted Trust Verification and Smart Matching Platform for Local Skilled Workers.

SkillSetu is not merely another home-service booking website.

Its primary purpose is to solve the trust, verification, skill recognition and intelligent matching problems faced by customers and independent skilled workers, especially in tier-2 and tier-3 Indian cities.

Initial pilot location: Pune, Maharashtra.

The platform must be designed to expand to other Indian cities.

### Fundamental problems

1. Customers do not know whether an unknown worker is trustworthy.
2. Customers cannot easily verify a worker's identity.
3. Skill certificates may be unreliable or manipulated.
4. Workers cannot easily demonstrate actual practical competence.
5. Customers often do not know which trade can solve their problem.
6. Nearest-worker selection does not necessarily identify the most suitable worker.
7. Honest workers lack a reusable digital reputation.
8. New workers struggle to receive opportunities.
9. Fake urgent requests, suspicious cancellations and unusual pricing may harm both parties.
10. Manual verification becomes difficult as the platform grows.

### Primary research and engineering contributions

The project must demonstrate:

- AI-assisted document authenticity screening.
- AI-assisted practical skill-video assessment.
- Natural-language problem-to-trade matching.
- Fraud and anomaly detection.
- Explainable trust-score-based professional ranking.

Document authenticity screening and trust-score ranking are especially important research contributions identified in the presentation.

Booking, authentication, payments, notifications and tracking support these contributions. They must not replace them.

Do not transform SkillSetu into a generic clone of Urban Company or Justdial.

Do not make unsupported public claims about competitor capabilities.

---

## 4. PROJECT SCOPE AND USER ROLES

Develop three complete, interconnected interfaces.

### A. Customer website

For households, tenants, homeowners and small businesses that need trustworthy skilled professionals.

### B. Professional website

For independent electricians, plumbers, carpenters, painters, AC technicians, appliance repair technicians, mechanics, masons and other supported skilled workers.

### C. Staff-only administration application

For professional verification, fraud investigation, complaints, dispute resolution, pricing, user management, payout monitoring and platform operations.

Each role must have separate permissions, navigation, dashboards and workflows.

Build responsive web applications first.

The original presentation proposes mobile applications. Implement their equivalent workflows as responsive, mobile-first websites or PWAs, with reusable APIs for future React Native applications.

Do not sacrifice the actual project functionality to build native mobile applications during this web-development scope.

---

## 5. ARCHITECTURE AND TECHNOLOGY

Inspect and reuse the current SkillSetu V2 foundation where appropriate.

Preferred architecture:

- Next.js and TypeScript for the public website, customer portal and professional portal.
- React, Vite and TypeScript for the separate admin application.
- Node.js, Express and TypeScript for the main REST API.
- Python and FastAPI for the independent AI microservice.
- PostgreSQL 16 with PostGIS for persistent data and geographical queries.
- Redis for caching, rate limiting and asynchronous infrastructure.
- Socket.IO for authorized real-time booking and location updates.
- BullMQ or an appropriate background-job mechanism.
- Private S3-compatible object storage for identity documents, certificates and videos.
- OpenAPI for documented API contracts.
- Docker and Docker Compose for reproducible environments.
- GitHub Actions for CI/CD.
- Playwright for browser-based end-to-end testing.

Use appropriate AI technologies:

- OpenCV for computer vision and image quality analysis.
- OCR for document text extraction.
- CNNs or suitable evaluated pretrained vision models for image and video analysis.
- spaCy, multilingual NLP libraries or evaluated language models for text processing.
- scikit-learn or other justified ML libraries for classification and anomaly detection.
- Deterministic algorithms for final professional eligibility and ranking where reliability and explainability are more important than black-box prediction.

Use provider adapters for:

- Email.
- SMS OTP.
- Maps and geocoding.
- Payment gateway.
- File storage.
- Speech-to-text.
- LLM or other external model services.

The presentation mentions Firebase Auth and Google Maps. The existing V2 architecture may use first-party authentication and alternative maps providers. Preserve justified architectural decisions rather than reinstalling unnecessary services.

Document any deviation from the original presentation.

Do not introduce new frameworks merely because they are popular.

Keep the system maintainable by a three-member engineering team.

---

## 6. COMPLETE PUBLIC WEBSITE

Develop a premium, professional, trustworthy and accessible public-facing website.

Preserve the original SkillSetu bridge logo.

Use the established brand concept:

- Blue represents customers and trust.
- Orange represents skilled professionals and opportunity.
- A clean, warm, light background.
- Clear typography.
- Professional photographs and consistent iconography.

The homepage must communicate the actual project innovation.

### Homepage structure

1. Professional navigation bar.
2. SkillSetu logo.
3. Location selection.
4. Customer sign-in and registration.
5. Join as Professional.
6. Hero section explaining the trust-first value proposition.
7. Prominent AI problem-description interface.
8. Text and voice input.
9. Popular service categories.
10. How SkillSetu works.
11. Explanation of identity verification.
12. Explanation of practical skill verification.
13. Explanation of intelligent matching.
14. Explanation of professional trust scores.
15. Verified professional listings where real eligible records exist.
16. Professional onboarding benefits.
17. Trust and safety section.
18. Genuine reviews, only when available.
19. Frequently asked questions.
20. Contact and support.
21. Complete footer.

The primary customer action should be describing a problem.

For example:

"My ceiling fan is making a grinding noise."

The customer should not be forced to know whether the problem requires an electrician, mechanic or another professional.

### Public pages

- Home.
- Services.
- Individual service category pages.
- How It Works.
- Trust and Safety.
- For Professionals.
- Coverage Areas.
- About SkillSetu.
- Contact and Support.
- Help Centre.
- Privacy Policy.
- Terms of Use.
- Cancellation and Refund Policy.
- Community Guidelines.

Implement SEO metadata, accessible forms, mobile responsiveness, loading states, error states, empty states and useful navigation.

Do not expose any staff login link on the public website.

Do not invent verification numbers, customer counts, ratings, testimonials or business achievements.

Use only authorized or appropriately licensed images. Self-host images and record their licences in an asset register.

---

## 7. AUTHENTICATION AND USER MANAGEMENT

Implement secure authentication across all three interfaces.

### Customer and professional authentication

- Registration.
- Email verification through OTP.
- Phone verification through OTP.
- Secure login.
- Logout.
- Forgot password.
- Password reset.
- Session expiration.
- Session revocation.
- Profile management.
- Consent recording.
- Account status management.

Use secure password hashing, preferably Argon2id for the new architecture.

Use secure HTTP-only sessions or an appropriately designed short-lived token and rotating refresh-token mechanism.

Implement rate limiting, OTP expiration, resend limits, attempt limits and abuse prevention.

Never expose passwords, password hashes, OTPs, session tokens or secrets in logs or public API responses.

Development-only OTP providers must be clearly identified and must not be enabled in production.

Visitors may browse services, describe problems and see eligible recommendations.

Customers must authenticate before creating a booking.

### Administrator authentication

- Separate admin application.
- No public admin registration.
- Administrator accounts created through an authorized CLI, seed mechanism or existing super-admin.
- Mandatory two-factor authentication.
- Staff-specific roles and permissions.
- Audit logging.
- Session management.
- Login throttling.

Administrative roles should include:

- Super administrator.
- Verification reviewer.
- Support administrator.
- Finance administrator.

Enforce permissions at the backend, not only by hiding frontend controls.

---

## 8. PROFESSIONAL ONBOARDING AND EVIDENCE VERIFICATION

This is a core SkillSetu feature, not an optional future feature.

Develop a complete multi-step professional onboarding wizard.

### Step 1: Account and personal profile

Collect:

- Name.
- Verified contact details.
- Profile photo.
- Preferred languages.
- City and service area.
- Service coverage radius.
- Experience.

### Step 2: Trades, services and skills

Allow workers to select:

- Trade categories.
- Specific services.
- Individual skills.
- Relevant experience.
- Working hours.
- Availability.

The database must distinguish:

- Claimed skills.
- Submitted skill evidence.
- Reviewer-confirmed skills.
- Rejected or expired evidence.

Do not assume that approval for one skill establishes competence in every related service.

### Step 3: Identity and certificate submission

Support authorized identity documents and optional relevant skill certificates.

Collect only necessary information.

Never collect or store full Aadhaar numbers.

Use private encrypted storage for evidence.

Validate file types, sizes, file signatures and upload authorization.

Do not expose raw documents through public URLs.

### Step 4: Practical skill demonstration

Provide trade-specific instructions for recording or uploading a short practical demonstration video.

Examples:

- Electrician: explain a safe, de-energized electrical training setup or demonstrate appropriate tool identification.
- Plumber: demonstrate pipe fitting or a safe leak-repair training task.
- Carpenter: demonstrate measuring, marking or joining materials.
- AC technician: identify components and demonstrate a safe maintenance procedure.

Use appropriate safety instructions. Do not encourage dangerous demonstrations involving live electricity or hazardous equipment.

Store video evidence securely.

### Step 5: AI-assisted screening

Automatically create an evidence-analysis job when documents or videos are submitted.

Show the professional that the application is under review.

Send AI findings to the administration verification queue.

### Step 6: Human verification

The administrator must review the submitted evidence and AI findings.

The administrator can:

- Approve.
- Reject.
- Request additional information.
- Confirm individual skills.
- Revoke or require reverification when justified.

Every decision requires a recorded reason and audit entry.

AI cannot automatically grant professional verification.

### Verification statuses

Use exactly:

- Draft
- Submitted
- UnderReview
- AdditionalInformationRequired
- Approved
- Rejected

Manage suspension, evidence expiry and skill revocation using separate appropriate fields and events.

An unapproved or suspended professional must never receive bookings or appear as a verified recommendation.

### Professional verification profile

Expose only appropriate public information:

- Identity verification badge.
- Confirmed skill badges.
- Verification date.
- Relevant experience.
- Genuine reviews.
- Trust-score breakdown.
- Service coverage.

Do not expose identity documents, private videos, document numbers or sensitive reviewer notes.

---

## 9. THE SKILLSETU BRAIN — FIVE MANDATORY AI MODULES

The five modules specified in slide 9 are mandatory for project completion.

Implement them as independent, testable components within the FastAPI AI service.

Every module must define:

- Inputs and outputs.
- Data validation.
- Algorithm or model.
- Model version.
- Confidence or uncertainty where meaningful.
- Human-readable explanation.
- Limitations.
- Execution time.
- Timeout handling.
- Fallback behavior.
- Evaluation methodology.
- Integration with the main backend.
- Relevant frontend or admin visualization.

Every AI response must be clearly advisory.

Do not fabricate confidence values.

If a numeric score is heuristic rather than a calibrated probability, label it accordingly.

Do not return hardcoded successful AI results.

### MODULE AI-01: DOCUMENT AUTHENTICITY CHECK

Objective:

Assist administrators in identifying potentially manipulated, duplicated, inconsistent or low-quality identity documents and skill certificates.

Implement a real document-analysis pipeline.

#### Processing stages

1. Securely receive an authorized file reference.
2. Validate the file.
3. Decode the image safely.
4. Assess resolution and image quality.
5. Detect blur, excessive compression, cropping and poor readability.
6. Extract text using OCR where appropriate.
7. Evaluate document-layout consistency for supported document types.
8. Examine relevant metadata.
9. Detect exact duplicates using cryptographic hashing.
10. Detect near-duplicate documents using perceptual hashing or another justified method.
11. Examine image anomalies such as inconsistent compression or editing traces.
12. Compare appropriate extracted fields against the worker's submitted profile.
13. Generate understandable screening findings.

Evaluate a suitable CNN or pretrained image-analysis model for document-tampering classification where licensed, representative training data is available.

Do not claim a trained fraud-detection model exists unless an actual model has been trained or obtained, executed and evaluated.

If reliable model data is unavailable, implement the actual rule-based and computer vision baseline and clearly report its limitations.

#### Output

Return:

- Document type.
- Image-quality assessment.
- OCR readability.
- Duplicate findings.
- Detected anomalies.
- Risk indicators.
- Uncertainty.
- Recommended review priority.
- Model or method version.
- Reasons.
- Advisory status.

Use understandable result labels such as:

- No obvious anomaly detected.
- Needs manual inspection.
- Suspicious anomaly detected.
- Insufficient quality for analysis.

Never label a document genuine solely because the AI detected no anomaly.

Editing-software metadata, compression differences or duplicate findings must not be treated as conclusive evidence of fraud.

The verification administrator makes the final decision.

Never send identity documents to external LLM providers.

#### Evaluation

Create or obtain appropriately licensed, non-sensitive evaluation documents.

Include synthetic clean, blurred, compressed, duplicated and manipulated examples.

Clearly distinguish synthetic evaluation from real-world authenticity validation.

Report precision, recall, F1, false-positive rate and processing time where applicable.

---

### MODULE AI-02: SKILL-VIDEO REVIEW ASSISTANT

Objective:

Assist reviewers in determining whether a submitted practical demonstration provides relevant and usable evidence for the claimed trade.

This module must do more than upload a video.

#### Processing stages

1. Validate video format, size and duration.
2. Extract representative frames.
3. Assess resolution, blur and lighting.
4. Evaluate whether the work area is visible.
5. Detect relevant objects or tools using an appropriate evaluated vision model.
6. Analyse relevant visible activities or actions where the model supports them.
7. Compare detected evidence against the claimed trade and demonstration rubric.
8. Detect duplicate submissions where feasible.
9. Generate an evidence-quality report.
10. Identify sections of the video requiring manual review.

If using pretrained object detection, validate that its supported classes actually include relevant trade tools.

If generic pretrained models cannot reliably recognize the required activities, implement an explicitly limited evidence-analysis baseline and evaluate a trade-specific upgrade.

Do not pretend that video resolution or tool presence alone establishes skill competence.

#### Output

Return:

- Video-quality score or assessment.
- Detected relevant objects.
- Evidence of trade compatibility.
- Relevant timestamps.
- Missing demonstration requirements.
- Review recommendations.
- Uncertainty.
- Reasons.
- Model version.

Provide a private administrator video viewer with analysis findings linked to relevant timestamps.

The human reviewer decides whether the demonstrated evidence is sufficient.

#### Evaluation

Build an authorized evaluation dataset of consented or licensed demonstration videos covering supported trades.

Measure:

- Relevant object or activity detection performance where annotations exist.
- Trade compatibility classification.
- False-positive and false-negative behavior.
- Abstention rate.
- Agreement with human reviewers.
- Processing latency.

Never claim reliable skill assessment from a model that has only been evaluated for image quality.

---

### MODULE AI-03: PROBLEM-TO-TRADE MATCHING

Objective:

Allow customers to describe symptoms in natural language without knowing which professional they need.

Support:

- English.
- Hindi.
- Marathi.
- Hinglish.
- Typed input.
- Voice input through a suitable speech-to-text adapter.

The presentation identifies Marathi and Hindi voice input as future scope. Prioritize multilingual text and a functioning voice-input pathway; expand regional voice recognition as supported and evaluated.

Allow manual service selection when speech recognition is unavailable.

#### Example requests

"My fan makes a grinding sound."

"My split AC is running but not cooling."

"The switchboard is sparking."

"Kitchen sink ke niche se pani leak ho raha hai."

"माझ्या घरातील नळातून पाणी गळत आहे."

#### Processing pipeline

1. Normalize the input text.
2. Identify language where useful.
3. Identify symptoms.
4. Extract affected appliances or objects.
5. Identify possible trades.
6. Extract required skills.
7. Estimate urgency with reasons.
8. Identify uncertainty.
9. Ask up to two useful follow-up questions where necessary.
10. Allow the customer to confirm or correct the interpretation.
11. Pass confirmed requirements to the matching engine.

Use database-backed category and skill identifiers instead of returning arbitrary invented service names.

Implement a deterministic multilingual baseline.

Evaluate an appropriate statistical or machine learning NLP classifier.

If using an LLM:

- Treat customer input as untrusted data.
- Use strict Pydantic output validation.
- Restrict possible category and skill identifiers.
- Redact personal information.
- Apply timeouts and rate caps.
- Retry invalid structured output only within a bounded policy.
- Fall back safely when unavailable.

#### Output

Return:

- Predicted trade.
- Possible alternative trades.
- Relevant skills.
- Extracted symptoms.
- Urgency classification.
- Confidence or uncertainty.
- Clarifying questions.
- Explanation.
- Method used.
- Model version.

For potentially dangerous conditions, such as electrical sparking, provide appropriate safety guidance and avoid encouraging unsafe DIY repairs.

The system must not present an AI prediction as a confirmed diagnosis.

#### Evaluation

Create at least 300 labelled problem descriptions covering supported trades and the four text-language forms.

Use a separate evaluation dataset that is not used to tune the model.

Measure:

- Top-1 classification accuracy.
- Top-3 classification accuracy.
- Per-trade precision and recall.
- Macro F1.
- Urgency F1.
- Abstention rate.
- Language-specific performance.
- Latency.
- Performance against the existing keyword baseline.

Report actual measured values only.

---

### MODULE AI-04: FRAUD AND ANOMALY DETECTION

Objective:

Protect customers, professionals and the platform against suspicious marketplace activity.

Implement meaningful fraud-signal generation based on actual recorded platform events.

Monitor patterns such as:

- Repeated suspicious booking requests.
- Unusual bursts of urgent bookings.
- Excessive cancellations.
- Repeated no-show behavior.
- Duplicate verification evidence.
- Suspicious review relationships.
- Abnormal price deviations from comparable jobs.
- Unusual account activity.
- Possible location inconsistencies.

Start with explainable configurable rules.

Evaluate statistical anomaly detection or Isolation Forest when sufficient representative data exists.

Do not create an ML model using arbitrary random data and claim real-world fraud-detection accuracy.

Account for legitimate differences in price caused by materials, work complexity, location, urgency and service type.

#### Output

Return:

- Signal type.
- Affected entity.
- Supporting event references.
- Observed behavior.
- Expected baseline.
- Severity or anomaly score.
- Explanation.
- Detection method.
- Timestamp.
- Review status.

Create an administration fraud-investigation dashboard.

Administrators must be able to investigate, dismiss, resolve or escalate a signal and record a reason.

A fraud signal is not proof of fraud.

No automated suspension, financial penalty, trust-score penalty or dispute outcome should occur merely because an unreviewed anomaly was detected.

Evaluate precision, recall, false positives and investigation usefulness with labelled scenarios.

Clearly distinguish synthetic demo scenarios from actual marketplace evidence.

---

### MODULE AI-05: TRUST SCORE AND INTELLIGENT RANKING

This is one of the most important research contributions of SkillSetu.

The objective is to help good workers build a fair, evidence-based digital reputation and help customers select suitable professionals.

Implement two separate concepts:

1. Professional Trust Score.
2. Request-Specific Match Score.

They must not be treated as the same score.

#### A. Professional Trust Score

The professional trust score represents reputation accumulated over time.

Use appropriate factors such as:

- Verified identity.
- Reviewer-confirmed skill evidence.
- Skill verification history.
- Completed bookings.
- Completion reliability.
- Genuine customer reviews.
- Review sentiment.
- Reviewed dispute outcomes where relevant.
- Consistent professional behavior.

Use an evaluated sentiment-analysis component for genuine customer review text where appropriate.

Support multilingual reviews and acknowledge model limitations.

Do not use demographic attributes or sensitive personal characteristics as ranking factors.

Do not penalize a worker solely for unconfirmed fraud signals.

Use a documented, configurable and versioned scoring formula.

Store historical score snapshots.

Return each factor's contribution.

Show professionals why their score changed.

Allow workers to understand and contest incorrect underlying information.

#### Cold-start fairness

New professionals must not be automatically ranked as unreliable merely because they have no reviews.

Use a documented neutral prior, evidence-based initial score or another justified cold-start policy.

Display "New professional" instead of invented star ratings.

Separate insufficient data from poor performance.

#### B. Request-Specific Match Score

Match workers against the customer's confirmed service requirements.

Apply mandatory eligibility filters first:

- Approved professional.
- Active account.
- Required confirmed skills or service eligibility.
- Geographic service coverage.
- Relevant availability.
- No incompatible booking conflict.

Then calculate ranking using documented factors such as:

- Required skill compatibility.
- Professional trust score.
- Distance.
- Availability.
- Relevant experience.
- Genuine customer satisfaction.
- Reliability.

Keep weights configurable and versioned.

Skill suitability must have meaningful influence over ranking.

The nearest worker must not automatically win when another eligible worker has a much better verified skill match.

Return score contributions and readable reasons.

Example:

"Recommended because this professional has verified fan-repair skills, serves your locality and has a strong completion record."

Do not invent professionals, skills, ratings or recommendation scores.

#### Trust portability

Create a shareable professional trust profile or export containing public verification summaries, confirmed skills and genuine reputation data.

Never include private documents or sensitive evidence.

Do not represent it as a government certificate or official credential.

#### Evaluation

Compare:

- Distance-only ranking.
- Skill-only ranking.
- Proposed skill-and-trust-based ranking.

Use independently labelled relevance judgments where possible.

Measure:

- Top-1 match suitability.
- Precision@K.
- NDCG@K or another justified ranking metric.
- Cold-start behavior.
- Sensitivity to changes in weights.
- Fairness and explainability.
- Ranking latency.

The project report must demonstrate whether the proposed algorithm actually improves professional suitability over simpler baselines.

Do not assume that improvement exists before measuring it.

---

## 10. AI SERVICE INTEGRATION AND FAILURE HANDLING

All five AI modules must integrate with real application workflows.

Required integration:

- Professional uploads evidence.
- Backend securely stores evidence.
- Background job requests AI screening.
- AI service produces validated findings.
- Backend persists findings.
- Admin dashboard displays findings.
- Human reviewer records a decision.
- Approved skills become eligible for matching.

And:

- Customer submits a problem.
- AI identifies trade and skills.
- Customer confirms or corrects interpretation.
- Backend filters actual professionals.
- Ranking engine generates recommendations.
- Customer books an eligible professional.
- Completed job and review update reputation.
- Fraud signals are generated from recorded events.

The five AI modules must not be isolated notebooks, decorative cards or disconnected demonstrations.

If the AI service becomes unavailable:

- Customers can select a service manually.
- Professionals can submit evidence.
- Administrators can review evidence manually.
- Existing verified professional information remains usable.
- Deterministic ranking continues where possible.
- Bookings continue.
- Failed analysis jobs are recorded and retried appropriately.

The platform must not become unusable merely because an external AI provider is unavailable.

---

## 11. CUSTOMER DASHBOARD AND COMPLETE CUSTOMER JOURNEY

Develop the following screens and functionality:

- Customer dashboard.
- Personal profile.
- Saved addresses.
- Location selection.
- AI problem-description wizard.
- Voice input.
- Clarifying questions.
- Category and skill confirmation.
- Matched professional results.
- Professional profile.
- Verification and trust information.
- Professional comparison.
- Availability and time-slot selection.
- Booking confirmation.
- Active booking details.
- Live tracking.
- Notifications.
- Booking history.
- Final itemised bill.
- Payment.
- Receipt or invoice.
- Rating and review.
- Complaints and disputes.
- Support.
- Privacy and account tools.

### Mandatory customer workflow

Describe problem → AI identifies trade and relevant skills → Customer confirms interpretation → System filters eligible verified workers → System ranks suitable workers → Customer selects professional → Customer authenticates if required → Customer creates booking → Professional accepts → Customer tracks arrival → Professional performs service → Professional records work completion → Platform calculates final bill → Customer pays or disputes → Customer leaves review → Trust score updates.

Ensure every transition works using persistent database data.

---

## 12. PROFESSIONAL DASHBOARD

Build a complete professional portal.

Include:

- Onboarding status.
- Verification results and reviewer reasons.
- Evidence resubmission.
- Profile management.
- Claimed and verified skill management.
- Service coverage.
- Online/offline toggle.
- Availability calendar.
- Incoming matched job requests.
- Accept and decline.
- Booking details.
- Scheduled jobs.
- Active job management.
- Travel and arrival updates.
- Location-sharing consent.
- Service completion form.
- Completed work items.
- Earnings.
- Payout ledger.
- Job history.
- Reviews.
- Professional trust score.
- Trust-score history and explanations.
- Notifications.
- Support.

A professional must receive relevant requests based on confirmed skills and eligibility.

Do not simply show every customer request to every registered worker.

---

## 13. ADMINISTRATION AND INTELLIGENT OPERATIONS CONSOLE

Build a separate staff-only admin application.

The main administrative purpose is trust management and operational oversight.

### Verification workspace

- Pending applications.
- AI-prioritized review queue.
- Flagged documents.
- Private document viewer.
- Private video viewer.
- AI evidence findings.
- Claimed and confirmed skills.
- Verification history.
- Approve, reject and request additional information.
- Mandatory decision reasons.
- Audit logging.

All applications require an authorized human decision, but high-risk or doubtful cases should receive priority.

Measure whether the AI screening reduces reviewer workload without allowing unsupported approvals.

### Fraud investigation workspace

- Fraud-signal queue.
- Booking anomalies.
- Unusual pricing.
- Suspicious cancellations.
- Review anomalies.
- Supporting events.
- Investigation notes.
- Escalation and resolution.

### Platform operations

- Customer management.
- Professional management.
- Booking monitoring.
- Complaint handling.
- Dispute resolution.
- Suspension and reactivation with reasons.
- Service category management.
- Skill management.
- Pricing rules.
- Payment records.
- Refunds.
- Payout monitoring.
- Support tickets.
- Content management.
- Audit log.
- Platform analytics.

### AI monitoring dashboard

Show actual recorded metrics for:

- Problem classifications.
- Confidence or uncertainty distributions.
- Customer corrections.
- AI fallback frequency.
- Document screening findings.
- Skill-video analysis results.
- Fraud signals.
- Trust-score updates.
- Model versions.
- Processing latency.
- Evaluation performance.

Do not display fabricated charts or imaginary statistics.

Use meaningful empty states when data is unavailable.

---

## 14. BOOKING ENGINE

Build a robust transactional booking state machine.

Use exactly these booking statuses:

- Requested
- Accepted
- Declined
- Scheduled
- InProgress
- Completed
- Cancelled
- Disputed
- Closed

Quick-commerce progress must use a separate tracking-stage field.

Tracking stages may include:

- Accepted.
- On the way.
- Arrived.
- Work started.
- Work finished.

Implement:

- Authorized state transitions.
- Booking history.
- Transactional updates.
- Database-level integrity enforcement.
- Idempotent booking creation.
- Idempotent transitions.
- Duplicate-request prevention.
- Time-slot selection.
- Double-booking prevention.
- Worker acceptance timeout.
- Decline handling.
- Cancellation rules.
- Rescheduling.
- No-show handling.
- Completion records.
- Dispute handling.

If a professional declines or the request expires, recommend the next eligible professional.

Do not automatically create a different booking or charge the customer without appropriate authorization.

Use Indian Standard Time for user-facing scheduling and consistent UTC timestamps internally.

---

## 15. LIVE TRACKING AND ETA

Implement quick-commerce-style live service tracking.

After a professional accepts an authorized booking, provide:

- Current booking status.
- Tracking timeline.
- Worker location when available.
- Map.
- Estimated arrival time.
- Last location update.
- Connection and tracking status.

Use Socket.IO or an appropriate real-time communication mechanism.

Create authorized booking-specific rooms.

Validate booking ownership and worker identity on every relevant connection and message.

Location sharing must:

- Require worker consent.
- Be limited to the active booking.
- Be visible only to authorized participants.
- Stop when the booking completes or is cancelled.
- Follow an appropriate retention and expiry policy.

When actual GPS data is unavailable, provide a clearly labelled development-only travel simulation.

Never present simulated locations as real GPS data.

Use a map provider abstraction.

Do not rely on unauthorized production use of public map tile or geocoding servers.

---

## 16. PRICING, FINAL BILLING AND PAYMENTS

The final billing process must follow the previously agreed business rules.

The customer does not set or approve the final price.

Before booking, display an informational estimate where available.

Clearly distinguish estimates from final bills.

After the work is performed, the professional submits:

- Actual completed service items.
- Quantities.
- Relevant materials.
- Work details.
- Supporting notes or evidence where necessary.

SkillSetu calculates the final itemised bill using authorized, configurable and versioned pricing rules.

Do not invent production pricing, tax or commission percentages.

Seed clearly labelled demonstration pricing rules.

Store the pricing-rule version with each generated bill.

Use integer minor currency units or an appropriate exact decimal representation for monetary calculations.

Ensure one authoritative final bill per booking, with controlled adjustments and audit history.

The customer can view the bill and raise a dispute.

Integrate Razorpay through a provider adapter.

Start in test mode only.

Implement:

- Server-created payment orders.
- Signature verification.
- Verified webhooks.
- Idempotent payment processing.
- Payment status reconciliation.
- Refund records.
- Receipt and invoice generation.
- Professional earnings.
- Payout ledger.

Use cash-on-completion or a clearly labelled simulated payment option for local demonstrations if real test credentials are unavailable.

Never mark a payment successful solely because the frontend reports success.

Do not process real payments without authorization, appropriate provider configuration and required compliance checks.

---

## 17. REVIEWS, COMPLAINTS AND SAFETY

Implement genuine reviews.

Rules:

- Reviews are permitted only for eligible completed bookings.
- One review per booking.
- Only the corresponding customer can submit the review.
- Review eligibility must be enforced in the database and API.
- No invented ratings or reviews.
- Protect against duplicate and suspicious review behavior.

Integrate genuine reviews with trust-score recalculation.

Provide:

- Complaint filing.
- Booking-related disputes.
- Safety reporting.
- Report or block user.
- Staff investigation.
- Status updates.
- Recorded resolution.
- Appropriate suspension and reactivation controls.

Provide a clearly designed safety assistance interface.

Do not claim that the platform dispatches emergency services unless such an integration actually exists.

---

## 18. DATABASE ARCHITECTURE

Inspect the current V2 database design before changing it.

Implement a normalized, persistent database schema supporting at least:

### Identity and access

- Users.
- Roles and permissions.
- Sessions.
- OTP challenges.
- Customer profiles.
- Professional profiles.
- Staff authentication.
- Consent records.
- Addresses.

### Services and skills

- Service categories.
- Services.
- Skills.
- Service-skill relationships.
- Professional skills.
- Professional services.
- Service areas.
- Availability slots.

### Verification and AI

- Verification cases.
- Verification evidence.
- Document analysis results.
- Video analysis results.
- Problem requests.
- AI analysis results.
- Customer corrections.
- Model versions.
- Fraud signals.
- Verification decisions.

### Booking and financial operations

- Bookings.
- Booking status history.
- Booking stage events.
- Active worker locations.
- Pricing rules.
- Final bills.
- Bill items.
- Payment records.
- Refunds.
- Payout ledger.

### Trust and platform operations

- Reviews.
- Trust-score snapshots.
- Trust-score factor contributions.
- Disputes.
- Complaints.
- Support tickets.
- Notifications.
- Notification preferences.
- Audit logs.
- Feature flags.
- Content pages.
- Data export and deletion requests.

Use proper foreign keys, unique constraints, indexes, geographical indexes, timestamps and transactions.

Store sensitive evidence in private object storage rather than public database URLs.

Create safe migrations and documented rollback or forward-recovery procedures.

Never drop or reset existing databases without explicit authorization.

The previous skillsetu_project database must remain untouched.

---

## 19. API DESIGN AND SERVICE INTEGRATION

Provide documented REST APIs under:

/api/v1

Create an accurate OpenAPI specification.

API groups should cover:

- Authentication.
- Users and profiles.
- Services and skills.
- Professional onboarding.
- Evidence submission.
- AI analysis.
- Verification.
- Matching.
- Bookings.
- Availability.
- Tracking.
- Billing.
- Payments.
- Reviews.
- Trust scores.
- Complaints.
- Disputes.
- Notifications.
- Support.
- Admin operations.

Use strict request and response validation.

Use consistent error responses.

Implement authentication, role checks and resource-ownership validation.

Use parameterized database queries.

Provide health and readiness endpoints for each application service.

Define a stable internal contract between Express and FastAPI.

Do not expose private AI evidence-processing endpoints unnecessarily to the public internet.

Every frontend action must connect to a real implemented API or an appropriate authorized application operation.

Do not leave dead buttons, unfinished forms or simulated data disguised as functionality.

---

## 20. UI/UX QUALITY REQUIREMENTS

The website must look like a carefully designed startup product rather than a generic college assignment.

Requirements:

- Distinctive SkillSetu brand identity.
- Consistent typography and spacing.
- Mobile-first responsive design.
- Professional photographs.
- Clear information hierarchy.
- Meaningful iconography.
- Accessible buttons and forms.
- Keyboard navigation.
- Visible focus states.
- Appropriate color contrast.
- Loading skeletons.
- Empty states.
- Error messages.
- Success messages.
- Confirmation dialogs.
- Reduced-motion support.
- Usable dashboards.

Customer pages should prioritize simplicity and confidence.

Professional pages should prioritize job management, verification status and earning opportunities.

Admin pages should prioritize efficient review and investigation.

Explain technical AI concepts in ordinary language.

Avoid showing meaningless confidence percentages to ordinary users.

Support English, Hindi and Marathi interface translations according to the previously agreed V2 requirements.

Use suitable INR, Indian phone-number and date formatting.

Inspect actual rendered pages using browser testing or screenshots.

Do not claim UI quality based only on successful compilation.

---

## 21. SECURITY, PRIVACY AND RESPONSIBLE AI

Implement security controls appropriate for a platform handling identity documents, private videos, payments and location data.

Requirements:

- Secure password hashing.
- Secure sessions.
- CSRF protection where applicable.
- CORS allow-list.
- Security headers.
- Content Security Policy.
- Rate limiting.
- Input validation.
- Parameterized queries.
- Upload validation.
- Malware scanning before evidence processing where required.
- Private encrypted evidence storage.
- Short-lived authorized file-access URLs.
- Resource-level authorization.
- Mandatory staff two-factor authentication.
- Audit logging.
- Least-privilege access.
- Secret protection.
- Dependency scanning.
- Secure environment configuration.
- Data retention policies.
- Data export and deletion workflows.
- Backup and recovery procedures.

Follow privacy-by-design principles and account for India's applicable data-protection requirements.

Identify areas requiring qualified legal review rather than claiming legal compliance solely from implemented software.

Never use real personal data in seed files or public test fixtures.

Never send identity documents or private skill videos to external AI providers.

Never use AI to automatically determine whether someone is trustworthy as a person.

The system evaluates specific evidence, job records and suitability for services.

AI results must remain advisory, explainable and reviewable.

---

## 22. PROJECT DEVELOPMENT PHASES

Follow the original presentation's five-month development direction while maintaining the existing detailed V2 phase checkpoints.

### Milestone 1: Core application foundation

- Repository setup.
- Dependency management.
- Design system.
- Public website.
- Authentication.
- Customer and professional profiles.
- Service and skill catalogue.
- Initial booking functionality.

### Milestone 2: Operational marketplace

- Booking state machine.
- Availability.
- Maps.
- Live tracking.
- Billing.
- Test-mode payments.
- Notifications.

### Milestone 3: Verification and problem intelligence

- Professional evidence submission.
- Private document storage.
- Document authenticity screening.
- Administrative verification workflow.
- NLP problem understanding.
- Multilingual classification.
- Actual integration and evaluation.

### Milestone 4: Skill-video intelligence and fraud detection

- Video evidence processing.
- Relevant visual evidence detection.
- Human review interface.
- Fraud-signal generation.
- Fraud investigation dashboard.
- Evaluated models and limitations.

### Milestone 5: Trust ranking and complete project validation

- Professional trust score.
- Explainable matching.
- Genuine reviews.
- Ranking evaluation.
- Worker trust profiles.
- Administration improvements.
- Full end-to-end testing.
- Security hardening.
- Performance testing.
- Deployment readiness.
- Final project documentation.

These milestones describe the presentation's development progression, not permission to skip the more detailed phase gates.

Retain the existing 16-phase plan where useful and update its priorities to guarantee implementation of all five AI modules.

Do not spend most of the available development effort on ordinary marketplace screens while leaving document screening, video assessment, fraud detection and trust ranking unimplemented.

At every phase boundary:

1. Run actual quality checks.
2. Fix blocking defects.
3. Record test evidence.
4. Update the traceability matrix.
5. Update docs/PROJECT_STATE.md.
6. Prepare a merge-ready feature branch where possible.
7. Report remaining work honestly.
8. Stop for my approval according to the existing phase-gate rule.

Do not proceed with a failing quality gate.

Within an approved phase, handle ordinary implementation and debugging autonomously.

---

## 23. TESTING AND MEASURABLE RESEARCH OUTCOMES

Testing is mandatory.

### Software testing

Implement:

- Frontend component tests.
- Backend unit tests.
- Database integration tests.
- API integration tests.
- API contract tests.
- Authentication and authorization tests.
- Booking transition tests.
- Payment signature and idempotency tests.
- Upload security tests.
- Location-sharing authorization tests.
- Review eligibility tests.
- AI service integration tests.
- Playwright browser-based end-to-end tests.
- Accessibility tests.
- Performance and basic load tests.
- Dependency and security scans.

### Mandatory AI evaluation report

Evaluate each of the five AI modules separately.

Include:

- Dataset source and licence.
- Dataset size.
- Labelling process.
- Training and evaluation separation.
- Algorithm or model.
- Baseline.
- Evaluation methodology.
- Actual measured results.
- Failure cases.
- Limitations.
- Recommended improvements.

Create reproducible evaluation scripts.

Do not fabricate test metrics.

If model performance is insufficient, report it and improve the model or restrict its supported functionality.

### Academic comparison experiments

Perform and document experiments such as:

1. Keyword classification versus improved NLP classification.
2. Distance-only matching versus skill-and-trust-based matching.
3. Manual document review versus AI-assisted screening.
4. Human video review versus AI-assisted evidence prioritization.
5. Fraud-rule detection versus an evaluated anomaly-detection model where representative data permits.
6. Ranking behavior for new workers versus established workers.

Report measurable outcomes rather than unsupported statements that the proposed system is better.

Do not create fictional real-world studies or reviewer results.

Synthetic experiments must be labelled synthetic.

---

## 24. MANDATORY END-TO-END ACCEPTANCE SCENARIOS

The complete application must pass these scenarios before it is considered finished.

### Scenario A: Professional verification

A professional registers, verifies contact information, selects skills, uploads appropriate identity evidence, submits skill certificates and records a demonstration video.

The AI service generates real screening findings.

The administrator reviews the evidence and approves specific skills with a recorded reason.

The professional becomes eligible for appropriate bookings.

### Scenario B: Suspicious evidence

A professional submits a synthetic manipulated, duplicated or low-quality document.

The analysis produces a meaningful risk or quality indicator.

The case appears in the prioritized admin queue.

An administrator investigates and records a decision.

The AI does not automatically reject or approve the worker.

### Scenario C: Skill-video analysis

A professional submits an authorized demonstration video.

The system processes actual video content and provides quality and trade-relevance findings within the supported model's capabilities.

The administrator can inspect the evidence and its limitations.

### Scenario D: Intelligent customer matching

A customer describes a problem in natural language.

The AI identifies relevant trade and skills or asks a clarifying question.

The customer confirms the interpretation.

Only eligible verified professionals appear.

A more suitable verified worker can rank above a closer but less suitable eligible worker according to the documented algorithm.

The recommendation includes understandable score contributions.

### Scenario E: Complete booking

Customer registration or login → AI interpretation → matching → booking → professional acceptance → scheduling → tracking → arrival → work → completion → final bill → test payment → receipt → review → trust-score update.

Verify persistent database records and correct permissions at every stage.

### Scenario F: Fraud investigation

Create controlled synthetic booking bursts, repeated cancellations or abnormal price scenarios.

The system generates genuine computed signals.

The administrator investigates and resolves the signals.

No unreviewed signal automatically penalizes a worker.

### Scenario G: New-worker fairness

A newly approved worker with relevant verified skills and no customer reviews is evaluated fairly.

No fictional reviews or ratings are created.

The ranking explanation reflects insufficient history appropriately.

### Scenario H: AI outage

Disable the AI service deliberately.

Verify that customers can select services manually, administrators can review evidence manually and existing eligible workers can still receive authorized bookings.

### Scenario I: Unauthorized access

Attempt to access another customer's booking, private professional evidence, administrative routes and unauthorized location data.

Verify that all unauthorized actions are rejected.

### Scenario J: Booking and payment integrity

Attempt duplicate booking creation, conflicting slots, duplicate reviews, repeated payment callbacks and invalid status transitions.

Verify that database and API protections prevent inconsistent records.

---

## 25. DEVOPS AND GIT WORKFLOW

Use Windows PowerShell commands for local development.

Work only on feature branches.

Never push directly to main.

Use small, reviewable commits and pull requests.

Use conventional commit messages.

Ensure the required ci-gate checks include:

- Lint.
- Type checking.
- Unit tests.
- Integration tests.
- AI evaluation checks.
- Production builds.
- Dependency audits.
- Secret scanning.
- Container builds.
- Appropriate security scans.

Generate and commit legitimate dependency lockfiles.

Verify .gitignore and .dockerignore.

Provide .env.example without real secrets.

Never print or commit .env contents.

Maintain separate development, staging and production configurations.

Use isolated V2 database, cache and storage resources.

Inspect Docker service names, ports and volume mappings before startup.

Never remove existing database volumes to resolve a configuration problem.

Provide reproducible setup commands, health checks, backups and recovery procedures.

Use a development-only reset script with explicit safeguards.

Do not deploy to paid services or perform real financial operations without authorization.

---

## 26. DOCUMENTATION AND COLLEGE PROJECT DELIVERABLES

Maintain:

- README.md
- AGENTS.md
- docs/MASTER_REQUIREMENTS.md
- docs/PROJECT_STATE.md
- docs/VISION_TRACEABILITY.md
- docs/PROJECT_AUDIT.md
- docs/IMPLEMENTATION_PLAN.md
- docs/ARCHITECTURE_DECISIONS.md
- docs/SRS.md
- docs/DATABASE_DOCUMENTATION.md
- docs/API_DOCUMENTATION.md
- docs/AI_ARCHITECTURE.md
- docs/AI_EVALUATION_REPORT.md
- docs/TRUST_SCORE_ALGORITHM.md
- docs/MATCHING_ALGORITHM.md
- docs/SECURITY_THREAT_MODEL.md
- docs/TEST_REPORT.md
- docs/SETUP_GUIDE.md
- docs/DEPLOYMENT_GUIDE.md
- docs/DEMO_SCRIPT.md
- docs/KNOWN_LIMITATIONS.md

Create Mermaid diagrams for:

- System architecture.
- Component architecture.
- Use cases.
- Class diagram.
- ER diagram.
- DFD Level 0.
- DFD Level 1.
- Booking sequence.
- Verification sequence.
- AI evidence-processing sequence.
- Customer matching sequence.
- Payment sequence.
- Tracking sequence.
- Booking state machine.
- Professional verification state machine.

Create model cards for all five AI modules.

Maintain a traceable SRS connecting requirements, implemented features and test evidence.

Prepare a reproducible ten-minute college demonstration showing the five AI modules as well as the complete marketplace workflow.

---

## 27. FUTURE SCOPE — DO NOT CONFUSE WITH CORE COMPLETION

The presentation identifies the following future extensions:

- Expanded Hindi and Marathi voice support.
- Low-network operation and offline booking synchronization.
- ITI and skill-development partnerships.
- Service warranties and insurance.
- Additional trades and business maintenance services.
- Government skill-record integration.

Design the architecture to support these later.

Do not claim partnerships, insurance coverage or government verification integrations that do not exist.

Do not allow these extensions to delay completion of the five core AI modules.

Additional previously proposed AI modules, such as support assistance, estimate prediction and ETA prediction, can be integrated as supporting capabilities. They must not replace or dilute the five principal research modules.

---

## 28. DEFINITION OF DONE

SkillSetu is not complete merely because the website opens successfully.

It is complete only when:

1. The public website is professionally designed and responsive.
2. Customers can register, authenticate and manage their profiles.
3. Professionals can register and submit genuine verification evidence.
4. Identity documents and videos are securely stored.
5. Actual document screening works.
6. Actual skill-video evidence analysis works within documented limitations.
7. Administrators can review AI findings and make authorized decisions.
8. Unverified professionals are prevented from receiving bookings.
9. Customers can describe problems using natural language.
10. Problem-to-trade matching works and has been evaluated.
11. Verified skill-based ranking works using real database records.
12. Professional trust scores are explainable and updated from genuine evidence and job history.
13. Fraud detection generates meaningful computed signals.
14. The full booking lifecycle works.
15. Authorized live tracking works.
16. Platform-controlled final billing works.
17. Test-mode payment processing works.
18. Genuine reviews influence professional reputation.
19. Complaints and disputes work.
20. All three role-specific interfaces are integrated.
21. AI failures have safe fallbacks.
22. The five AI modules have reproducible evaluation reports.
23. End-to-end journeys have been tested.
24. Security and privacy controls have been tested.
25. Required CI checks pass.
26. Database backups and recovery procedures have been verified.
27. Documentation and the academic demonstration are complete.

Never claim production readiness if critical integrations, security controls, provider credentials, legal reviews or deployment checks remain unresolved.

Distinguish clearly between:

- Implemented and tested.
- Implemented but not fully tested.
- Partially implemented.
- Blocked by dependencies.
- Not implemented.

Calculate progress using traceable completed requirements and verified acceptance criteria rather than arbitrary percentages.

---

## 29. TEAM OWNERSHIP

We are a three-member final-year engineering team.

Member A:

Frontend, responsive web applications, customer portal, professional portal, administration UI and accessibility.

Member B:

Backend, database, authentication, verification workflows, booking, payments, infrastructure, security and CI/CD.

Member C:

AI microservice, document analysis, video analysis, NLP, fraud detection, trust ranking, datasets and model evaluation.

Record cross-module dependencies.

Keep code organized so that the team can understand, explain, maintain and demonstrate it during the final examination and viva.

Do not unnecessarily overengineer functionality beyond what the team can maintain.

---

## 30. EXECUTION INSTRUCTIONS — START NOW

Begin by inspecting the actual current repository.

Do not repeat completed work unnecessarily.

Perform the following sequence:

1. Read the official presentation.
2. Read all existing architecture and project-state documents.
3. Inspect the complete repository.
4. Determine what actually works.
5. Execute available quality checks.
6. Compare current implementation against the presentation.
7. Identify missing core research modules.
8. Create the vision traceability matrix.
9. Update the development roadmap without losing previous requirements.
10. Resolve incomplete Phase 1 foundation checks.
11. Continue implementation according to the approved phase.
12. Connect every new feature to its required frontend, backend, database and AI components.
13. Execute tests.
14. Debug failures independently.
15. Record verified results.
16. Update Git and project documentation.
17. Stop at the next required phase approval checkpoint.

Save this master prompt as:

docs/MASTER_REQUIREMENTS.md

Create or update AGENTS.md with persistent repository rules and references to the master requirements.

Do not repeatedly ask me for permission to create ordinary files, install approved dependencies, edit implementation code or run non-destructive tests within the approved workspace.

Ask me only when an operation requires credentials, spending money, irreversible actions, sensitive data access, external deployment or phase approval.

If context becomes limited, update docs/PROJECT_STATE.md with:

- Current phase.
- Completed requirements.
- Changed files.
- Git branch and commit.
- Actual test results.
- Known defects.
- Blockers.
- Next implementation task.
- Outstanding decisions.

Do not stop after producing another architecture explanation.

The objective is actual software development, integration, AI implementation, testing and documentation.

The final product must accurately represent the vision in our official SkillSetu presentation.

INSPECT → UNDERSTAND THE VISION → IMPLEMENT → INTEGRATE → TRAIN OR CONFIGURE MODELS → EVALUATE → TEST → DEBUG → DOCUMENT → VERIFY.

Build SkillSetu as a real AI-assisted trust verification and smart matching platform, not merely a generic service-booking website.