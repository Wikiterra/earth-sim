"""Resize the CC0 Character-Studio appearance maps for the hero GLB.

  python tools/prep-hero-textures.py [--assets out/bake/assets] [--out DIR]

Needs Pillow (Character-Studio's venv has it). Writes skin.jpg (512), eye.jpg
(256), hair.png (512, darkened, alpha kept), brows.png and lashes.png (256).
Then run tools/build-hero.py with --tex DIR.
"""
import argparse
import pathlib
import tempfile
from PIL import Image, ImageEnhance

HERE = pathlib.Path(__file__).resolve()
WORKSPACE = HERE.parents[4]
parser = argparse.ArgumentParser()
parser.add_argument("--assets", default=str(WORKSPACE / "David7ce-user/AI-Creative/Character-Studio/out/bake/assets"))
parser.add_argument("--out", default=str(pathlib.Path(tempfile.gettempdir()) / "earth-sim-hero-tex"))
args = parser.parse_args()

SRC = pathlib.Path(args.assets)
OUT = pathlib.Path(args.out)
OUT.mkdir(parents=True, exist_ok=True)

# Skin: 512 JPEG (opaque; head/hands only in shot).
im = Image.open(SRC / "skins" / "young_lightskinned_male_diffuse_Bronze.png").convert("RGB")
im.resize((512, 512), Image.LANCZOS).save(OUT / "skin.jpg", quality=86, optimize=True)

# Hair: short01, darkened slightly towards dark brown, alpha kept as PNG.
im = Image.open(SRC / "hair" / "short01_diffuse.png").convert("RGBA")
r, g, b, a = im.split()
rgb = Image.merge("RGB", (r, g, b))
rgb = ImageEnhance.Brightness(rgb).enhance(0.5)
r2, g2, b2 = rgb.split()
im2 = Image.merge("RGBA", (r2, g2, b2, a)).resize((512, 512), Image.LANCZOS)
im2.save(OUT / "hair.png", optimize=True)

# Brows and lashes: 256 PNG with alpha.
for name, dst in (("eyebrows/eyebrow001.png", "brows.png"), ("eyelashes/eyelashes01.png", "lashes.png")):
    im = Image.open(SRC / name).convert("RGBA")
    im.resize((256, 256), Image.LANCZOS).save(OUT / dst, optimize=True)

# Eyes: 256 JPEG.
im = Image.open(SRC / "eyes" / "brown_eye.png").convert("RGB")
im.resize((256, 256), Image.LANCZOS).save(OUT / "eye.jpg", quality=88, optimize=True)

for p in sorted(OUT.iterdir()):
    print(p.name, p.stat().st_size, Image.open(p).size, Image.open(p).mode)
