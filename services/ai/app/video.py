"""AI-02 skill-video review assistant (advisory only).

Explainable checks on a practical demonstration video. The result says whether the recording
is usable as evidence and where a reviewer should look. It never says whether the worker is
skilled and never confirms the trade: a verifier watches the video and decides.

Stages
1. validate: MP4 container, size, duration and resolution
2. sample a frame every 0.5 s (first 180 s) and keep a 5-per-second fingerprint track
3. per frame: brightness, blown highlights, Laplacian blur variance and edge density (is the
   work area visible at all?)
4. between samples: camera movement by phase correlation, then "activity" as the part of the
   picture that still changes once the camera movement is removed (hands, tools, parts)
5. integrity: a still picture or slideshow turned into a video (identical frames) and footage
   that repeats itself (the same fingerprints at a fixed offset while things move)
6. ORB keypoints on up to 8 usable keyframes, so the API can ask /v1/videos/compare whether
   another account uploaded the same footage or scene (re-encoded, cropped, rescaled or
   brightened); a keyframe matches when enough keypoints agree on one similarity transform
7. timeline segments and up to 8 moments for the reviewer, and five machine-checkable rubric
   items (video-rubric-v1); the trade-specific items stay with the reviewer

Not done, on purpose: trade-tool recognition. Pretrained COCO detectors (YOLO-nano included)
have no class for a screwdriver, pliers, wrench, trowel, pipe or multimeter, so they cannot
show trade compatibility; see docs/model-cards/AI-02.md. Audio is never analysed.

Thresholds were tuned on the synthetic tuning sets only (scripts/make_synthetic_videos.py
--set tune, seed 301, and --set tune2, seed 311). video-v1 was run once on blind set v1
(seed 302); video-v2 fixes its error classes using tune2 only and is run once on blind set v2
(seed 312). Sharpness, detail and activity are measured on contrast-stretched frames, so dim
but usable footage is not penalised; darkness is judged on the original brightness.
"""

from __future__ import annotations

import base64
import math
import os
import struct
import tempfile
import time
from typing import Any

import cv2
import numpy as np

METHOD_VERSION = 'video-v2'
SIGNATURE_VERSION = 'vid-sig-1'
MAX_BYTES = 24 * 1024 * 1024
STEP_S = 0.5
TRACK_S = 0.2
MAX_ANALYSED_S = 180.0
WORK_WIDTH = 320
LABELS = ('No obvious anomaly', 'Needs manual inspection', 'Suspicious anomaly', 'Insufficient quality')
CHECKS = ('duration', 'visible', 'steady', 'continuous', 'activity')
KEYFRAMES = 8
ORB_FEATURES = 48
NO_DETAIL = ('dark', 'bright', 'no_detail')

# Tuned on the synthetic tuning set only.
THRESHOLDS: dict[str, float] = {
    'min_side_px': 240,
    'min_seconds': 5,
    'review_seconds': 20,
    'dark_mean': 40.0,
    'bright_mean': 215.0,
    'blown_fraction': 0.35,
    'blur_variance': 60.0,
    'edge_density': 0.01,
    'shake_px': 6.0,
    'activity_fraction': 0.004,
    'activity_level': 60.0,
    'still_diff': 0.35,
    'repeat_bits': 16,
    'repeat_min_run': 16,
    'repeat_min_gap_s': 4,
    'visible_share': 0.7,
    'visible_min_share': 0.4,
    'steady_share': 0.7,
    'activity_share': 0.15,
    'still_share': 0.8,
    'repeat_share': 0.05,
    'duplicate_inliers': 12,
    'duplicate_spread': 0.4,
    'duplicate_share': 0.375,
}
T = THRESHOLDS


class VideoError(ValueError):
    pass


def _clock(seconds: float) -> str:
    s = round(seconds)
    return f'{s // 60}:{s % 60:02d}'


def _dhash(gray: np.ndarray, size: int = 16) -> np.ndarray:
    """256-bit difference hash of the central 80 % of a frame, as 32 bytes."""
    h, w = gray.shape
    core = gray[int(h * 0.1):int(h * 0.9), int(w * 0.1):int(w * 0.9)]
    small = cv2.resize(core, (size + 1, size), interpolation=cv2.INTER_AREA).astype(np.int16)
    return np.packbits((small[:, 1:] > small[:, :-1]).ravel())


