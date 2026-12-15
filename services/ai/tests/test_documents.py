"""AI-01 unit tests on images drawn here (synthetic, no real documents)."""

import unittest
from io import BytesIO

import numpy as np
from fastapi.testclient import TestClient
from PIL import Image, ImageDraw, ImageFilter

from app.documents import (
    LABELS,
    THRESHOLDS,
    DocumentError,
    analyze,
    decode_signature,
    near_duplicate,
    signature_distance,
)
from app.main import app


def photo(seed: int, *, name: str = 'Sample Person', address: str = 'Sample Lane', blur: bool = False, dark: bool = False) -> Image.Image:
    rng = np.random.default_rng(seed)
    card = Image.new('RGB', (900, 560), (236, 240, 232))
    d = ImageDraw.Draw(card)
    d.rectangle((0, 0, 900, 80), fill=(30, 70, 120))
    d.text((24, 20), 'SAMPLE CARD - SYNTHETIC', fill=(255, 255, 255))
    for i, line in enumerate((name, f'SMP-{seed:04d}-{seed * 7 % 9999:04d}', address)):
        d.text((300, 150 + 70 * i), line, fill=(20, 20, 20), font_size=34)
    d.rectangle((40, 130, 240, 400), fill=(200, 205, 210))
    canvas = Image.new('RGB', (1100, 760), (80, 65, 50))
    canvas.paste(card.rotate(float(rng.uniform(-2, 2)), expand=True, fillcolor=(80, 65, 50)), (90, 90))
    arr = np.asarray(canvas, dtype=np.float32) + rng.normal(0, 4, (760, 1100, 3))
    if dark:
        arr *= 0.2
    # A phone lens is never perfectly sharp.
    return Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(5 if blur else 0.6))


def jpeg(img: Image.Image, q: int = 92) -> bytes:
    buf = BytesIO()
    img.save(buf, 'JPEG', quality=q)
    return buf.getvalue()


class AnalyzeTests(unittest.TestCase):
    def test_clean_photo_has_no_obvious_anomaly(self):
        out = analyze(jpeg(photo(1)))
        self.assertEqual(out['label'], 'No obvious anomaly')
        self.assertTrue(out['advisory'])
        self.assertIn(out['label'], LABELS)
        self.assertTrue(out['heatmapJpeg'])
        self.assertTrue(out['signature']['cardFound'])

    def test_never_says_genuine_or_fake(self):
        out = analyze(jpeg(photo(2)))
        text = ' '.join([out['label'], *(r['text'] for r in out['reasons'])]).lower()
        self.assertNotIn('genuine', text)
        self.assertNotIn('fake', text)

    def test_quality_problems(self):
        self.assertEqual(analyze(jpeg(photo(3, blur=True)))['label'], 'Insufficient quality')
        self.assertEqual(analyze(jpeg(photo(3, dark=True)))['label'], 'Insufficient quality')
        small = BytesIO()
        photo(3).resize((300, 200)).save(small, 'PNG')
        self.assertIn('low_resolution', [r['code'] for r in analyze(small.getvalue())['reasons']])

    def test_pasted_noise_free_patch_is_flagged(self):
        img = photo(4)
        patch = Image.new('RGB', (300, 48), (236, 240, 232))
        ImageDraw.Draw(patch).text((4, 4), 'Other Name', fill=(20, 20, 20), font_size=34)
        img.paste(patch, (395, 235))
        out = analyze(jpeg(img))
        self.assertIn('noise_inconsistency', [r['code'] for r in out['reasons']])
        self.assertIn(out['label'], ('Needs manual inspection', 'Suspicious anomaly'))
        self.assertTrue(out['regions'])

    def test_copied_region_is_flagged(self):
        img = photo(5)
        img.paste(img.crop((420, 330, 580, 400)), (640, 470))
        out = analyze(jpeg(img))
        self.assertGreaterEqual(out['scores']['copyMoveMatches'], THRESHOLDS['copy_move_moderate'])
        self.assertIn(out['label'], ('Needs manual inspection', 'Suspicious anomaly'))

    def test_editing_software_tag(self):
        img = photo(6)
        exif = img.getexif()
        exif[0x0131] = 'Adobe Photoshop 25.0'
        buf = BytesIO()
        img.save(buf, 'JPEG', quality=92, exif=exif)
        out = analyze(buf.getvalue())
        self.assertEqual(out['label'], 'Suspicious anomaly')
        self.assertIn('editing_software', [r['code'] for r in out['reasons']])

    def test_rejects_non_images(self):
        with self.assertRaises(DocumentError):
            analyze(b'not an image at all')
        with self.assertRaises(DocumentError):
            analyze(b'')
        gif = BytesIO()
        photo(7).save(gif, 'GIF')
        with self.assertRaises(DocumentError):
            analyze(gif.getvalue())


class SignatureTests(unittest.TestCase):
    def test_same_card_rephotographed_is_near_duplicate(self):
        a = analyze(jpeg(photo(8)), heatmap=False)['signature']['data']
        again = photo(8).resize((1000, 690)).resize((1100, 760))
        b = analyze(jpeg(again, 85), heatmap=False)['signature']['data']
        other = analyze(jpeg(photo(9, name='Different Person', address='12 Test Nagar Road')), heatmap=False)['signature']['data']
        self.assertTrue(near_duplicate(a, b)[0])
        self.assertFalse(near_duplicate(a, other)[0])

    def test_turned_card_still_matches(self):
        a = analyze(jpeg(photo(10)), heatmap=False)['signature']['data']
        b = analyze(jpeg(photo(10).rotate(180)), heatmap=False)['signature']['data']
        self.assertLess(signature_distance(decode_signature(a), decode_signature(b)), THRESHOLDS['near_duplicate_distance'])

    def test_bad_signature(self):
        with self.assertRaises(DocumentError):
            decode_signature('AAAA')


class EndpointTests(unittest.TestCase):
    def test_analyze_and_compare(self):
        with TestClient(app) as client:
            r = client.post('/v1/documents/analyze', content=jpeg(photo(11)), headers={'content-type': 'image/jpeg'})
            self.assertEqual(r.status_code, 200)
            body = r.json()
            self.assertTrue(body['advisory'])
            sig = body['signature']['data']
            c = client.post('/v1/documents/compare', json={'version': 'card-sig-1', 'data': sig, 'candidates': [{'id': 'a', 'data': sig}]})
            self.assertEqual(c.status_code, 200)
            self.assertEqual([m['id'] for m in c.json()['matches']], ['a'])
            self.assertEqual(client.post('/v1/documents/analyze', content=b'nope').status_code, 422)
            bad = client.post('/v1/documents/compare', json={'version': 'card-sig-1', 'data': 'AAAAAAAA', 'candidates': [{'id': 'a', 'data': sig}]})
            self.assertEqual(bad.status_code, 422)
            models = client.get('/v1/models').json()['modules']
            self.assertIn('AI-01', [m['id'] for m in models])


if __name__ == '__main__':
    unittest.main()
