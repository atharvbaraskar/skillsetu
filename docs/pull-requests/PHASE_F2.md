# Phase F2: microphone on problem boxes, booking chat and help assistant in the web app, docs

**Branch** `pr/phase-f2-voice-chat-web` → **base** `pr/phase-f1-chat-api`. About 900 changed lines.

## What
- **`voice-input.tsx`: a 44 px microphone** on the Find problem box, the booking "Describe the problem" box and the help assistant.
  - It uses the browser's Web Speech API in the page language (`en-IN`, `hi-IN`, `mr-IN`) and types what it hears into the box for the person to edit.
  - SkillSetu never receives audio, and the note says the browser does the conversion.
  - Unsupported browsers, blocked permission, no speech and an unsupported language each show a polite message; typing always works.
- **`booking-chat.tsx`:**
  - a **Messages** button with an unread badge on customer booking cards and professional job cards, from acceptance on;
  - the chat checks every 10 s while open (and when the tab becomes visible) and shows an offline notice;
  - masked messages are marked "Contact details hidden", with a toast for the sender;
  - Enter sends and Shift+Enter starts a new line;
  - "Translation coming soon";
  - the chat is read-only after the booking ends.
- **`help-assistant.tsx`** on the Help centre: topic chips, typed questions (with the microphone), answers with link buttons, safety and refusal answers highlighted, and a "Reworded by a local AI model" label when used. Every state is covered: loading, error with Try again.
- **New icons:** MicOff, Send, Bot (Lucide).
- **Browser tests:** `tests/e2e/chat-help.spec.ts`.
- **Docs:**
  - updated: PROJECT_STATE, TEST_REPORT, VISION_TRACEABILITY, AI_EVALUATION_REPORT, PRODUCT_BLUEPRINT decision log, DEMO_SCRIPT and SESSION_LOG;
  - new: TRANSLATION_FEASIBILITY;
  - `HELP_REPHRASE` added to `.env.example` and compose (off).

## Checks run
- `npm run typecheck` and `npm run lint` pass; the web `next build` and admin `vite build` pass.
- Browser (stack), `npx playwright test -c playwright.stack.config.ts tests/e2e/chat-help.spec.ts`: 2/2.
  - Chat: masking shown, axe clean at 390 px in English and Hindi, unread badge, reply by polling; staff read only after a dispute, and the history entry is checked.
  - Microphone: stubbed recogniser on the Marathi page uses `mr-IN`; a browser without the API shows the fallback.
  - Help assistant: chips, refusal, a UPI answer, axe at 390 px, and a Hindi gas question gets safety first.
- Regressions: `find-ai` + `help` 6/6, `booking-flow` + `navigation` 7/7, `booking-care` + `tracking` 3/3.

## Not run
- Real speech recognition on a phone: the test machine has no microphone.
- Rewording with a real Ollama model: it is not installed.
- The full browser suite.

🤖 Generated with [Claude Code](https://claude.com/claude-code)