def _bits(a: np.ndarray, b: np.ndarray) -> np.ndarray:
    """Hamming distances between hash arrays (..., 32) uint8, broadcasting."""
    return np.unpackbits(np.bitwise_xor(a, b), axis=-1).sum(axis=-1)


def _runs(flags: list[bool] | np.ndarray) -> list[tuple[int, int]]:
    out, start = [], None
    for i, f in enumerate(list(flags) + [False]):
        if f and start is None:
            start = i
        elif not f and start is not None:
            out.append((start, i))
            start = None
    return out


def _stretch(gray: np.ndarray) -> np.ndarray:
    """Contrast-stretched copy (2nd to 98th percentile), so sharpness and detail are judged the
    same in dim and bright footage. Darkness itself is judged on the original brightness."""
    lo, hi = np.percentile(gray, (2, 98))
    if hi - lo < 8:
        return gray
    return np.clip((gray.astype(np.float32) - lo) * (255.0 / (hi - lo)), 0, 255).astype(np.uint8)


def _frame_quality(gray: np.ndarray) -> dict[str, Any]:
    mean = float(gray.mean())
    blown = float((gray >= 250).mean())
    stretched = _stretch(gray)
    lap = float(cv2.Laplacian(stretched, cv2.CV_64F).var())
    edges = float((cv2.Canny(stretched, 60, 160) > 0).mean())
    problem = None
    if mean < T['dark_mean']:
        problem = 'dark'
    elif mean > T['bright_mean'] or blown > T['blown_fraction']:
        problem = 'bright'
    elif edges < T['edge_density']:
        problem = 'no_detail'
    elif lap < T['blur_variance']:
        problem = 'blur'
    return {'mean': mean, 'blown': blown, 'lap': lap, 'edges': edges, 'problem': problem}


