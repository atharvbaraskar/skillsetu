"""Synthetic ID-like cards for evaluating AI-01 (document screening).

Every card is invented: made-up names and numbers, a drawn silhouette instead of a face, and
"SAMPLE · SYNTHETIC · NOT VALID" printed on it. No real identity document is used or imitated.

    python scripts/make_synthetic_ids.py --set tune    # seed 101, 80 base cards: tuning only
    python scripts/make_synthetic_ids.py --set blind   # seed 202, 130 base cards: frozen test set

Images go to services/ai/data/synthetic_ids/<set>/ (not committed; rebuild them with this
script). The manifest services/ai/data/synthetic_ids_<set>.jsonl is committed: one line per
image with its variant, expected outcome and SHA-256, so a rebuilt set can be checked.

Variants and expected outcomes
- clean          a photographed card saved by a phone camera          -> benign
- recompressed   the clean photo forwarded again at lower quality      -> benign
- blurred        out of focus                                          -> quality
- lowlight       taken in poor light                                   -> quality
- copy_move      a region of the photo copied to another place         -> tampered
- pasted_text    the name replaced by a digitally pasted patch         -> tampered
- duplicate      another worker re-photographs someone else's card     -> duplicate
"""

from __future__ import annotations

import argparse
import hashlib
import json
import random
from io import BytesIO
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageEnhance, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parent.parent / 'services' / 'ai' / 'data'
SETS = {'tune': (101, 80, 20), 'blind': (202, 130, 30)}  # seed, base cards, images per tampering variant
SYLLABLES = ['ra', 'vi', 'sha', 'ni', 'ka', 'ma', 'to', 'pa', 'su', 'de', 'la', 'go', 'ya', 'na', 'ri', 'mo', 'ji', 'be']
PALETTES = [((32, 92, 112), (226, 238, 236)), ((120, 52, 40), (243, 232, 222)), ((40, 70, 130), (228, 234, 244)), ((70, 100, 50), (234, 240, 226))]


def font(size: int) -> ImageFont.ImageFont:
    return ImageFont.load_default(size=size)


def fake_name(rng: random.Random) -> str:
    word = lambda: ''.join(rng.choice(SYLLABLES) for _ in range(rng.randint(2, 3))).capitalize()  # noqa: E731
    return f'{word()} {word()}'


def card(rng: random.Random) -> tuple[Image.Image, dict]:
    """Flat, digitally drawn card (1012x638, ID-1 proportions)."""
    band, paper = rng.choice(PALETTES)
    img = Image.new('RGB', (1012, 638), paper)
    d = ImageDraw.Draw(img)
    d.rectangle((0, 0, 1012, 96), fill=band)
    d.text((32, 22), 'SAMPLE IDENTITY CARD', fill=(255, 255, 255), font=font(34))
    d.text((32, 62), 'SYNTHETIC · NOT VALID · FOR TESTING ONLY', fill=(230, 230, 230), font=font(18))
    # Silhouette, not a face.
    d.rectangle((40, 130, 270, 420), fill=(205, 212, 214), outline=band, width=3)
    d.ellipse((105, 165, 205, 275), fill=(150, 160, 165))
    d.pieslice((70, 275, 240, 470), 180, 360, fill=(150, 160, 165))
    name = fake_name(rng)
    number = f'SMP-{rng.randint(1000, 9999)}-{rng.randint(1000, 9999)}'
    fields = [('Name', name), ('Date of birth', f'{rng.randint(1, 28):02d}/{rng.randint(1, 12):02d}/{rng.randint(1960, 2004)}'),
              ('Card number', number), ('Address', f'{rng.randint(1, 99)} Sample Lane, Test Nagar')]
    y = 140
    for label, value in fields:
        d.text((310, y), label, fill=(90, 90, 90), font=font(20))
        d.text((310, y + 26), value, fill=(20, 20, 20), font=font(32))
        y += 82
    sx = 320
    for _ in range(6):  # signature squiggle
        nx = sx + rng.randint(20, 45)
        d.line((sx, 540 + rng.randint(-12, 12), nx, 540 + rng.randint(-12, 12)), fill=(30, 30, 90), width=3)
        sx = nx
    wm = Image.new('L', (1012, 638), 0)
    ImageDraw.Draw(wm).text((360, 420), 'SAMPLE', fill=60, font=font(120))
    wm = wm.rotate(18, center=(506, 319))
    img = Image.composite(Image.new('RGB', img.size, (255, 255, 255)), img, wm)
    return img, {'name_box': (310, 166, 760, 206), 'name': name, 'number': number}


def photograph(flat: Image.Image, rng: random.Random) -> Image.Image:
    """Place the card on a table, tilt it slightly, add light falloff, sensor noise and lens softness."""
    table = (rng.randint(60, 110), rng.randint(50, 90), rng.randint(40, 70))
    canvas = Image.new('RGB', (1200, 820), table)
    tilted = flat.rotate(rng.uniform(-3, 3), expand=True, resample=Image.BICUBIC, fillcolor=table)
    canvas.paste(tilted, ((1200 - tilted.width) // 2 + rng.randint(-20, 20), (820 - tilted.height) // 2 + rng.randint(-15, 15)))
    arr = np.asarray(canvas, dtype=np.float32)
    yy, xx = np.mgrid[0:820, 0:1200]
    cx, cy = rng.uniform(400, 800), rng.uniform(250, 550)
    falloff = 1.0 - 0.18 * (((xx - cx) / 1200) ** 2 + ((yy - cy) / 820) ** 2) * 4
    arr = arr * falloff[..., None] * rng.uniform(0.9, 1.0)
    arr += np.random.default_rng(rng.randint(0, 2**31)).normal(0, rng.uniform(3.0, 5.0), arr.shape)
    img = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8))
    return img.filter(ImageFilter.GaussianBlur(rng.uniform(0.4, 0.7)))


