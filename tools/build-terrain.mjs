/**
 * build-terrain.mjs — genera `public/terrain/elevation.dat`, la elevación de la
 * Tierra que usan el mapa y Explorar.
 *
 *   node tools/build-terrain.mjs <carpeta> [ancho]
 *
 * La carpeta lleva las fuentes (ver public/terrain/README.md):
 *   etopo.dods     ETOPO 2022 de 60", una de cada cinco muestras (4320×2160)
 *   land.geojson   Natural Earth 50m, tierra
 *   lakes.geojson  Natural Earth 50m, lagos
 */

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const [folder, widthArg = "2160"] = process.argv.slice(2);
if (!folder) throw new Error("uso: node tools/build-terrain.mjs <carpeta> [ancho]");

const SOURCE_WIDTH = 4320;
const SOURCE_HEIGHT = 2160;
const MAX_M = 9000;
const TILE = 120; // celdas por lado de un mosaico de detalle: 10°

/** Rejilla de ETOPO: filas de sur a norte, longitudes de 0 a 360, float32 big-endian. */
function readElevation() {
  const file = readFileSync(join(folder, "etopo.dods"));
  const start = file.indexOf("Data:\n") + 6 + 8;
  if (file.readUInt32BE(start - 8) !== SOURCE_WIDTH * SOURCE_HEIGHT) throw new Error("etopo.dods no es de 4320×2160");
  return (column, rowFromSouth) => file.readFloatBE(start + (rowFromSouth * SOURCE_WIDTH + column) * 4);
}

/** Relleno par-impar de los polígonos en el centro de cada celda de salida. */
function rasterize(name, width) {
  const height = width / 2;
  const mask = new Uint8Array(width * height);
  const { features } = JSON.parse(readFileSync(join(folder, name), "utf8"));
  for (const { geometry } of features) {
    const polygons = geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates;
    for (const rings of polygons) {
      for (let y = 0; y < height; y += 1) {
        const lat = 90 - ((y + 0.5) * 180) / height;
        const cuts = [];
        for (const ring of rings) {
          for (let i = 1; i < ring.length; i += 1) {
            const [x1, y1] = ring[i - 1];
            const [x2, y2] = ring[i];
            if (y1 > lat !== y2 > lat) cuts.push(x1 + ((lat - y1) / (y2 - y1)) * (x2 - x1));
          }
        }
        cuts.sort((a, b) => a - b);
        for (let i = 0; i + 1 < cuts.length; i += 2) {
          const from = Math.ceil(((cuts[i] + 180) * width) / 360 - 0.5);
          const to = Math.floor(((cuts[i + 1] + 180) * width) / 360 - 0.5);
          for (let x = Math.max(from, 0); x <= Math.min(to, width - 1); x += 1) mask[y * width + x] = 1;
        }
      }
    }
  }
  return mask;
}

const elevation = readElevation();

/** Un byte por celda para una rejilla de ese ancho. */
function encodeGrid(width) {
  const height = width / 2;
  const factor = SOURCE_WIDTH / width;
  const land = rasterize("land.geojson", width);
  const lakes = rasterize("lakes.geojson", width);
  const codes = new Int8Array(width * height);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      let sum = 0;
      for (let j = 0; j < factor; j += 1) {
        const rowFromSouth = SOURCE_HEIGHT - 1 - (y * factor + j);
        for (let i = 0; i < factor; i += 1) {
          sum += elevation((x * factor + i + SOURCE_WIDTH / 2) % SOURCE_WIDTH, rowFromSouth);
        }
      }
      const metres = sum / (factor * factor);
      // Raíz con signo: un metro de precisión en la costa, unos cien en las cumbres.
      // El signo es la orilla, y la decide el mapa vectorial, no la elevación.
      const size = Math.max(1, Math.round(Math.sqrt(Math.min(Math.abs(metres), MAX_M) / MAX_M) * 127));
      const i = y * width + x;
      const isLand = land[i] === 1 && lakes[i] === 0;
      codes[i] = isLand ? (metres > 0 ? size : 1) : metres < 0 ? -size : -1;
    }
  }
  return codes;
}

/** Diferencias con el vecino del oeste: comprimen mucho mejor que los valores. */
function pack(codes, width, height) {
  const body = new Uint8Array(width * height);
  for (let i = 0; i < body.length; i += 1) body[i] = (codes[i] - (i % width === 0 ? 0 : codes[i - 1])) & 255;
  const header = Buffer.alloc(8);
  header.writeUInt16LE(width, 0);
  header.writeUInt16LE(height, 2);
  header.writeUInt16LE(MAX_M, 4);
  return gzipSync(Buffer.concat([header, body]), { level: 9 });
}

const output = join(ROOT, "public", "terrain");
mkdirSync(join(output, "detail"), { recursive: true });

const width = Number(widthArg);
const packed = pack(encodeGrid(width), width, width / 2);
writeFileSync(join(output, "elevation.dat"), packed);
console.log(`${width}×${width / 2}: ${(packed.length / 1024).toFixed(0)} KB`);

// Detalle: la fuente entera (9 km) troceada; los mosaicos sin tierra no se guardan.
const fine = encodeGrid(SOURCE_WIDTH);
const index = [];
let total = 0;
for (let ty = 0; ty < SOURCE_HEIGHT / TILE; ty += 1) {
  for (let tx = 0; tx < SOURCE_WIDTH / TILE; tx += 1) {
    const tile = new Int8Array(TILE * TILE);
    for (let y = 0; y < TILE; y += 1) {
      const from = (ty * TILE + y) * SOURCE_WIDTH + tx * TILE;
      tile.set(fine.subarray(from, from + TILE), y * TILE);
    }
    if (!tile.some((c) => c > 0)) continue;
    const bytes = pack(tile, TILE, TILE);
    writeFileSync(join(output, "detail", `${tx}_${ty}.dat`), bytes);
    index.push(`${tx}_${ty}`);
    total += bytes.length;
  }
}
writeFileSync(join(output, "detail", "index.json"), JSON.stringify(index));
console.log(`detalle: ${index.length} mosaicos, ${(total / 1024).toFixed(0)} KB`);
