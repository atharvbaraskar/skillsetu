"""Synthetic demonstration clips for evaluating AI-02 (skill-video review assistant).

Every clip is drawn by this script: a textured workbench with practice objects and a drawn
"hand" that moves a tool. No person, voice or real workplace appears. The clips test whether
the video checks recover known recording problems (darkness, blur, shake, no activity, a still
picture, looped footage, a re-uploaded copy). They say nothing about whether a real worker is
skilled, and they cannot evaluate trade-tool recognition.

    python scripts/make_synthetic_videos.py --set tune    # seed 301: tuning only
    python scripts/make_synthetic_videos.py --set blind   # seed 302: frozen test set, run once
    python scripts/make_synthetic_videos.py --set tune2   # seed 311: second tuning round (copies, loops, idle)
    python scripts/make_synthetic_videos.py --set blind2  # seed 312: fresh blind set after blind v1 was used
    python scripts/make_synthetic_videos.py --set demo    # seed 909: 3 VP9 clips a browser can play,
                                                          # for scripts/seed-demo-video.ts (never evaluated)

Clips go to services/ai/data/synthetic_videos/<set>/ (not committed; rebuild them with this
script). The manifest services/ai/data/synthetic_videos_<set>.jsonl is committed before any
analyser runs: one line per clip with its archetype, the ground truth for each rubric check,
the time ranges of each problem, the expected label and, for copies, the clip it copies.

Ground truth comes from the generation parameters (rubric video-rubric-v1):
- duration     met when the clip lasts at least 20 s
- visible      met when at least 70 % of the time is lit, sharp and shows the work area
- steady       met when the camera shakes for at most 30 % of the time
- continuous   met unless the clip is a still picture, a slideshow or repeats its own footage
- activity     met when hands-on movement is visible for at least 15 % of the time
Expected label (standalone, before any cross-upload comparison):
- Insufficient quality     shorter than 5 s, smaller than 240 px, or visible under 40 % of the time
- Suspicious anomaly       a still picture, a slideshow or looped footage
- Needs manual inspection  any other check not met
- No obvious anomaly       every check met
"""

from __future__ import annotations

import argparse
import hashlib
import json
import math
import random
import tempfile
from pathlib import Path

import cv2
import numpy as np

ROOT = Path(__file__).resolve().parent.parent / 'services' / 'ai' / 'data'
FPS = 15
W, H = 640, 360
M = 64  # margin around the visible window so the "camera" can move

TUNE = {
    'good': 5, 'short': 2, 'tiny': 1, 'dark': 1, 'partdark': 2, 'blurry': 1, 'partblur': 1, 'shaky': 2, 'idle': 2,
    'still': 1, 'loop': 2, 'covered': 1, 'overexposed': 1, 'lowres': 1, 'blankwall': 1, 'pan': 1, 'dim': 1, 'slow': 1,
}
BLIND = {
    'good': 6, 'short': 2, 'tiny': 1, 'dark': 2, 'partdark': 3, 'blurry': 2, 'partblur': 1, 'shaky': 2, 'idle': 3,
    'still': 1, 'slideshow': 1, 'loop': 2, 'covered': 1, 'overexposed': 1, 'lowres': 1, 'blankwall': 1, 'pan': 1, 'dim': 1, 'slow': 1,
}
# Second round (after blind v1 was run once): more copies, loops, idle and borderline-clean clips
# for tuning, and a fresh blind set with the original mix and one more copy.
TUNE2 = {'good': 6, 'idle': 4, 'loop': 4, 'slow': 2, 'pan': 2, 'dim': 2, 'shaky': 1}
DEMO = {'good': 1, 'partdark': 1}
SETS = {'tune': (301, TUNE, 2), 'blind': (302, BLIND, 3), 'tune2': (311, TUNE2, 6), 'blind2': (312, BLIND, 4), 'demo': (909, DEMO, 1)}  # seed, archetypes, copies of good clips


