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
- copy-move: repeated image regions found by ORB keypoint self-matching with one shift
- EXIF software tag naming an editing program
- perceptual hashes (pHash, dHash) returned for the cross-worker near-duplicate check,
  which runs in the API because it needs every worker's evidence
"""

from __future__ import annotations

import base64
import time
from io import BytesIO
from typing import Any

import cv2
import imagehash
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
    'copy_move_matches': 18,
}

# Cross-worker near-duplicate rule, applied by the API against other workers' identity evidence:
# both Hamming distances (out of 64 bits) must be at or below these. Tuned on the tuning set.
NEAR_DUPLICATE = {'phash': 8, 'dhash': 10}


def near_duplicate(a: dict[str, str], b: dict[str, str], limits: dict[str, int] | None = None) -> bool:
    lim = limits or NEAR_DUPLICATE
    dist = lambda x, y: bin(int(x, 16) ^ int(y, 16)).count('1')  # noqa: E731
    return dist(a['phash'], b['phash']) <= lim['phash'] and dist(a['dhash'], b['dhash']) <= lim['dhash']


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


def _copy_move(gray: np.ndarray, patch_diff: float = 4.0) -> int:
    """Largest group of keypoint pairs that share one displacement and whose surrounding
    patches are nearly pixel-identical. A copied region carries its own sensor noise with it,
    so it matches far more closely than two prints of the same letter do."""
    orb = cv2.ORB_create(nfeatures=1500)
    kps, desc = orb.detectAndCompute(gray, None)
    if desc is None or len(kps) < 10:
        return 0
    matcher = cv2.BFMatcher(cv2.NORM_HAMMING)
    groups: dict[tuple[int, int], list[tuple[float, float, float, float]]] = {}
    for group in matcher.knnMatch(desc, desc, k=3):
        for m in group[1:]:
            if m.distance > 40:
                continue
            a, b = kps[m.queryIdx].pt, kps[m.trainIdx].pt
            dx, dy = b[0] - a[0], b[1] - a[1]
            if dx * dx + dy * dy < 40 * 40:
                continue
            if dx < 0 or (dx == 0 and dy < 0):  # count each pair once, in one direction
                a, b, dx, dy = b, a, -dx, -dy
            groups.setdefault((int(round(dx / 8)), int(round(dy / 8))), []).append((a[0], a[1], b[0], b[1]))
    g = gray.astype(np.float32)
    h, w = g.shape
    best = 0
    for pairs in sorted(groups.values(), key=len, reverse=True)[:5]:
        verified = 0
        for (ax, ay, bx, by) in pairs:
            ax, ay, bx, by = int(ax), int(ay), int(bx), int(by)
            if min(ax, ay, bx, by) < 8 or max(ax, bx) >= w - 8 or max(ay, by) >= h - 8:
                continue
            d = float(np.abs(g[ay - 8:ay + 8, ax - 8:ax + 8] - g[by - 8:by + 8, bx - 8:bx + 8]).mean())
            if d < patch_diff:
                verified += 1
        best = max(best, verified)
    return best


def _software(img: Image.Image) -> str | None:
    try:
        exif = img.getexif()
    except Exception:  # noqa: BLE001 - unreadable EXIF is simply absent
        return None
    tag = next((k for k, v in ExifTags.TAGS.items() if v == 'Software'), None)
    value = exif.get(tag) if tag is not None else None
    return str(value)[:80] if value else None


def _heatmap(diff: np.ndarray) -> str:
    scaled = np.clip(diff * (255.0 / max(float(np.percentile(diff, 99.5)), 1.0)), 0, 255).astype(np.uint8)
    color = cv2.applyColorMap(scaled, cv2.COLORMAP_INFERNO)
    if color.shape[1] > 800:
        color = cv2.resize(color, (800, int(color.shape[0] * 800 / color.shape[1])), interpolation=cv2.INTER_AREA)
    ok, png = cv2.imencode('.png', color)
    if not ok:
        return ''
    return base64.b64encode(png.tobytes()).decode('ascii')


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
    copy_move = _copy_move(small)
    software = _software(img)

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
    if copy_move >= t['copy_move_matches']:
        strong += 1
        note('copy_move', f'{copy_move} matching points repeat with the same shift (a region may be copied).', 'strong')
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
        },
        'software': software,
        'hashes': {'phash': str(imagehash.phash(rgb)), 'dhash': str(imagehash.dhash(rgb))},
        'heatmapPng': _heatmap(diff) if heatmap else None,
        'nearDuplicate': NEAR_DUPLICATE,
        'methodVersion': METHOD_VERSION,
        'advisory': True,
        'latencyMs': round((time.perf_counter() - started) * 1000, 1),
    }
