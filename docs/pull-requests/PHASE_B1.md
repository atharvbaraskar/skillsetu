# Phase B1: AI-01 document screening analyser (synthetic-evaluated, advisory)

**Branch** `pr/phase-b1-ai01-analyser` → **base** `pr/phase-q-core-product` (stacked; merge Q first). About 880 changed lines.

## What
- `services/ai/app/documents.py` (`doc-v1`):
  - quality checks: resolution, blur, exposure and glare;
  - noise inconsistency (pasted, noise-free patches);
  - copy-move on the noise residual;
  - ELA with heat map, JPEG tables, double compression and EXIF editor tags;
  - straightened-card signature for cross-worker near duplicates.
- Output: exactly one of "No obvious anomaly", "Needs manual inspection", "Suspicious anomaly" or "Insufficient quality", with reasons, scores, regions, `methodVersion` and `advisory: true`. It never says "genuine" or "fake".
- `POST /v1/documents/analyze` (raw JPEG/PNG, 15 MB cap, CPU work in a thread pool) and `POST /v1/documents/compare`.
- `app/evaluate_documents.py`: an evaluator over the synthetic manifests that verifies SHA-256 and emulates the API's near-duplicate rule.
- OpenCV 4.14.0.94, NumPy 2.5.5 and Pillow 12.0.0 are pinned. The image moves to `python:3.13-slim` (no reliable musl wheels); the healthcheck still uses Python.

## Evidence (synthetic only)
- Tuning set: seed 101, 200 images. The blind set (seed 202, 310 images) had its manifest committed before any analysis (f668459) and was run **once** after the method was frozen (aa37f9c).
- Blind: precision 0.960, recall 0.800, F1 0.873, clean FPR 0.008, quality recall 1.0, p95 1146 ms. Duplicate recall fell from 1.0 to 0.767; this is reported, not retuned.
- `python -m unittest discover -s tests`: 41/41. `ruff check`: clean.

## Decisions
- Tesseract is skipped (memory, personal data, mixed scripts; the question is image integrity). The reasons are in the model card.
- Whole-image pHash/dHash was dropped after measurement: different cards from one template were 0–2 bits apart.

## Not done here
The API worker, migration, staff UI and docs are in B2. The image is built in CI, not on the laptop.
