"""AI-01 document authenticity screening (advisory only).

Explainable image checks on an identity or certificate image. The result is one of four
labels and never says "genuine" or "fake": a person always decides. Thresholds were tuned
on the synthetic tuning set only (scripts/make_synthetic_ids.py, seed 101); the blind set
was run once afterwards. See docs/model-cards/AI-01.md.

Checks
- quality: resolution, Laplacian blur variance, brightness, glare
- error level analysis (ELA): re-encode at quality 90 and look for regions whose error
  differs from the rest of the image (pasted content saved at another quality)
- JPEG quantisation tables: non-standard tables mean the file was written by editing software
- double compression: periodic gaps or peaks in DCT coefficient histograms
- copy-move: keypoints on the noise residual matched against the same image; a copied region
  repeats with one shift and with identical noise
- noise inconsistency: a pasted, digitally drawn patch lacks the sensor noise of the photo
- EXIF software tag naming an editing program
- card signature for the cross-worker near-duplicate check: the card is found, straightened
  and reduced to a contrast-normalised 192x120 picture; the API stores it and asks
  /v1/documents/compare to measure it against other workers' identity documents
"""

from __future__ import annotations

import base64
import time
from io import BytesIO
from typing import Any

import cv2
import numpy as np
from PIL import ExifTags, Image, UnidentifiedImageError

METHOD_VERSION = 'doc-v1'
LABELS = ('No obvious anomaly', 'Needs manual inspection', 'Suspicious anomaly', 'Insufficient quality')
MAX_BYTES = 15 * 1024 * 1024
Image.MAX_IMAGE_PIXELS = 40_000_000  # refuses decompression bombs

# Tuned on the synthetic tuning set only.
THRESHOLDS: dict[str, float] = {
    'min_side_px': 400,
    'blur_variance': 60.0,
    'dark_mean': 55.0,
    'bright_mean': 230.0,
    'glare_fraction': 0.06,
    'ela_moderate': 3.0,
    'ela_strong': 5.0,
    'quant_table_distance': 0.75,
    'double_compression': 0.12,
    'copy_move_moderate': 4,
    'copy_move_strong': 6,
    'copy_move_patch_diff': 1.6,
    'low_noise_blocks': 11,
    'near_duplicate_distance': 0.15,
}

EDITORS = ('photoshop', 'gimp', 'snapseed', 'picsart', 'canva', 'lightroom', 'pixlr', 'paint.net', 'affinity', 'facetune', 'polarr', 'photoscape')

_STD_LUMA = np.array([
    16, 11, 10, 16, 24, 40, 51, 61, 12, 12, 14, 19, 26, 58, 60, 55, 14, 13, 16, 24, 40, 57, 69, 56,
    14, 17, 22, 29, 51, 87, 80, 62, 18, 22, 37, 56, 68, 109, 103, 77, 24, 35, 55, 64, 81, 104, 113, 92,
    49, 64, 78, 87, 103, 121, 120, 101, 72, 92, 95, 98, 112, 100, 103, 99,
], dtype=np.float64)
_ZIGZAG = np.array([
    0, 1, 8, 16, 9, 2, 3, 10, 17, 24, 32, 25, 18, 11, 4, 5, 12, 19, 26, 33, 40, 48, 41, 34, 27, 20, 13, 6, 7, 14, 21,
    28, 35, 42, 49, 56, 57, 50, 43, 36, 29, 22, 15, 23, 30, 37, 44, 51, 58, 59, 52, 45, 38, 31, 39, 46, 53, 60, 61, 54,
    47, 55, 62, 63,
])
_N = 8
_DCT = np.array([[np.sqrt((1 if k == 0 else 2) / _N) * np.cos((2 * n + 1) * k * np.pi / (2 * _N)) for n in range(_N)] for k in range(_N)])


class DocumentError(ValueError):
    pass


def _scaled_luma(quality: int) -> np.ndarray:
    scale = 5000 / quality if quality < 50 else 200 - 2 * quality
    return np.clip(np.floor((_STD_LUMA * scale + 50) / 100), 1, 255)


def _quant_check(img: Image.Image) -> tuple[float | None, int | None, np.ndarray | None]:
    """Distance of the luminance table from the nearest standard (libjpeg) table, the estimated
    quality, and the table in natural order."""
    tables = getattr(img, 'quantization', None)
    if not tables or 0 not in tables:
        return None, None, None
    raw = np.array(tables[0], dtype=np.float64)
    if raw.size != 64:
        return None, None, None
    best = (float('inf'), 0, raw)
    # Some writers report zigzag order, others natural order: accept either.
    candidates = [raw, np.empty(64)]
    candidates[1][_ZIGZAG] = raw
    for q in range(1, 101):
        ref = _scaled_luma(q)
        for table in candidates:
            d = float(np.mean(np.abs(table - ref)))
            if d < best[0]:
                best = (d, q, table)
    return best[0], best[1], best[2]


