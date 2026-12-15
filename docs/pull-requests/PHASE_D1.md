# Phase D1: AI-02 video review assistant (service, synthetic clips, evaluator)

**Branch** `pr/phase-d1-video-ai` → **base** `pr/phase-c4-fraud-console`. About 1,325 changed lines; about 130 of them are clip manifests.

## What
- **`services/ai/app/video.py` (`video-v2`)**: an advisory video review that never judges skill. It runs on OpenCV and NumPy only, and the video never leaves the machine.
  - **Validation.** MP4 `ftyp` check, 24 MB limit and a private temporary file that is deleted before the reply.
  - **Quality.** Brightness, blown highlights, sharpness and detail on contrast-stretched frames, sampled every 0.5 s for up to 180 s.
  - **Motion.** Camera shake by phase correlation, and hands-on activity: the picture change left after removing camera movement.
  - **Integrity.** It flags a still picture or slideshow, and footage that repeats at a fixed offset during activity.
  - **Labels.** One of AI-01's four labels, with reasons, a heuristic quality score, timeline segments, up to 8 moments to check and 5 rubric suggestions. `trade: {assessed: false}`.
  - **Duplicate signature.** ORB keypoints of the still scene (moving parts masked) on up to 8 keyframes.
- **Endpoints** in `main.py`:
  - `POST /v1/videos/analyze` takes raw bytes and returns 413 (too large) or 422 (not a readable MP4);
  - `POST /v1/videos/compare` takes a signature and up to 200 candidates; a match needs ≥ 12 RANSAC inliers covering ≥ 40 % of the keyframe, and the pair is flagged at ≥ 3 of 8 keyframes;
  - `/v1/models` lists AI-02.
- **`scripts/make_synthetic_videos.py`** draws textured workbench clips with a moving "hand" and tool; there are no people.
  - It has 19 archetypes: good, short, tiny, dark, partly dark, blurry, partly blurry, shaky, idle, still, slideshow, loop, covered, overexposed, low resolution, blank wall, pan, dim, slow.
  - It also makes cropped and rescaled copies.
  - Ground truth comes from the generation parameters. Seeds: tune 301, blind 302, tune2 311, blind2 312, demo 909.
  - Clips are git-ignored and the manifests are committed.
- **`services/ai/app/evaluate_video.py`** reports, from the manifests:
  - label accuracy and confusion;
  - per-item agreement, false alarms and misses;
  - abstention;
  - time-weighted segment precision and recall;
  - pairwise duplicates;
  - latency.

  `--set consented` runs a manifest of real consented clips once they exist.
- **Tests:** `services/ai/tests/test_video.py`, 12 tests on generated clips.

## Decisions
- **No YOLO or COCO detector.** None of the 16 skill demonstrations has its tools among COCO's 80 classes (the class check is in the model card, PR D2). PyTorch would also add about 2 GB on an 8 GB laptop. Trade compatibility is reported as not assessed.
- **Demo clips are VP9 in MP4.** OpenCV on this machine cannot write H.264, and Chrome plays VP9. The evaluation sets stay `mp4v`, because they are never played.
- **`noqa: S311` on the seeded random generators** in both generators. The failure in `make_synthetic_ids.py` predates this phase and failed CI's security lint. Seeded reproducibility is the point; these are not secrets.
- **Blind protocol.** Each blind manifest was committed before its first run (the history is on `feat/phase-d-video`: f50787a before b5569dc, and 1365270 before 05614bd).
  - After blind v1 was run once, all changes were made on tune and the new tune2.
  - A fresh blind v2 was then run once.
  - Results are in PR D2.

## Checks run (from `services/ai`)
- `python -m ruff check app tests` and `python -m ruff check --select S app ../../scripts`: pass.
- `python -m compileall -q app`: pass.
- `python -m unittest discover -s tests`: 53/53.

🤖 Generated with [Claude Code](https://claude.com/claude-code)
