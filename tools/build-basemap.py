"""Genera la imagen de la vista realista y las fronteras de la cartografía.

    python -I tools/build-basemap.py <carpeta>

La carpeta lleva natural-earth-2.png (NE2_50M_SR_W) y borders.geojson (ver
public/terrain/README.md). Necesita Pillow.
"""

import gzip
import json
import sys
from pathlib import Path

from PIL import Image

Image.MAX_IMAGE_PIXELS = None
source = Path(sys.argv[1])
output = Path(__file__).resolve().parents[1] / "public" / "terrain"

picture = Image.open(source / "natural-earth-2.png").convert("RGB")
picture.resize((2048, 1024), Image.LANCZOS).save(output / "realistic.jpg", quality=82, optimize=True, progressive=True)

# Líneas como [lng, lat, lng, lat, …] en vigésimos de grado, sin puntos repetidos.
lines = []
for feature in json.loads((source / "borders.geojson").read_text(encoding="utf-8"))["features"]:
    geometry = feature["geometry"]
    parts = [geometry["coordinates"]] if geometry["type"] == "LineString" else geometry["coordinates"]
    for part in parts:
        points = []
        for lng, lat in (p[:2] for p in part):
            point = (round(lng * 20), round(lat * 20))
            if not points or points[-1] != point:
                points.append(point)
        if len(points) > 1:
            lines.append([value for point in points for value in point])
(output / "borders.dat").write_bytes(gzip.compress(json.dumps(lines, separators=(",", ":")).encode(), 9, mtime=0))
for name in ("realistic.jpg", "borders.dat"):
    print(name, (output / name).stat().st_size // 1024, "KB")