def _double_compression(gray: np.ndarray, table: np.ndarray) -> float:
    """Rising mass in what should be a falling histogram of quantised DCT coefficients."""
    h, w = (gray.shape[0] // 8) * 8, (gray.shape[1] // 8) * 8
    if h < 64 or w < 64:
        return 0.0
    blocks = gray[:h, :w].astype(np.float64).reshape(h // 8, 8, w // 8, 8).transpose(0, 2, 1, 3).reshape(-1, 8, 8) - 128
    coefs = np.einsum('ij,njk,lk->nil', _DCT, blocks, _DCT)
    q = table.reshape(8, 8)
    score = 0.0
    positions = [(0, 1), (1, 0), (1, 1), (0, 2), (2, 0)]
    for (r, c) in positions:
        vals = np.abs(np.rint(coefs[:, r, c] / max(q[r, c], 1.0))).astype(np.int64)
        hist = np.bincount(vals, minlength=16)[1:16].astype(np.float64)
        total = hist.sum()
        if total < 200:
            continue
        rises = np.clip(np.diff(hist), 0, None).sum()
        score += rises / total
    return score / len(positions)


def _ela(rgb: Image.Image) -> tuple[float, float, np.ndarray]:
    buf = BytesIO()
    rgb.save(buf, 'JPEG', quality=90)
    again = np.asarray(Image.open(BytesIO(buf.getvalue())).convert('RGB'), dtype=np.int16)
    diff = np.abs(np.asarray(rgb, dtype=np.int16) - again).max(axis=2).astype(np.float32)
    h, w = (diff.shape[0] // 16) * 16, (diff.shape[1] // 16) * 16
    blocks = diff[:h, :w].reshape(h // 16, 16, w // 16, 16).mean(axis=(1, 3))
    median = float(np.median(blocks))
    score = (float(np.percentile(blocks, 99)) - median) / (median + 1.0)
    return float(diff.mean()), score, diff


def _residual(gray: np.ndarray) -> np.ndarray:
    g = gray.astype(np.float32)
    return g - cv2.GaussianBlur(g, (0, 0), 1.5)


def _copy_move(gray: np.ndarray, t: dict[str, float]) -> tuple[int, list[list[int]]]:
    """Copied regions carry their own sensor noise with them. Keypoints are found on the
    contrast-normalised noise residual (spread over a grid so text does not take them all),
    matched against the same image, grouped by displacement and kept only when a 24 px patch
    around both points is nearly pixel-identical. Returns the size of the largest group and
    the boxes of its source and target points."""
    g = gray.astype(np.float32)
    h, w = g.shape
    r = _residual(gray)
    norm = cv2.normalize(r / (cv2.GaussianBlur(np.abs(r), (0, 0), 6) + 1), None, 0, 255, cv2.NORM_MINMAX).astype(np.uint8)
    cells: dict[tuple[int, int], list[Any]] = {}
    for kp in cv2.FastFeatureDetector_create(threshold=8).detect(norm, None):
        cells.setdefault((int(kp.pt[0]) // 16, int(kp.pt[1]) // 16), []).append(kp)
    chosen = [kp for group in cells.values() for kp in sorted(group, key=lambda k: -k.response)[:3]]
    kps, desc = cv2.ORB_create(edgeThreshold=16, patchSize=15).compute(norm, chosen)
    if desc is None or len(kps) < 10:
        return 0, []
    half = 12
    groups: dict[tuple[int, int], set[tuple[int, int, int, int]]] = {}
    for pair in cv2.BFMatcher(cv2.NORM_HAMMING).knnMatch(desc, desc, k=2):
        if len(pair) < 2 or pair[1].distance > 50:
            continue
        a, b = kps[pair[1].queryIdx].pt, kps[pair[1].trainIdx].pt
        ax, ay, bx, by = (round(v) for v in (a[0], a[1], b[0], b[1]))
        dx, dy = bx - ax, by - ay
        if dx * dx + dy * dy < 50 * 50:
            continue
        if dx < 0 or (dx == 0 and dy < 0):  # one direction per pair
            ax, ay, bx, by, dx, dy = bx, by, ax, ay, -dx, -dy
        if min(ax, ay, bx, by) < half or max(ax, bx) >= w - half or max(ay, by) >= h - half:
            continue
        if float(np.abs(g[ay - half:ay + half, ax - half:ax + half] - g[by - half:by + half, bx - half:bx + half]).mean()) > t['copy_move_patch_diff']:
            continue
        groups.setdefault((dx // 4, dy // 4), set()).add((ax, ay, bx, by))
    if not groups:
        return 0, []
    best = max(groups.values(), key=len)
    pts = np.array(sorted(best))
    boxes = [[int(pts[:, 0].min()) - half, int(pts[:, 1].min()) - half, int(pts[:, 0].max()) + half, int(pts[:, 1].max()) + half],
             [int(pts[:, 2].min()) - half, int(pts[:, 3].min()) - half, int(pts[:, 2].max()) + half, int(pts[:, 3].max()) + half]]
    return len(best), boxes if len(best) >= 2 else []


def _noise_inconsistency(gray: np.ndarray) -> tuple[int, float, list[int] | None]:
    """A pasted, digitally drawn patch has almost no sensor noise inside a photo that is noisy
    everywhere else. Returns the largest connected group of 16 px blocks whose noise is under
    a quarter of the image median, the median noise itself, and that group's box."""
    g = gray.astype(np.float32)
    r = g - cv2.medianBlur(gray, 3).astype(np.float32)
    b = 16
    h, w = (g.shape[0] // b) * b, (g.shape[1] // b) * b
    noise = r[:h, :w].reshape(h // b, b, w // b, b).std(axis=(1, 3))
    tiles = gray[:h, :w].reshape(h // b, b, w // b, b)
    clipped = ((tiles <= 3) | (tiles >= 252)).mean(axis=(1, 3))
    usable = clipped < 0.05  # clipped blacks and whites carry no noise either
    if usable.sum() < 50:
        return 0, 0.0, None
    median = float(np.median(noise[usable]))
    if median < 0.3:  # a scan or screenshot with no sensor noise anywhere: the check does not apply
        return 0, median, None
    low = ((noise < 0.25 * median) & usable).astype(np.uint8)
    n, _, stats, _ = cv2.connectedComponentsWithStats(low, connectivity=4)
    if n <= 1:
        return 0, median, None
    i = 1 + int(np.argmax(stats[1:, cv2.CC_STAT_AREA]))
    x, y, bw, bh, area = (int(v) for v in stats[i])
    return area, median, [x * b, y * b, (x + bw) * b, (y + bh) * b]


SIGNATURE_SIZE = (192, 120)
SIGNATURE_VERSION = 'card-sig-1'


def card_signature(gray: np.ndarray) -> tuple[np.ndarray, bool]:
    """Find the card (the largest bright region), straighten it to a fixed size and keep a
    contrast-normalised picture of its content. Two photos of the same card give nearly the
    same picture; two different cards printed from one template do not, because names,
    numbers and signatures differ."""
    smooth = cv2.GaussianBlur(gray, (0, 0), 3)
    _, mask = cv2.threshold(smooth, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)
    mask = cv2.morphologyEx(mask, cv2.MORPH_CLOSE, np.ones((15, 15), np.uint8))
    contours, _ = cv2.findContours(mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    h, w = gray.shape
    corners = np.float32([[0, 0], [w - 1, 0], [w - 1, h - 1], [0, h - 1]])
    found = False
    if contours:
        c = max(contours, key=cv2.contourArea)
        if cv2.contourArea(c) > 0.2 * gray.size:
            box = cv2.boxPoints(cv2.minAreaRect(c))
            s, d = box.sum(1), np.diff(box, axis=1).ravel()
            corners = np.float32([box[np.argmin(s)], box[np.argmin(d)], box[np.argmax(s)], box[np.argmax(d)]])
            found = True
    big = (384, 240)
    # Corners map to pixel centres so that a card turned 180° gives exactly the flipped picture.
    m = cv2.getPerspectiveTransform(corners, np.float32([[0, 0], [big[0] - 1, 0], [big[0] - 1, big[1] - 1], [0, big[1] - 1]]))
    warped = cv2.GaussianBlur(cv2.warpPerspective(gray, m, big).astype(np.float32), (0, 0), 1.5)
    mu = cv2.GaussianBlur(warped, (0, 0), 9)
    sd = np.sqrt(cv2.GaussianBlur((warped - mu) ** 2, (0, 0), 9)) + 12
    sig = cv2.resize((warped - mu) / sd, SIGNATURE_SIZE, interpolation=cv2.INTER_AREA)
    return np.clip(np.round(sig * 40), -127, 127).astype(np.int8), found


def encode_signature(sig: np.ndarray) -> str:
    return base64.b64encode(sig.tobytes()).decode('ascii')


def decode_signature(text: str) -> np.ndarray:
    raw = np.frombuffer(base64.b64decode(text, validate=True), dtype=np.int8)
    if raw.size != SIGNATURE_SIZE[0] * SIGNATURE_SIZE[1]:
        raise DocumentError('bad_signature')
    return raw.reshape(SIGNATURE_SIZE[1], SIGNATURE_SIZE[0])


def signature_distance(a: np.ndarray, b: np.ndarray) -> float:
    """97th percentile of 4x4 block differences, best over ±1 px shifts and a 180° turn."""
    fa = a.astype(np.float32) / 40
    best = float('inf')
    for cand in (b, b[::-1, ::-1]):
        fb = cand.astype(np.float32) / 40
        for dx in (-1, 0, 1):
            for dy in (-1, 0, 1):
                diff = np.abs(fa - np.roll(np.roll(fb, dy, 0), dx, 1))[4:-4, 4:-4]
                blocks = diff.reshape(diff.shape[0] // 4, 4, diff.shape[1] // 4, 4).mean(axis=(1, 3))
                best = min(best, float(np.percentile(blocks, 97)))
    return best


def near_duplicate(a: str, b: str, limit: float | None = None) -> tuple[bool, float]:
    d = signature_distance(decode_signature(a), decode_signature(b))
    return d <= (THRESHOLDS['near_duplicate_distance'] if limit is None else limit), round(d, 3)


def _software(img: Image.Image) -> str | None:
    try:
        exif = img.getexif()
    except Exception:  # noqa: BLE001 - unreadable EXIF is simply absent
        return None
    tag = next((k for k, v in ExifTags.TAGS.items() if v == 'Software'), None)
    value = exif.get(tag) if tag is not None else None
    return str(value)[:80] if value else None


def _heatmap(diff: np.ndarray, boxes: list[list[int]]) -> str:
    """ELA heat map (block-averaged, at most 480 px wide, JPEG so it stays small) with the
    regions other checks point at outlined in cyan."""
    f = min(1.0, 480 / diff.shape[1])
    small = cv2.resize(diff, (max(1, int(diff.shape[1] * f)), max(1, int(diff.shape[0] * f))), interpolation=cv2.INTER_AREA)
    scaled = np.clip(small * (255.0 / max(float(np.percentile(small, 99.5)), 1.0)), 0, 255)
    color = cv2.applyColorMap(scaled.astype(np.uint8), cv2.COLORMAP_INFERNO)
    for box in boxes:
        if len(box) == 4:
            x0, y0, x1, y1 = (int(v * f) for v in box)
            cv2.rectangle(color, (x0, y0), (x1, y1), (255, 255, 0), 2)
    ok, jpg = cv2.imencode('.jpg', color, [cv2.IMWRITE_JPEG_QUALITY, 82])
    if not ok:
        return ''
    return base64.b64encode(jpg.tobytes()).decode('ascii')


def analyze(data: bytes, *, heatmap: bool = True, thresholds: dict[str, float] | None = None) -> dict[str, Any]:
    t = {**THRESHOLDS, **(thresholds or {})}
    started = time.perf_counter()
    if not data or len(data) > MAX_BYTES:
        raise DocumentError('file_size')
    try:
        img = Image.open(BytesIO(data))
        img.load()
    except (UnidentifiedImageError, OSError, Image.DecompressionBombError) as exc:
        raise DocumentError('not_an_image') from exc
    if img.format not in ('JPEG', 'PNG'):
        raise DocumentError('unsupported_format')

    rgb = img.convert('RGB')
    arr = np.asarray(rgb)
    gray = cv2.cvtColor(arr, cv2.COLOR_RGB2GRAY)
    small = cv2.resize(gray, (1000, int(gray.shape[0] * 1000 / gray.shape[1]))) if gray.shape[1] > 1000 else gray
    blur = float(cv2.Laplacian(small, cv2.CV_64F).var())
    brightness = float(gray.mean())
    glare = float((gray >= 250).mean())
    ela_mean, ela_score, diff = _ela(rgb)
    quant_distance, quality_estimate, table = _quant_check(img) if img.format == 'JPEG' else (None, None, None)
    double = _double_compression(gray, table) if table is not None else 0.0
    # Copy-move needs the original pixel grid (resampling breaks exact copies), so only very
    # large photos are reduced, to 1600 px wide.
    scale = 1600 / gray.shape[1] if gray.shape[1] > 1600 else 1.0
    work = cv2.resize(gray, (1600, int(gray.shape[0] * scale)), interpolation=cv2.INTER_AREA) if scale < 1 else gray
    copy_move, copy_boxes = _copy_move(work, t)
    low_noise, noise_median, noise_box = _noise_inconsistency(gray)
    signature, card_found = card_signature(gray)
    software = _software(img)
    boxes = [[int(v / scale) for v in b] for b in copy_boxes] if copy_move >= t['copy_move_moderate'] else []

    reasons: list[dict[str, str]] = []
    def note(code: str, text: str, level: str) -> None:
        reasons.append({'code': code, 'text': text, 'level': level})

    quality_problems = 0
    if min(arr.shape[0], arr.shape[1]) < t['min_side_px']:
        quality_problems += 1
        note('low_resolution', f'Image is only {arr.shape[1]}×{arr.shape[0]} pixels.', 'quality')
    if blur < t['blur_variance']:
        quality_problems += 1
        note('blurred', f'Text edges are soft (sharpness {blur:.0f}, below {t["blur_variance"]:.0f}).', 'quality')
    if brightness < t['dark_mean']:
        quality_problems += 1
        note('too_dark', f'Image is too dark (mean brightness {brightness:.0f}).', 'quality')
    if brightness > t['bright_mean']:
        quality_problems += 1
        note('overexposed', f'Image is overexposed (mean brightness {brightness:.0f}).', 'quality')
    if glare > t['glare_fraction']:
        quality_problems += 1
        note('glare', f'{glare:.0%} of the image is washed out by glare.', 'quality')

    strong = moderate = 0
    if software and any(e in software.lower() for e in EDITORS):
        strong += 1
        note('editing_software', f'File metadata names editing software: {software}.', 'strong')
    if ela_score >= t['ela_strong']:
        strong += 1
        note('ela_region', 'One region compresses very differently from the rest (possible pasted content). See the heat map.', 'strong')
    elif ela_score >= t['ela_moderate']:
        moderate += 1
        note('ela_region', 'Some areas compress differently from the rest. Compare them in the heat map.', 'moderate')
    if copy_move >= t['copy_move_strong']:
        strong += 1
        note('copy_move', f'{copy_move} points repeat with one shift and identical noise (a region may be copied). The two areas are outlined.', 'strong')
    elif copy_move >= t['copy_move_moderate']:
        moderate += 1
        note('copy_move', f'{copy_move} points repeat with one shift (a small region may be copied). Compare the two outlined areas.', 'moderate')
    if low_noise >= t['low_noise_blocks']:
        strong += 1
        boxes.append(noise_box or [])
        note('noise_inconsistency', 'One area has almost none of the camera noise seen everywhere else (possible pasted content). It is outlined.', 'strong')
    if quant_distance is not None and quant_distance > t['quant_table_distance']:
        moderate += 1
        note('custom_quantisation', 'JPEG tables are not the standard camera or phone tables (saved by other software).', 'moderate')
    if double >= t['double_compression']:
        moderate += 1
        note('double_compression', 'The file looks compressed more than once (it may have been re-saved after editing).', 'moderate')

    if quality_problems:
        label = 'Insufficient quality'
    elif strong or moderate >= 2:
        label = 'Suspicious anomaly'
    elif moderate:
        label = 'Needs manual inspection'
    else:
        label = 'No obvious anomaly'
        note('no_anomaly', 'No check found an obvious anomaly. A person still reviews the document.', 'info')

    return {
        'label': label,
        'reasons': reasons,
        'scores': {
            'width': int(arr.shape[1]), 'height': int(arr.shape[0]), 'blurVariance': round(blur, 1),
            'brightness': round(brightness, 1), 'glareFraction': round(glare, 4), 'elaMean': round(ela_mean, 2),
            'elaScore': round(ela_score, 2), 'quantTableDistance': None if quant_distance is None else round(quant_distance, 3),
            'jpegQualityEstimate': quality_estimate, 'doubleCompression': round(double, 3), 'copyMoveMatches': copy_move,
            'lowNoiseBlocks': low_noise, 'noiseMedian': round(noise_median, 2),
        },
        'software': software,
        'regions': boxes,
        'signature': {'version': SIGNATURE_VERSION, 'width': SIGNATURE_SIZE[0], 'height': SIGNATURE_SIZE[1],
                      'cardFound': card_found, 'data': encode_signature(signature)},
        'heatmapJpeg': _heatmap(diff, boxes) if heatmap else None,
        'methodVersion': METHOD_VERSION,
        'advisory': True,
        'latencyMs': round((time.perf_counter() - started) * 1000, 1),
    }
