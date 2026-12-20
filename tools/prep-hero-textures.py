"""Resize the CC0 Character-Studio appearance maps for the hero GLB.

  python tools/prep-hero-textures.py [--assets out/bake/assets] [--out DIR]

Needs Pillow (Character-Studio's venv has it). Writes skin.jpg (512), eye.jpg
(256), hair.png (512, darkened, alpha kept), brows.png and lashes.png (256).
Then run tools/build-hero.py with --tex DIR.
"""
import argparse
import math
import pathlib
import tempfile
from PIL import Image, ImageEnhance

try:
    import numpy as np
except ImportError:  # Pillow basta para todo menos el mapa normal de tejido
    np = None

HERE = pathlib.Path(__file__).resolve()
WORKSPACE = HERE.parents[4]
parser = argparse.ArgumentParser()
parser.add_argument("--assets", default=str(WORKSPACE / "David7ce-user/AI-Creative/Character-Studio/out/bake/assets"))
parser.add_argument("--out", default=str(pathlib.Path(tempfile.gettempdir()) / "earth-sim-hero-tex"))
args = parser.parse_args()

SRC = pathlib.Path(args.assets)
OUT = pathlib.Path(args.out)
OUT.mkdir(parents=True, exist_ok=True)

# Skin: 1024 JPEG (cabeza y cuello, lo más cerca que se ve el rostro).
im = Image.open(SRC / "skins" / "young_lightskinned_male_diffuse_Bronze.png").convert("RGB")
im.resize((1024, 1024), Image.LANCZOS).save(OUT / "skin.jpg", quality=84, optimize=True)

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

# Tejido del traje: mapa normal tileable 256×256 con trama de punto (dos hilos cruzados).
# Da micro-relieve al traje sin subir polígonos; se aplica a hero-suit y hero-blue.
if np is not None:
    size = 256
    y, x = np.mgrid[0:size, 0:size] / size
    threads = 24
    # Relieve: cordones horizontales y verticales alternando arriba/abajo.
    height = (
        0.55 * np.sin(2 * math.pi * threads * x) * np.sin(2 * math.pi * threads * y)
        + 0.3 * np.cos(2 * math.pi * threads * 2 * x)
        + 0.3 * np.cos(2 * math.pi * threads * 2 * y)
        + 0.08 * np.sin(2 * math.pi * 7 * x + 1.3) * np.sin(2 * math.pi * 7 * y + 0.4)
    )
    dx = (np.roll(height, -1, axis=1) - np.roll(height, 1, axis=1)) * 0.5
    dy = (np.roll(height, -1, axis=0) - np.roll(height, 1, axis=0)) * 0.5
    strength = 3.2
    nx, ny, nz = -dx * strength, dy * strength, np.ones_like(height)
    length = np.sqrt(nx * nx + ny * ny + nz * nz)
    rgb = np.stack([(nx / length) * 0.5 + 0.5, (ny / length) * 0.5 + 0.5, (nz / length) * 0.5 + 0.5], axis=-1)
    Image.fromarray(np.clip(rgb * 255.0, 0, 255).astype("uint8"), "RGB").save(OUT / "fabric-normal.png", optimize=True)
else:
    print("numpy no disponible: sin fabric-normal.png")

for p in sorted(OUT.iterdir()):
    print(p.name, p.stat().st_size, Image.open(p).size, Image.open(p).mode)
