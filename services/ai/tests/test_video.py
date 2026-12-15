"""AI-02 unit tests on clips drawn here (synthetic: a textured board and a moving block)."""

import os
import tempfile
import unittest

import cv2
import numpy as np
from fastapi.testclient import TestClient

from app.main import app
from app.video import LABELS, VideoError, analyze, decode_signature, signature_overlap

FPS = 10


def board(seed: int) -> np.ndarray:
    rng = np.random.default_rng(seed)
    noise = cv2.GaussianBlur(rng.normal(128, 50, (320, 448)).astype(np.float32), (0, 0), 1.5)
    img = np.clip(noise, 0, 255).astype(np.uint8)
    img = cv2.cvtColor(img, cv2.COLOR_GRAY2BGR)
    for _ in range(40):  # parts, screws and marks on the board
        x, y = int(rng.integers(0, 420)), int(rng.integers(0, 300))
        colour = tuple(int(c) for c in rng.integers(0, 255, 3))
        if rng.random() < 0.5:
            cv2.rectangle(img, (x, y), (x + int(rng.integers(8, 40)), y + int(rng.integers(8, 30))), colour, -1)
        else:
            cv2.circle(img, (x, y), int(rng.integers(3, 12)), colour, -1)
    return img


def clip(seed: int = 1, seconds: float = 24, *, dark: bool = False, still: bool = False, moving: bool = True, crop: float = 0.0) -> bytes:
    base = board(seed)
    noise = np.random.default_rng(seed + 100)
    frames = []
    for i in range(int(seconds * FPS)):
        img = base.copy()
        if moving and not still:
            t = i / FPS
            x, y = int(200 + 120 * np.sin(1.7 * t)), int(160 + 60 * np.sin(1.1 * t))
            cv2.circle(img, (x, y), 26, (120, 160, 205), -1)
        f = img[40:280, 64:384]
        if crop:
            h, w = f.shape[:2]
            c = int(h * crop)
            f = cv2.resize(f[c:h - c, c:w - c], (288, 216))
        if not still:  # a real camera adds sensor noise to every frame
            f = np.clip(f.astype(np.float32) + noise.normal(0, 3, f.shape), 0, 255).astype(np.uint8)
        if dark:
            f = (f * 0.1).astype(np.uint8)
        frames.append(frames[0] if still and frames else f)
    handle, path = tempfile.mkstemp(suffix='.mp4')
    os.close(handle)
    try:
        h, w = frames[0].shape[:2]
        writer = cv2.VideoWriter(path, cv2.VideoWriter_fourcc(*'mp4v'), FPS, (w, h))
        for f in frames:
            writer.write(f)
        writer.release()
        with open(path, 'rb') as fh:
            return fh.read()
    finally:
        os.unlink(path)


class VideoTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.good = analyze(clip(1))

    def test_clear_demonstration_has_no_obvious_anomaly(self):
        out = self.good
        self.assertEqual(out['label'], 'No obvious anomaly')
        self.assertTrue(out['advisory'])
        self.assertEqual({c['status'] for c in out['checks']}, {'met'})
        self.assertFalse(out['trade']['assessed'])
        self.assertTrue(any(m['kind'] == 'activity' for m in out['moments']))
        self.assertTrue(any(m['kind'] == 'result' for m in out['moments']))

    def test_never_judges_skill(self):
        text = ' '.join(r['text'] for r in self.good['reasons']).lower()
        self.assertIn('do not judge skill', text)
        for word in ('skilled', 'competent', 'genuine', 'fake', 'certified'):
            self.assertNotIn(word, text)
        self.assertIn(self.good['label'], LABELS)

    def test_dark_video_is_insufficient(self):
        out = analyze(clip(2, dark=True))
        self.assertEqual(out['label'], 'Insufficient quality')
        self.assertEqual(out['quality']['score'], 0)

    def test_short_video_needs_inspection(self):
        out = analyze(clip(3, seconds=10))
        self.assertEqual(out['label'], 'Needs manual inspection')
        self.assertEqual(next(c for c in out['checks'] if c['id'] == 'duration')['status'], 'not_met')

    def test_no_activity_needs_inspection(self):
        out = analyze(clip(4, moving=False))
        self.assertEqual(next(c for c in out['checks'] if c['id'] == 'activity')['status'], 'not_met')
        self.assertEqual(out['label'], 'Needs manual inspection')

    def test_still_picture_is_flagged(self):
        out = analyze(clip(5, still=True))
        self.assertEqual(out['label'], 'Suspicious anomaly')
        self.assertIn('still_picture', [r['code'] for r in out['reasons']])

    def test_rejects_non_video(self):
        with self.assertRaises(VideoError):
            analyze(b'\x89PNG\r\n\x1a\n' + b'0' * 100)
        with self.assertRaises(VideoError):
            analyze(b'\x00\x00\x00\x18ftypisom' + b'\x00' * 200)

    def test_cropped_copy_matches_and_other_board_does_not(self):
        mine = decode_signature(self.good['signature']['data'])
        copy = decode_signature(analyze(clip(1, crop=0.06))['signature']['data'])
        other = decode_signature(analyze(clip(9))['signature']['data'])
        self.assertGreaterEqual(len(mine), 3)
        self.assertGreaterEqual(signature_overlap(copy, mine), 0.5)
        self.assertLess(signature_overlap(other, mine), 0.5)

    def test_bad_signature_is_refused(self):
        with self.assertRaises(VideoError):
            decode_signature('AAAA')


class VideoEndpointTests(unittest.TestCase):
    def setUp(self):
        self.client = TestClient(app)

    def test_analyze_refuses_non_mp4(self):
        r = self.client.post('/v1/videos/analyze', content=b'not a video at all', headers={'Content-Type': 'application/octet-stream'})
        self.assertEqual(r.status_code, 422)

    def test_compare_refuses_bad_signature(self):
        r = self.client.post('/v1/videos/compare', json={'version': 'vid-sig-1', 'data': 'AAAA', 'candidates': []})
        self.assertEqual(r.status_code, 422)

    def test_models_lists_ai02(self):
        ids = [m['id'] for m in self.client.get('/v1/models').json()['modules']]
        self.assertIn('AI-02', ids)


if __name__ == '__main__':
    unittest.main()
