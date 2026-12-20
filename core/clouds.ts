/**
 * clouds.ts — dónde hay nubes, por latitud y longitud. El mismo cálculo pinta el
 * mapa y el minimapa y coloca las nubes de Explorar. Es un dibujo inventado, no
 * el tiempo real.
 */

export const CLOUD_CELL_M = 3000;
const M_PER_DEGREE = 111_195;
const rad = Math.PI / 180;

const hash = (a: number, b: number, c: number) => {
  const v = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453;
  return v - Math.floor(v);
};

/** Ruido 3D suave: sobre la esfera no deja costura en el antimeridiano. */
function noise(x: number, y: number, z: number): number {
  const i = Math.floor(x);
  const j = Math.floor(y);
  const k = Math.floor(z);
  const ease = (t: number) => t * t * (3 - 2 * t);
  const u = ease(x - i);
  const v = ease(y - j);
  const w = ease(z - k);
  const mix = (a: number, b: number, t: number) => a + (b - a) * t;
  const face = (dz: number) =>
    mix(mix(hash(i, j, k + dz), hash(i + 1, j, k + dz), u), mix(hash(i, j + 1, k + dz), hash(i + 1, j + 1, k + dz), u), v);
  return mix(face(0), face(1), w);
}

/** Cuánto cubre el cielo, 0..1: borrascas y franjas ecuatorial y templadas. */
export function cloudCover(lat: number, lng: number): number {
  const c = Math.cos(lat * rad);
  const x = c * Math.cos(lng * rad);
  const y = c * Math.sin(lng * rad);
  const z = Math.sin(lat * rad);
  let sum = 0;
  let amplitude = 0.5;
  for (let octave = 0, f = 5; octave < 4; octave += 1, f *= 2.3) {
    // Estiradas de oeste a este, como los frentes.
    sum += noise(x * f, y * f, z * f * 1.8) * amplitude;
    amplitude *= 0.55;
  }
  // Más en el ecuador y hacia los 60°, menos en los subtrópicos.
  const band = 0.85 + 0.15 * Math.cos(6 * lat * rad);
  return Math.min(Math.max((sum * band - 0.4) / 0.3, 0), 1);
}

export interface Cloud {
  /** Metros al este y al sur del observador. */
  x: number;
  z: number;
  /** Ancho (m) y azar 0..1 para su altura. */
  wide: number;
  lift: number;
}

/** Las nubes sueltas de las celdas de alrededor; la misma celda, la misma nube. */
export function cloudsAround(lat: number, lng: number, radius: number): Cloud[] {
  const north = lat * M_PER_DEGREE;
  const row0 = Math.floor(north / CLOUD_CELL_M);
  const found: Cloud[] = [];
  for (let row = row0 - radius; row <= row0 + radius; row += 1) {
    const rowLat = ((row + 0.5) * CLOUD_CELL_M) / M_PER_DEGREE;
    const perDegree = M_PER_DEGREE * Math.max(Math.cos(rowLat * rad), 0.01);
    const east = lng * perDegree;
    const col0 = Math.floor(east / CLOUD_CELL_M);
    for (let col = col0 - radius; col <= col0 + radius; col += 1) {
      if (hash(col, row, 0) > 0.03 + 0.55 * cloudCover(rowLat, (col * CLOUD_CELL_M) / perDegree)) continue;
      found.push({
        x: (col + hash(col, row, 1)) * CLOUD_CELL_M - east,
        z: north - (row + hash(col, row, 2)) * CLOUD_CELL_M,
        wide: 700 + hash(col, row, 3) * 900,
        lift: hash(col, row, 4),
      });
    }
  }
  return found;
}