def jpeg(img: Image.Image, quality: int) -> bytes:
    buf = BytesIO()
    img.save(buf, 'JPEG', quality=quality)
    return buf.getvalue()


def copy_move(photo: Image.Image, rng: random.Random) -> Image.Image:
    out = photo.copy()
    w, h = rng.randint(110, 180), rng.randint(50, 80)
    sx, sy = rng.randint(380, 760), rng.randint(280, 520)
    region = out.crop((sx, sy, sx + w, sy + h))
    dx, dy = rng.choice([-1, 1]) * rng.randint(120, 260), rng.choice([-1, 1]) * rng.randint(70, 160)
    out.paste(region, (max(20, min(1180 - w, sx + dx)), max(20, min(800 - h, sy + dy))))
    return out


def pasted_text(photo: Image.Image, meta: dict, rng: random.Random, offset: tuple[int, int]) -> Image.Image:
    """Cover the name with a clean, noise-free patch that was saved at another quality."""
    x0, y0, x1, y1 = meta['name_box']
    ox, oy = offset
    box = (x0 + ox, y0 + oy, x1 + ox, y1 + oy)
    region = photo.crop(box)
    bg = tuple(int(v) for v in np.median(np.asarray(region).reshape(-1, 3), axis=0))
    patch = Image.new('RGB', region.size, bg)
    ImageDraw.Draw(patch).text((2, 0), fake_name(rng), fill=(20, 20, 20), font=font(32))
    patch = Image.open(BytesIO(jpeg(patch, rng.randint(35, 60)))).convert('RGB')
    out = photo.copy()
    out.paste(patch, box[:2])
    return out


def build(name: str) -> None:
    seed, bases, per_variant = SETS[name]
    rng = random.Random(seed)  # noqa: S311 (seeded test data, not security)
    folder = ROOT / 'synthetic_ids' / name
    folder.mkdir(parents=True, exist_ok=True)
    rows: list[dict] = []

    def save(file: str, data: bytes, variant: str, expected: str, base: int, **extra: object) -> None:
        (folder / file).write_bytes(data)
        rows.append({'file': file, 'variant': variant, 'expected': expected, 'base': base, 'sha256': hashlib.sha256(data).hexdigest(), 'synthetic': True, **extra})

    flats, photos = [], []
    for i in range(bases):
        flat, meta = card(rng)
        photo = photograph(flat, rng)
        flats.append((flat, meta))
        photos.append(photo)
        save(f'{i:03d}_clean.jpg', jpeg(photo, rng.randint(85, 95)), 'clean', 'benign', i)
    picks = lambda: rng.sample(range(bases), per_variant)  # noqa: E731
    for i in picks():
        again = Image.open(BytesIO((folder / f'{i:03d}_clean.jpg').read_bytes()))
        save(f'{i:03d}_recompressed.jpg', jpeg(again, rng.randint(60, 78)), 'recompressed', 'benign', i)
    for i in picks():
        save(f'{i:03d}_blurred.jpg', jpeg(photos[i].filter(ImageFilter.GaussianBlur(rng.uniform(3.5, 6))), rng.randint(85, 95)), 'blurred', 'quality', i)
    for i in picks():
        save(f'{i:03d}_lowlight.jpg', jpeg(ImageEnhance.Brightness(photos[i]).enhance(rng.uniform(0.2, 0.32)), rng.randint(85, 95)), 'lowlight', 'quality', i)
    for i in picks():
        save(f'{i:03d}_copymove.jpg', jpeg(copy_move(photos[i], rng), rng.randint(85, 95)), 'copy_move', 'tampered', i)
    for i in picks():
        # Re-draw on the flat card so the name box position is known, then photograph it with the patch.
        flat, meta = flats[i]
        photo = photograph(flat, random.Random(rng.randint(0, 2**31)))  # noqa: S311 (seeded test data, not security)
        offset = ((1200 - 1012) // 2, (820 - 638) // 2)
        save(f'{i:03d}_pasted.jpg', jpeg(pasted_text(photo, meta, rng, offset), rng.randint(85, 95)), 'pasted_text', 'tampered', i)
    for i in picks():
        flat, _ = flats[i]
        scale = rng.uniform(0.85, 0.95)
        again = photograph(flat.resize((int(1012 * scale), int(638 * scale))), rng)
        save(f'{i:03d}_duplicate.jpg', jpeg(again, rng.randint(80, 92)), 'duplicate', 'duplicate', i, duplicate_of=f'{i:03d}_clean.jpg')

    manifest = ROOT / f'synthetic_ids_{name}.jsonl'
    manifest.write_text(''.join(json.dumps(r, sort_keys=True) + '\n' for r in rows), encoding='utf-8')
    print(f'{name}: {len(rows)} images from {bases} synthetic base cards -> {folder} and {manifest.name}')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument('--set', choices=sorted(SETS), required=True)
    build(parser.parse_args().set)
