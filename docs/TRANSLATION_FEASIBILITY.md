# Chat translation: feasibility check (Phase F)

**Decision (16 December 2026):** the booking chat shows **"Translation coming soon"** and offers no "Show translation" button. No message is sent to any translation service.

## The rule we had to meet

The work order allows "Show translation" for chat messages **only if a free, local, offline approach works within our RAM**. Messages must never go to a paid or external API without the owner's approval.

## What was checked, and the result

| Option | Free, local, offline? | Covers en ↔ hi and en ↔ mr? | Fits this machine? | Result |
|---|---|---|---|---|
| Argos Translate (OpenNMT / CTranslate2 packages) | Yes | **No.** The live package index has 100 packages. The only Indian-language pair is en ↔ hi (version 1.1). There is **no Marathi package**. | Yes (about 100 MB per pair) | Rejected: no Marathi support |
| IndicTrans2 (AI4Bharat; covers all three languages) | Yes | Yes | **No.** It needs PyTorch and a model of about 200 M parameters even in the distilled version, so 1–2 GB of extra RAM. The development machine has 8 GB in total and **1.7 GB free** with Postgres, the API, the web app and the AI service running. | Rejected: RAM |
| Small local LLM through Ollama (for example `qwen2.5:3b`, already optional for AI-03) | Yes | Unmeasured; small models are known to be weak in Marathi | About 2 GB RAM while loaded. **Ollama is not installed** on the development machine. | Rejected: not available, and quality unknown without a labelled test set |
| Hosted translation APIs (Google, Microsoft, Bhashini) | No (external, may be paid or need an agreement) | Yes | Not relevant | Not allowed without the owner's approval |

How it was measured:

- Argos index: `curl -s https://raw.githubusercontent.com/argosopentech/argospm-index/main/index.json`, then a filter on `from_code`/`to_code` (100 packages; Indian pairs `en→hi` and `hi→en` only).
- Free memory: `(Get-CimInstance Win32_OperatingSystem).FreePhysicalMemory` returned 1.69 GB.
- Ollama: no server answered at `127.0.0.1:11434`, and `ollama` is not on PATH.

## Why a weak translation would be worse than none

A booking chat holds timing, access instructions and, in a dispute, the evidence that support reads. A wrong translation of "do not turn on the main switch" or a price could mislead either side. So a translation would need a measured quality bar on Hindi and Marathi household-service sentences before we show it.

## What would make it possible

1. Run translation on a separate machine or a cloud instance with at least 4 GB free. That is a spending decision for the owner (Phase J).
2. Use IndicTrans2 (distilled) through CTranslate2 on CPU, behind the AI service, so it stays local and offline.
3. Build a small labelled set of synthetic chat sentences in en/hi/mr, scored by a Hindi and a Marathi speaker. Show "Show translation (machine, may be wrong)" only if the set passes.
4. Keep the original message visible next to the translation. Never store translations in the dispute record.

Until then, both people can write in the language they prefer.