def scene(rng: random.Random, blank: bool) -> np.ndarray:
    """A static workbench picture larger than the frame."""
    h, w = H + 2 * M, W + 2 * M
    nprng = np.random.default_rng(rng.randrange(1 << 30))
    if blank:
        img = np.full((h, w, 3), [rng.randint(150, 190)] * 3, np.uint8)
        noise = cv2.GaussianBlur(nprng.normal(0, 2, (h, w)).astype(np.float32), (0, 0), 6)
        return np.clip(img + noise[..., None], 0, 255).astype(np.uint8)
    wood = np.array([rng.randint(60, 90), rng.randint(100, 140), rng.randint(150, 190)], np.float32)  # BGR
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    grain = 18 * np.sin(xx / rng.uniform(5, 11) + 3 * np.sin(yy / rng.uniform(40, 90)))
    noise = cv2.GaussianBlur(nprng.normal(0, 25, (h, w)).astype(np.float32), (0, 0), 2)
    img = np.clip(wood + (grain + noise)[..., None], 0, 255).astype(np.uint8)
    wall = int(h * rng.uniform(0.18, 0.3))
    img[:wall] = np.clip(np.array([rng.randint(170, 210)] * 3) + nprng.normal(0, 6, (wall, w, 3)), 0, 255).astype(np.uint8)
    cv2.line(img, (0, wall), (w, wall), (40, 50, 60), 3)
    for _ in range(rng.randint(3, 6)):  # practice objects: board, pipe pieces, fasteners
        kind = rng.choice(['board', 'pipe', 'box', 'bolt'])
        x, y = rng.randint(M, w - M - 120), rng.randint(wall + 20, h - M - 60)
        colour = tuple(rng.randint(30, 230) for _ in range(3))
        if kind == 'board':
            cv2.rectangle(img, (x, y), (x + rng.randint(90, 160), y + rng.randint(60, 110)), colour, -1)
            cv2.rectangle(img, (x + 20, y + 15), (x + 45, y + 45), (245, 245, 245), -1)
            cv2.circle(img, (x + 70, y + 30), 9, (20, 20, 20), -1)
        elif kind == 'pipe':
            cv2.line(img, (x, y), (x + rng.randint(80, 180), y + rng.randint(-30, 30)), (150, 150, 155), rng.randint(10, 18))
        elif kind == 'box':
            cv2.rectangle(img, (x, y), (x + 50, y + 35), colour, -1)
            cv2.rectangle(img, (x, y), (x + 50, y + 35), (20, 20, 20), 2)
        else:
            for k in range(5):
                cv2.circle(img, (x + 14 * k, y), 4, (90, 90, 90), -1)
    return img


class Clip:
    def __init__(self, rng: random.Random, archetype: str, seconds: float, blank: bool = False):
        self.rng = rng
        self.archetype = archetype
        self.seconds = seconds
        self.n = round(seconds * FPS)
        self.base = scene(rng, blank)
        self.noise = np.random.default_rng(rng.randrange(1 << 30))
        # Per-frame truth flags.
        self.dark = np.zeros(self.n, bool)
        self.blur = np.zeros(self.n, bool)
        self.shake = np.zeros(self.n, bool)
        self.active = np.ones(self.n, bool)
        self.covered = np.zeros(self.n, bool)
        self.bright = np.zeros(self.n, bool)
        self.light = 1.0
        self.slow = False
        self.pan: tuple[int, int] | None = None
        self.phase = [rng.uniform(0, 6.28) for _ in range(4)]
        self.freq = [rng.uniform(0.25, 0.6), rng.uniform(0.2, 0.5)]

    def span(self, flags: np.ndarray, share: float) -> tuple[float, float]:
        length = max(1, int(self.n * share))
        start = self.rng.randint(int(self.n * 0.1), max(int(self.n * 0.1), self.n - length - int(self.n * 0.05)))
        flags[start:start + length] = True
        return start / FPS, (start + length) / FPS

    def camera(self, i: int) -> tuple[float, float]:
        t = i / FPS
        dx = 2.0 * math.sin(1.3 * t + self.phase[0]) + 1.2 * math.sin(3.1 * t)  # gentle hand-held sway
        dy = 1.6 * math.sin(1.1 * t + self.phase[1])
        if self.shake[i]:
            dx += self.noise.uniform(-30, 30)
            dy += self.noise.uniform(-22, 22)
        if self.pan and self.pan[0] <= i < self.pan[1]:
            k = (i - self.pan[0]) / (self.pan[1] - self.pan[0])
            dx += 50 * math.sin(math.pi * k)
        elif self.pan and i >= self.pan[1]:
            pass
        return max(-M + 1, min(M - 1, dx)), max(-M + 1, min(M - 1, dy))

    def frame(self, i: int) -> np.ndarray:
        img = self.base.copy()
        h, w = img.shape[:2]
        t = i / FPS
        if self.active[i]:
            speed = 0.3 if self.slow else 1.0
            cx = w / 2 + 170 * math.sin(speed * self.freq[0] * 6.28 * t + self.phase[2])
            cy = h * 0.62 + 70 * math.sin(speed * self.freq[1] * 6.28 * t + self.phase[3])
            angle = 30 * math.sin(speed * 2.0 * t)
            cv2.ellipse(img, (int(cx), int(cy)), (34, 22), angle, 0, 360, (120, 160, 205), -1)  # hand
            for f in range(4):
                cv2.ellipse(img, (int(cx + 28 + 4 * f), int(cy - 18 + 11 * f)), (12, 5), angle, 0, 360, (115, 155, 200), -1)
            tip = (int(cx + 60 * math.cos(math.radians(angle))), int(cy - 60 * math.sin(math.radians(angle)) - 10))
            cv2.line(img, (int(cx + 20), int(cy - 6)), tip, (40, 40, 200), 7)  # tool handle
        else:
            cv2.ellipse(img, (int(w * 0.8), int(h * 0.82)), (34, 22), 10, 0, 360, (120, 160, 205), -1)  # resting hand
        dx, dy = self.camera(i)
        x0, y0 = round(M + dx), round(M + dy)
        out = img[y0:y0 + H, x0:x0 + W].astype(np.float32)
        out *= self.light
        if self.dark[i]:
            out *= 0.12
        if self.bright[i]:
            out = out * 2.6 + 60
        out += self.noise.normal(0, 2.5, out.shape)
        out = np.clip(out, 0, 255).astype(np.uint8)
        if self.blur[i]:
            out = cv2.GaussianBlur(out, (0, 0), 7)
        if self.covered[i]:
            out = np.clip(np.full_like(out, 18).astype(np.float32) + self.noise.normal(0, 2, out.shape), 0, 255).astype(np.uint8)
        return out