def _motion(prev: np.ndarray, cur: np.ndarray) -> tuple[float, float, float]:
    """Camera shift (px at WORK_WIDTH), activity fraction and mean raw difference."""
    a = cv2.GaussianBlur(prev, (5, 5), 0)
    b = cv2.GaussianBlur(cur, (5, 5), 0)
    raw = float(cv2.absdiff(a, b).mean())
    window = cv2.createHanningWindow(a.shape[::-1], cv2.CV_32F)
    (dx, dy), _ = cv2.phaseCorrelate(a.astype(np.float32), b.astype(np.float32), window)
    h, w = a.shape
    pad = int(min(max(abs(dx), abs(dy)) + 4, min(h, w) // 4))
    best = None
    for sx, sy in ((dx, dy), (-dx, -dy)):
        moved = cv2.warpAffine(a, np.float32([[1, 0, sx], [0, 1, sy]]), (w, h), borderMode=cv2.BORDER_REPLICATE)
        diff = cv2.absdiff(moved, b)[pad:h - pad, pad:w - pad]
        level = float((diff > T['activity_level']).mean())
        best = level if best is None else min(best, level)
    return math.hypot(dx, dy), float(best or 0.0), raw


def _decode(path: str) -> dict[str, Any]:
    cap = cv2.VideoCapture(path)
    try:
        if not cap.isOpened():
            raise VideoError('unreadable')
        fps = cap.get(cv2.CAP_PROP_FPS) or 0.0
        fps = fps if 1 <= fps <= 240 else 30.0
        count = cap.get(cv2.CAP_PROP_FRAME_COUNT) or 0.0
        samples: list[dict[str, Any]] = []
        track: list[np.ndarray] = []
        track_t: list[float] = []
        width = height = 0
        index = 0
        next_sample = next_track = 0.0
        last_t = 0.0
        while True:
            if not cap.grab():
                break
            t = index / fps
            index += 1
            last_t = t
            if t > MAX_ANALYSED_S:
                continue
            if t + 1e-6 < min(next_sample, next_track):
                continue
            ok, frame = cap.retrieve()
            if not ok or frame is None:
                continue
            height, width = frame.shape[:2]
            scale = WORK_WIDTH / width
            gray = cv2.cvtColor(cv2.resize(frame, (WORK_WIDTH, max(8, round(height * scale))), interpolation=cv2.INTER_AREA), cv2.COLOR_BGR2GRAY)
            if t + 1e-6 >= next_track:
                track.append(_dhash(gray))
                track_t.append(t)
                next_track += TRACK_S
            if t + 1e-6 >= next_sample:
                samples.append({'t': t, 'gray': gray})
                next_sample += STEP_S
        if index == 0:
            raise VideoError('unreadable')
        duration = max(last_t + 1 / fps, count / fps if count > 0 else 0.0)
        return {'fps': fps, 'width': width, 'height': height, 'duration': duration, 'frames': index, 'samples': samples,
                'track': np.array(track, np.uint8).reshape(-1, 32), 'track_t': np.array(track_t)}
    finally:
        cap.release()


def _repeats(track: np.ndarray, moving: np.ndarray) -> np.ndarray:
    """Marks fingerprints that repeat earlier footage at one fixed offset during hands-on activity
    (camera sway alone also repeats, so only active parts count)."""
    n = len(track)
    repeated = np.zeros(n, bool)
    min_gap = int(T['repeat_min_gap_s'] / TRACK_S)
    run_len = int(T['repeat_min_run'])
    for d in range(min_gap, n - run_len + 1):
        same = (_bits(track[d:], track[:-d]) <= T['repeat_bits']) & moving[d:]
        for s, e in _runs(same):
            if e - s >= run_len:
                repeated[d + s:d + e] = True
    return repeated


def analyze(data: bytes) -> dict[str, Any]:
    started = time.perf_counter()
    if len(data) > MAX_BYTES:
        raise VideoError('file_size')
    if len(data) < 12 or data[4:8] != b'ftyp':
        raise VideoError('not_mp4')
    handle, path = tempfile.mkstemp(suffix='.mp4', prefix='ai02-')
    try:
        with os.fdopen(handle, 'wb') as f:
            f.write(data)
        media = _decode(path)
    finally:
        try:
            os.unlink(path)  # nothing is kept after the analysis
        except OSError:
            pass
    return _assess(media, started)


def _assess(media: dict[str, Any], started: float) -> dict[str, Any]:
    samples = media['samples']
    duration = float(media['duration'])
    width, height = int(media['width']), int(media['height'])
    analysed = min(duration, MAX_ANALYSED_S)
    reasons: list[dict[str, str]] = []
    for s in samples:
        s.update(_frame_quality(s['gray']))
        s['norm'] = _stretch(s['gray'])
    usable = np.array([s['problem'] is None for s in samples], bool)
    n = len(samples)
    shake = np.zeros(n, bool)
    active = np.zeros(n, bool)
    still = np.zeros(n, bool)
    for i in range(1, n):
        shift, level, raw = _motion(samples[i - 1]['norm'], samples[i]['norm'])
        samples[i]['shift'] = shift
        samples[i]['activity'] = level
        still[i] = raw < T['still_diff']
        detail = samples[i]['problem'] not in NO_DETAIL and samples[i - 1]['problem'] not in NO_DETAIL
        shake[i] = shift > T['shake_px'] and not still[i] and detail
        active[i] = bool(usable[i] and usable[i - 1] and not shake[i] and level >= T['activity_fraction'])
    pairs = max(1, n - 1)
    usable_share = float(usable.mean()) if n else 0.0
    steady_share = 1 - float(shake[1:].sum()) / pairs if n > 1 else 0.0
    activity_share = float(active[1:].sum()) / pairs if n > 1 else 0.0
    still_share = float(still[1:].sum()) / pairs if n > 1 else 0.0

    track, track_t = media['track'], media['track_t']
    # A fingerprint counts as "moving" when the nearest 0.5 s sample shows hands-on activity.
    sample_t = np.array([s['t'] for s in samples]) if n else np.zeros(0)
    nearest = np.clip(np.searchsorted(sample_t, track_t), 0, max(0, n - 1)) if n else np.zeros(len(track), int)
    moving = active[nearest] if n else np.zeros(len(track), bool)
    repeated = _repeats(track, moving) if len(track) > 1 else np.zeros(len(track), bool)
    repeat_share = float(repeated.mean()) if len(track) else 0.0

    # Rubric items a machine can check (video-rubric-v1). The reviewer confirms each one.
    met = {
        'duration': duration >= T['review_seconds'],
        'visible': usable_share >= T['visible_share'],
        'steady': steady_share >= T['steady_share'],
        'continuous': still_share < T['still_share'] and repeat_share < T['repeat_share'],
        'activity': activity_share >= T['activity_share'],
    }
    problem_counts = {k: sum(1 for s in samples if s['problem'] == k) for k in ('dark', 'bright', 'blur', 'no_detail')}
    worst = max(problem_counts, key=lambda k: problem_counts[k]) if any(problem_counts.values()) else None
    problem_text = {'dark': 'too dark', 'bright': 'over-exposed', 'blur': 'out of focus', 'no_detail': 'showing no work area (blank or covered)'}

    low_res = min(width, height) < T['min_side_px']
    if duration < T['min_seconds']:
        reasons.append({'code': 'too_short', 'text': f'The video lasts {duration:.0f} s; a demonstration needs at least {T["review_seconds"]:.0f} s.', 'level': 'strong'})
    elif not met['duration']:
        reasons.append({'code': 'short', 'text': f'The video lasts {duration:.0f} s, under the {T["review_seconds"]:.0f} s the rubric asks for.', 'level': 'moderate'})
    if low_res:
        reasons.append({'code': 'low_resolution', 'text': f'The picture is {width}x{height}; at least {T["min_side_px"]:.0f} px on the short side is needed to see the work.', 'level': 'strong'})
    if not met['visible']:
        reasons.append({'code': 'not_visible', 'text': f'Only {usable_share:.0%} of the video shows the work area clearly; most problem frames are {problem_text.get(worst or "", "unclear")}.', 'level': 'strong' if usable_share < T['visible_min_share'] else 'moderate'})
    if still_share >= T['still_share']:
        reasons.append({'code': 'still_picture', 'text': f'{still_share:.0%} of the video does not change at all: it looks like a still picture or slideshow turned into a video.', 'level': 'strong'})
    if repeat_share >= T['repeat_share']:
        reasons.append({'code': 'repeated_footage', 'text': f'{repeat_share:.0%} of the video repeats earlier footage (possible loop or splice). Watch the marked parts.', 'level': 'strong'})
    if not met['steady'] and still_share < T['still_share']:
        reasons.append({'code': 'shaky', 'text': f'The camera moves sharply for {1 - steady_share:.0%} of the video, which makes the work hard to follow.', 'level': 'moderate'})
    if not met['activity'] and still_share < T['still_share'] and met['visible']:
        reasons.append({'code': 'no_activity', 'text': f'Hands-on movement is visible for only {activity_share:.0%} of the video.', 'level': 'moderate'})
    if not reasons:
        reasons.append({'code': 'usable', 'text': 'The recording is clear, steady and shows hands-on activity. Watch it to judge the work itself.', 'level': 'info'})
    reasons.append({'code': 'not_skill', 'text': 'These checks cover the recording only. They do not judge skill or confirm the trade.', 'level': 'info'})

    if duration < T['min_seconds'] or low_res or usable_share < T['visible_min_share'] or n < 2:
        label = 'Insufficient quality'
    elif not met['continuous']:
        label = 'Suspicious anomaly'
    elif not all(met.values()):
        label = 'Needs manual inspection'
    else:
        label = 'No obvious anomaly'

    kinds = []
    for i, s in enumerate(samples):
        if s['problem']:
            kinds.append(s['problem'])
        elif still[i] and i > 0:
            kinds.append('still')
        elif shake[i]:
            kinds.append('camera_moving')
        elif active[i]:
            kinds.append('activity')
        else:
            kinds.append('no_activity')
    segments = []
    start = 0
    for i in range(1, n + 1):
        if i == n or kinds[i] != kinds[start]:
            segments.append({'start': round(samples[start]['t'], 1), 'end': round(min(duration, samples[i - 1]['t'] + STEP_S), 1), 'kind': kinds[start]})
            start = i
    segments = segments[:120]

    moments: list[dict[str, Any]] = []
    for kind, text in (('dark', 'Too dark'), ('bright', 'Over-exposed'), ('blur', 'Out of focus'), ('no_detail', 'Work area not visible')):
        for s, e in _runs([k == kind for k in kinds]):
            if e - s >= 3:
                a, b = samples[s]['t'], min(duration, samples[e - 1]['t'] + STEP_S)
                moments.append({'start': round(a, 1), 'end': round(b, 1), 'kind': 'check', 'text': f'{text} from {_clock(a)} to {_clock(b)}. Check this part by hand.'})
    for s, e in _runs(shake):
        if e - s >= 4:
            a, b = samples[s]['t'], min(duration, samples[e - 1]['t'] + STEP_S)
            moments.append({'start': round(a, 1), 'end': round(b, 1), 'kind': 'check', 'text': f'Camera moving sharply from {_clock(a)} to {_clock(b)}.'})
    for s, e in _runs(repeated):
        a, b = float(track_t[s]), float(track_t[e - 1]) + TRACK_S
        moments.append({'start': round(a, 1), 'end': round(b, 1), 'kind': 'warning', 'text': f'The footage from {_clock(a)} to {_clock(b)} repeats an earlier part of the video.'})
    activity_runs = sorted(_runs(active), key=lambda r: r[1] - r[0], reverse=True)[:3]
    for s, e in sorted(activity_runs):
        if e - s >= 2:
            a, b = samples[max(0, s - 1)]['t'], min(duration, samples[e - 1]['t'] + STEP_S)
            moments.append({'start': round(a, 1), 'end': round(b, 1), 'kind': 'activity', 'text': f'Hands-on activity from {_clock(a)} to {_clock(b)}: check the tools and each step.'})
    if n >= 4 and duration >= T['min_seconds'] and usable[-4:].mean() >= 0.5:
        a = max(0.0, analysed - 4)
        moments.append({'start': round(a, 1), 'end': round(analysed, 1), 'kind': 'result', 'text': f'End of the video ({_clock(a)}): check that the finished result is shown.'})
    moments = sorted(moments, key=lambda m: m['start'])[:8]

    evidence_text = {
        'duration': f'{duration:.0f} s long',
        'visible': f'work area clear for {usable_share:.0%} of the video',
        'steady': f'camera steady for {steady_share:.0%} of the video',
        'continuous': 'no still picture or repeated footage found' if met['continuous'] else 'still picture or repeated footage found',
        'activity': f'hands-on movement in {activity_share:.0%} of the video',
    }
    checks = [{'id': c, 'status': 'met' if met[c] else 'not_met', 'evidence': evidence_text[c]} for c in CHECKS]
    score = 0 if label == 'Insufficient quality' else round(100 * (0.45 * usable_share + 0.25 * steady_share + 0.3 * min(1.0, activity_share / 0.3)))
    keyframes = _keyframes(samples, [bool(samples[i]['problem'] not in NO_DETAIL and not (still[i] and i > 0)) for i in range(n)])
    return {
        'label': label,
        'reasons': reasons,
        'quality': {
            'score': score,
            'usableShare': round(usable_share, 3),
            'steadyShare': round(steady_share, 3),
            'activityShare': round(activity_share, 3),
            'stillShare': round(still_share, 3),
            'repeatShare': round(repeat_share, 3),
        },
        'media': {'durationS': round(duration, 2), 'analysedS': round(analysed, 2), 'width': width, 'height': height,
                  'fps': round(float(media['fps']), 2), 'samples': n},
        'segments': segments,
        'moments': moments,
        'checks': checks,
        'trade': {'assessed': False, 'reason': 'No evaluated model can recognise trade tools or steps, so trade compatibility is left to the reviewer and the rubric.'},
        'signature': {'version': SIGNATURE_VERSION, 'frames': len(keyframes), 'data': encode_signature(keyframes)},
        'thresholds': {k: THRESHOLDS[k] for k in ('review_seconds', 'visible_share', 'steady_share', 'activity_share')},
        'methodVersion': METHOD_VERSION,
        'advisory': True,
        'latencyMs': round((time.perf_counter() - started) * 1000, 1),
    }


Keyframe = tuple[float, np.ndarray, np.ndarray]  # time (s), keypoints (n, 2) at WORK_WIDTH, ORB descriptors (n, 32)


def _static_mask(samples: list[dict[str, Any]], i: int) -> np.ndarray:
    """255 where the picture stays still around sample i (after removing camera movement), so
    keypoints describe the place and setup, not the moving hands and tools every video shares."""
    cur = cv2.GaussianBlur(samples[i]['norm'], (5, 5), 0)
    h, w = cur.shape
    moving = np.zeros((h, w), np.uint8)
    window = cv2.createHanningWindow((w, h), cv2.CV_32F)
    for j in (i - 1, i + 1):
        if 0 <= j < len(samples) and samples[j]['norm'].shape == (h, w):
            other = cv2.GaussianBlur(samples[j]['norm'], (5, 5), 0)
            (dx, dy), _ = cv2.phaseCorrelate(other.astype(np.float32), cur.astype(np.float32), window)
            best = None
            for sx, sy in ((dx, dy), (-dx, -dy)):
                moved = cv2.warpAffine(other, np.float32([[1, 0, sx], [0, 1, sy]]), (w, h), borderMode=cv2.BORDER_REPLICATE)
                diff = cv2.absdiff(moved, cur)
                if best is None or diff.mean() < best.mean():
                    best = diff
            moving |= (best > T['activity_level']).astype(np.uint8)
    moving = cv2.dilate(moving, np.ones((15, 15), np.uint8))
    return np.where(moving > 0, 0, 255).astype(np.uint8)


def _keyframes(samples: list[dict[str, Any]], eligible: list[bool]) -> list[Keyframe]:
    """ORB keypoints of the static scene in up to KEYFRAMES usable samples spread over the video."""
    idx = [i for i, ok in enumerate(eligible) if ok]
    if not idx:
        return []
    pick = sorted({idx[round(k * (len(idx) - 1) / (KEYFRAMES - 1))] for k in range(KEYFRAMES)})
    orb = cv2.ORB_create(nfeatures=ORB_FEATURES)
    out: list[Keyframe] = []
    for i in pick:
        points, descriptors = orb.detectAndCompute(samples[i]['gray'], _static_mask(samples, i))
        if descriptors is None or len(points) < 8:
            continue
        out.append((float(samples[i]['t']), np.array([p.pt for p in points], np.float32), descriptors[:ORB_FEATURES]))
    return out


def encode_signature(frames: list[Keyframe]) -> str:
    parts = []
    for t, points, descriptors in frames:
        n = len(descriptors)
        coords = np.clip(np.round(points[:n] * 100), 0, 65535).astype('<u2')
        parts.append(struct.pack('<fH', t, n) + coords.tobytes() + descriptors.astype(np.uint8).tobytes())
    return base64.b64encode(b''.join(parts)).decode('ascii')


def decode_signature(data: str) -> list[Keyframe]:
    raw = base64.b64decode(data, validate=True)
    frames: list[Keyframe] = []
    pos = 0
    while pos < len(raw):
        if pos + 6 > len(raw) or len(frames) >= KEYFRAMES:
            raise VideoError('bad_signature')
        t, n = struct.unpack_from('<fH', raw, pos)
        pos += 6
        end = pos + n * 4 + n * 32
        if n == 0 or n > ORB_FEATURES or end > len(raw) or not math.isfinite(t):
            raise VideoError('bad_signature')
        coords = np.frombuffer(raw, '<u2', n * 2, pos).reshape(n, 2).astype(np.float32) / 100
        descriptors = np.frombuffer(raw, np.uint8, n * 32, pos + n * 4).reshape(n, 32)
        frames.append((t, coords, descriptors))
        pos = end
    return frames


def _frame_match(a: Keyframe, b: Keyframe, matcher: cv2.BFMatcher) -> tuple[int, float]:
    """Keypoints of frame a that agree with frame b on one similarity transform (RANSAC inliers),
    and how much of frame a's keypoint area those inliers cover (0..1). A shared object or a
    repeating texture gives clustered inliers; the same footage gives inliers across the scene."""
    pairs = matcher.knnMatch(a[2], b[2], k=2)
    good = [p[0] for p in pairs if len(p) == 2 and p[0].distance < 0.8 * p[1].distance]
    if len(good) < 6:
        return 0, 0.0
    src = np.float32([a[1][m.queryIdx] for m in good])
    dst = np.float32([b[1][m.trainIdx] for m in good])
    transform, inliers = cv2.estimateAffinePartial2D(src, dst, method=cv2.RANSAC, ransacReprojThreshold=3.0)
    if transform is None or inliers is None:
        return 0, 0.0
    scale = math.hypot(transform[0, 0], transform[0, 1])
    agreeing = src[inliers.ravel() == 1]
    if not 0.5 <= scale <= 2.0 or len(agreeing) < 3:
        return 0, 0.0
    spread = cv2.contourArea(cv2.convexHull(agreeing)) / max(1.0, cv2.contourArea(cv2.convexHull(a[1])))
    return len(agreeing), float(spread)


def _same_scene(a: Keyframe, b: Keyframe, matcher: cv2.BFMatcher) -> bool:
    inliers, spread = _frame_match(a, b, matcher)
    return inliers >= T['duplicate_inliers'] and spread >= T['duplicate_spread']


def signature_overlap(mine: list[Keyframe], other: list[Keyframe]) -> float:
    """Share of my keyframes whose picture details also appear in a keyframe of the other video (0..1)."""
    if not mine or not other:
        return 0.0
    matcher = cv2.BFMatcher(cv2.NORM_HAMMING)
    hits = sum(1 for a in mine if any(_same_scene(a, b, matcher) for b in other))
    return hits / len(mine)
