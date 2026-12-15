# Phase F1: booking chat API (migration 020), help assistant API, optional local rewording, staff Read chat

**Branch** `pr/phase-f1-chat-api` → **base** `pr/phase-e2-tracking-web`. About 1,000 changed lines.

## What
- **Migration 020**:
  - `booking_messages`: booking, the professional the conversation is with, author, role, masked text, a `masked` flag, time;
  - `chat_reads` (unread counts) and `chat_access_log` (every staff read);
  - the setting `chat_messages_per_minute` = 10 (3–60).

  The rollback only withdraws access; every message and log row is kept.
- **`services/api/src/chat.ts`**:
  - `GET/POST /bookings/:id/chat`: only the booking's customer and its current professional (404 for anyone else, 403 for staff); sending is allowed while Accepted, In progress, Completed, Payment due or Disputed (409 `chat_closed` otherwise); 1–1,000 characters; 10 messages a minute per person (429 `too_fast`); `?after=` for polling;
  - `GET /chats/unread` for the badges;
  - `GET /staff/bookings/:id/chat`: support or super admin only, and only while the booking is **Disputed** (403 `chat_private` otherwise). Every read is logged; the first read by each person adds "Support read the chat for the dispute" to the booking history.
- **Masking before storage.** Phone numbers (10 or more digits, Latin or Devanagari, with separators), e-mail addresses and UPI IDs become "[phone hidden]", "[email hidden]" or "[UPI ID hidden]". The original is never stored.
- **`services/api/src/help-bot.ts`** (`help-faq-v1`):
  - `GET/POST /help/assistant` works signed out: 10 topics with fixed answers in en/hi/mr, links to the right pages, and live setting numbers;
  - medical and legal questions get fixed refusals (112/108; a qualified lawyer);
  - danger words always get the safety answer first;
  - questions are not stored.
- **Optional rewording** (`HELP_REPHRASE=on`, off by default):
  - the AI service gains `POST /v1/help/rephrase`, which asks the local Ollama model to reword the fixed answer only (never the user's question);
  - the API keeps a rewording only if it has the same numbers, no links, 0.5–1.6× the length, the same script and no new medical or legal words;
  - safety, refusal and fallback answers are never reworded.
- **Staff console:**
  - **Read chat** on disputed bookings, with a confirmation and a read-only log;
  - the new setting is labelled in Catalogue.
- **Shared error messages** in three languages: `too_fast`, `chat_closed`, `chat_private`.
- **Chat and assistant styles** in the shared stylesheet, which the admin uses too.

## Decisions
- **Masking happens before storage.** That way, a leak or a dispute reader never sees the number.
- **A conversation belongs to one professional.** If the job is reassigned, the earlier professional loses access and the new one starts fresh.
- **Staff reads are restricted, and visible to both sides.** They are allowed only during a dispute, are logged, and appear in the booking history.
- **The help assistant is rules, not a model.** No medical or legal advice; the local model may only reword, and its output is checked.
- **No translation.** See `docs/TRANSLATION_FEASIBILITY.md`: no free offline model covers Marathi within the free memory.

## Checks run
- `npm run typecheck` and `npm run lint` pass.
- `npm test`: 9/9 + 19/19 (the new `chat-help.test.ts`).
- AI service: `python -m unittest discover -s tests` 58/58 (the new `test_help.py`); both ruff checks pass; `compileall` passes.
- Integration, all 12 together on a disposable PostGIS 16: `node node_modules/tsx/dist/cli.mjs --test --test-concurrency=1 services/api/test/*.integration.ts`. The new `chat.integration.ts` covers access, masking in the stored row, unread, polling, the rate limit, dispute-only staff reads with the log and timeline entry, read-only after close, reassignment, the help assistant in three languages with refusals, safety and faithful-only rewording, and rollback.

## Dev-database note
020 was applied with `scripts/run-api-host.ps1 -Migrate`; 291 bookings and 120 accounts were kept.

🤖 Generated with [Claude Code](https://claude.com/claude-code)