def truth(c: Clip, still: bool, loop: bool, low_res: bool) -> dict:
    unusable = c.dark | c.blur | c.covered | c.bright
    if c.archetype == 'blankwall':
        unusable = np.ones(c.n, bool)  # no work area in view: nothing in it counts as visible activity
    visible_share = float(1 - unusable.mean()) if c.archetype != 'blankwall' else 0.0
    shake_share = float(c.shake.mean())
    activity_share = 0.0 if still else float((c.active & ~unusable).mean())
    checks = {
        'duration': bool(c.seconds >= 20),
        'visible': bool(visible_share >= 0.7),
        'steady': bool(shake_share <= 0.3),
        'continuous': not (still or loop),
        'activity': bool(activity_share >= 0.15),
    }
    if c.seconds < 5 or low_res or visible_share < 0.4:
        label = 'Insufficient quality'
    elif still or loop:
        label = 'Suspicious anomaly'
    elif not all(checks.values()):
        label = 'Needs manual inspection'
    else:
        label = 'No obvious anomaly'
    return {'checks': checks, 'label': label, 'visible_share': round(float(visible_share), 3), 'shake_share': round(shake_share, 3), 'activity_share': round(activity_share, 3)}


def ranges(flags: np.ndarray) -> list[list[float]]:
    out, start = [], None
    for i, f in enumerate(list(flags) + [False]):
        if f and start is None:
            start = i
        elif not f and start is not None:
            out.append([round(start / FPS, 2), round(i / FPS, 2)])
            start = None
    return out


def write(path: Path, frames, size: tuple[int, int], codec: str = 'mp4v') -> None:
    writer = cv2.VideoWriter(str(path), cv2.VideoWriter_fourcc(*codec), FPS, size)
    if not writer.isOpened():
        raise SystemExit('OpenCV cannot write mp4v video here')
    for f in frames:
        writer.write(f)
    writer.release()


