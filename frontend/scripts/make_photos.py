"""Makes the two light sizes of every exercise photo.

The originals are 105 MB, from https://github.com/yuhonas/free-exercise-db (public domain).
The result is 33 MB: a photo in a list is about 4 KB instead of 60.

    pip install pillow
    python scripts/make_photos.py <free-exercise-db>/exercises public/assets/photos-1
"""

import sys
from concurrent.futures import ProcessPoolExecutor
from functools import partial
from pathlib import Path

from PIL import Image

# Width in pixels and WebP quality. About twice what the screens show, so it stays sharp on a phone
SIZES = {"small": (240, 55), "large": (600, 60)}


def make_sizes(source: Path, target: Path, photo: Path) -> None:
    image = Image.open(photo).convert("RGB")
    for name, (max_width, quality) in SIZES.items():
        width = min(max_width, image.width)
        height = round(image.height * width / image.width)
        path = (target / name / photo.relative_to(source)).with_suffix(".webp")
        path.parent.mkdir(parents=True, exist_ok=True)
        image.resize((width, height), Image.Resampling.LANCZOS).save(path, "WEBP", quality=quality, method=6)


if __name__ == "__main__":
    source, target = Path(sys.argv[1]), Path(sys.argv[2])
    photos = sorted(source.glob("*/*.jpg"))
    with ProcessPoolExecutor() as pool:
        list(pool.map(partial(make_sizes, source, target), photos, chunksize=20))
    print(f"{len(photos)} photos")
