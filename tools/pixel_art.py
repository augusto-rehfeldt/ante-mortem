"""Turns the painted artwork in assets/art into the game's low-resolution pixel sprites in assets/px (no image quota spent).

python -B tools/pixel_art.py [key ...]   # all images unless keys are named
"""
import sys
from pathlib import Path

from PIL import Image, ImageEnhance

ROOT = Path(__file__).resolve().parent.parent
SRC, OUT = ROOT / 'assets' / 'art', ROOT / 'assets' / 'px'


def plan(key):
    """(width, height, colours) of the sprite for an art key."""
    if key.startswith('bg_'):
        return 320, 180, 40
    if key.startswith('g_'):
        return 32, 32, 12
    if key.startswith('court_'):
        return 40, 40, 10
    return 80, 80, 16


def make(path):
    width, height, colours = plan(path.stem)
    image = Image.open(path).convert('RGB')
    ratio = width / height
    if image.width / image.height > ratio:  # crop to the sprite's shape around the centre, as the page's cover fit did
        cut = int(image.height * ratio)
        left = (image.width - cut) // 2
        image = image.crop((left, 0, left + cut, image.height))
    else:
        cut = int(image.width / ratio)
        top = (image.height - cut) // 2
        image = image.crop((0, top, image.width, top + cut))
    image = ImageEnhance.Color(image).enhance(1.25)
    image = ImageEnhance.Contrast(image).enhance(1.12)
    small = image.resize((width, height), Image.Resampling.BOX)
    small = ImageEnhance.Sharpness(small).enhance(1.6)
    small = small.quantize(colors=colours, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)
    small.save(OUT / (path.stem + '.png'), optimize=True)


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    wanted = set(sys.argv[1:])
    done = 0
    for path in sorted(SRC.glob('*.webp')):
        if not wanted or path.stem in wanted:
            make(path)
            done += 1
    print(done, 'sprites in', OUT)


if __name__ == '__main__':
    main()