def build(rng: random.Random, archetype: str) -> tuple[Clip, list[np.ndarray], dict]:
    seconds = rng.uniform(24, 50)
    if archetype == 'short':
        seconds = rng.uniform(8, 16)
    elif archetype == 'tiny':
        seconds = rng.uniform(2, 4)
    c = Clip(rng, archetype, seconds, blank=archetype == 'blankwall')
    still = loop = low_res = False
    meta: dict = {}
    if archetype == 'dark':
        c.dark[:] = True
    elif archetype == 'partdark':
        meta['problem'] = c.span(c.dark, rng.uniform(0.3, 0.5))
    elif archetype == 'blurry':
        c.blur[:] = True
    elif archetype == 'partblur':
        meta['problem'] = c.span(c.blur, rng.uniform(0.35, 0.5))
    elif archetype == 'shaky':
        meta['problem'] = c.span(c.shake, rng.uniform(0.6, 0.9))
    elif archetype == 'idle':
        c.active[:] = False
    elif archetype == 'covered':
        c.covered[:] = True
    elif archetype == 'overexposed':
        c.bright[:] = True
    elif archetype == 'pan':
        start = int(c.n * rng.uniform(0.3, 0.6))
        c.pan = (start, start + int(FPS * rng.uniform(2, 3.5)))
    elif archetype == 'dim':
        c.light = rng.uniform(0.5, 0.6)
    elif archetype == 'slow':
        c.slow = True
    frames = [c.frame(i) for i in range(c.n)]
    if archetype in ('still', 'slideshow'):
        still = True
        c.active[:] = False
        pictures = [frames[rng.randrange(c.n)]] if archetype == 'still' else [frames[int(k * c.n / 5)] for k in range(5)]
        per = c.n // len(pictures)
        frames = [pictures[min(len(pictures) - 1, i // per)] for i in range(c.n)]  # converted photos: identical frames
    if archetype == 'loop':
        loop = True
        piece = int(c.n * rng.uniform(0.3, 0.45))
        frames = (frames[:piece] * 4)[:c.n]
        meta['loop_seconds'] = round(piece / FPS, 2)
    if archetype == 'lowres':
        low_res = True
        frames = [cv2.resize(f, (320, 180), interpolation=cv2.INTER_AREA) for f in frames]
    t = truth(c, still, loop, low_res)
    t['ranges'] = {
        'unusable': ranges(c.dark | c.blur | c.covered | c.bright | (archetype == 'blankwall')),
        'shake': ranges(c.shake),
        'activity': [] if still or archetype == 'blankwall' else ranges(c.active & ~(c.dark | c.blur | c.covered | c.bright)),
    }
    if c.pan:
        t['ranges']['pan'] = [[round(c.pan[0] / FPS, 2), round(c.pan[1] / FPS, 2)]]
    t.update(meta)
    return c, frames, t


def copy_of(rng: random.Random, frames: list[np.ndarray]) -> list[np.ndarray]:
    """Another account re-uploads the same footage: cropped, rescaled, brighter, re-encoded."""
    crop = rng.uniform(0.03, 0.08)
    scale = rng.uniform(0.75, 0.9)
    gain = rng.uniform(1.05, 1.15)
    out = []
    for f in frames:
        h, w = f.shape[:2]
        y0, x0 = int(h * crop), int(w * crop)
        g = f[y0:h - y0, x0:w - x0]
        g = cv2.resize(g, (int(w * scale) // 2 * 2, int(h * scale) // 2 * 2), interpolation=cv2.INTER_AREA)
        out.append(np.clip(g.astype(np.float32) * gain, 0, 255).astype(np.uint8))
    return out


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument('--set', choices=sorted(SETS), required=True)
    args = parser.parse_args()
    seed, plan, copies = SETS[args.set]
    codec = 'vp09' if args.set == 'demo' else 'mp4v'  # VP9 in MP4 plays in Chrome; OpenCV here cannot write H.264
    rng = random.Random(seed)  # noqa: S311 (seeded test data, not security)
    folder = ROOT / 'synthetic_videos' / args.set
    folder.mkdir(parents=True, exist_ok=True)
    rows: list[dict] = []
    # Frames of good clips wait on disk (lossless .npy, memory-mapped) until the copies are made,
    # so a set never holds several clips in memory at once. Same pixels, same random sequence.
    spill = tempfile.TemporaryDirectory(prefix='clips-', ignore_cleanup_errors=True)
    goods: list[tuple[str, Path, dict]] = []
    order = [a for a, n in plan.items() for _ in range(n)]
    rng.shuffle(order)
    for k, archetype in enumerate(order, start=1):
        clip_id = f'{args.set}-{k:03d}'
        c, frames, t = build(rng, archetype)
        h, w = frames[0].shape[:2]
        path = folder / f'{clip_id}.mp4'
        write(path, frames, (w, h), codec)
        rows.append({'id': clip_id, 'archetype': archetype, 'seconds': round(c.seconds, 2), 'width': w, 'height': h, 'fps': FPS,
                     'expected_label': t.pop('label'), 'checks': t.pop('checks'), **t, 'duplicate_of': None,
                     'sha256': hashlib.sha256(path.read_bytes()).hexdigest(), 'synthetic': True})
        if archetype == 'good':
            store = Path(spill.name) / f'{clip_id}.npy'
            np.save(store, np.stack(frames))
            goods.append((clip_id, store, rows[-1]))
        del frames
        print(clip_id, archetype, rows[-1]['expected_label'])
    for n, (source, store, row) in enumerate(rng.sample(goods, copies), start=1):
        frames = np.load(store, mmap_mode='r')
        clip_id = f'{args.set}-copy-{n:02d}'
        copy = copy_of(rng, frames)
        h, w = copy[0].shape[:2]
        path = folder / f'{clip_id}.mp4'
        write(path, copy, (w, h), codec)
        rows.append({**row, 'id': clip_id, 'archetype': 'copy', 'width': w, 'height': h, 'duplicate_of': source,
                     'sha256': hashlib.sha256(path.read_bytes()).hexdigest()})
        print(clip_id, 'copy of', source)
        del frames, copy
    manifest = ROOT / f'synthetic_videos_{args.set}.jsonl'
    manifest.write_text(''.join(json.dumps(r, sort_keys=True) + '\n' for r in rows), encoding='utf-8')
    print(f'{len(rows)} clips -> {folder}; manifest {manifest.name}')


if __name__ == '__main__':
    main()
