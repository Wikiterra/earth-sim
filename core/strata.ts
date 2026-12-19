/**
 * strata.ts — el corte del terreno de los mundos planos: 3.500 km en capas.
 *
 * Profundidades y densidades del modelo PREM (Dziewonski y Anderson, 1981). El
 * color sale de la densidad: claro arriba y, al hacerse más denso, más oscuro y
 * rojizo. Las cavidades son ilustrativas.
 */

export const THICKNESS_KM = 3500;

const DEPTH_POWER = 0.4;

export interface Layer {
  key: string;
  /** Fondo de la capa, km. */
  bottom: number;
  /** Densidad arriba y abajo de la capa, g/cm³. */
  density: readonly [number, number];
}

export const LAYERS_PREM: readonly Layer[] = [
  { key: "sediments", bottom: 3, density: [2.0, 2.3] },
  { key: "upper_crust", bottom: 15, density: [2.6, 2.7] },
  { key: "lower_crust", bottom: 35, density: [2.85, 3.0] },
  { key: "lithosphere", bottom: 100, density: [3.37, 3.38] },
  { key: "asthenosphere", bottom: 220, density: [3.3, 3.36] },
  { key: "upper_mantle", bottom: 410, density: [3.44, 3.54] },
  { key: "transition", bottom: 660, density: [3.72, 3.99] },
  { key: "lower_mantle", bottom: 2891, density: [4.38, 5.57] },
  { key: "outer_core", bottom: THICKNESS_KM, density: [9.9, 10.5] },
];

export function layerAt(depthKm: number): Layer {
  return LAYERS_PREM.find((l) => depthKm <= l.bottom) ?? LAYERS_PREM[LAYERS_PREM.length - 1]!;
}

export function densityAt(depthKm: number): number {
  const layer = layerAt(depthKm);
  const top = LAYERS_PREM[LAYERS_PREM.indexOf(layer) - 1]?.bottom ?? 0;
  const f = Math.min(Math.max((depthKm - top) / (layer.bottom - top), 0), 1);
  return layer.density[0] + (layer.density[1] - layer.density[0]) * f;
}

type Rgb = readonly [number, number, number];
const STOPS: ReadonlyArray<readonly [number, Rgb]> = [
  [2.0, [214, 188, 138]],
  [2.65, [166, 132, 100]],
  [2.95, [105, 92, 88]],
  [3.3, [128, 74, 58]],
  [3.4, [112, 50, 44]],
  [3.55, [150, 46, 36]],
  [3.99, [224, 92, 34]],
  [4.4, [240, 122, 36]],
  [5.57, [255, 182, 64]],
  [9.9, [255, 224, 140]],
  [10.5, [255, 244, 204]],
];

export function densityColor(density: number): Rgb {
  const i = Math.max(1, STOPS.findIndex(([d]) => d >= density));
  const [d0, a] = STOPS[i - 1]!;
  const [d1, b] = STOPS[i] ?? STOPS[STOPS.length - 1]!;
  const f = Math.min(Math.max((density - d0) / (d1 - d0 || 1), 0), 1);
  return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
}

/**
 * Altura dibujada (0 arriba, 1 abajo) de una profundidad. No es lineal: así la
 * corteza, un 1 % del grosor, se lleva un 16 % y se ven sus capas.
 */
export function drawnFraction(depthKm: number): number {
  return Math.min(Math.max(depthKm / THICKNESS_KM, 0), 1) ** DEPTH_POWER;
}

/** Azar repetible (mulberry32): el corte es siempre el mismo. */
function random(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* Cavidades: cuántas, entre qué alturas dibujadas, tamaño en píxeles y color. */
const CAVITIES = [
  { count: 70, from: 0.02, to: 0.13, rx: [3, 16], ry: [1, 4], color: [22, 16, 12] }, // cuevas
  { count: 26, from: 0.08, to: 0.2, rx: [20, 70], ry: [1, 3], color: [52, 128, 190] }, // acuíferos
  { count: 9, from: 0.2, to: 0.44, rx: [14, 46], ry: [6, 14], color: [255, 140, 40] }, // cámaras de magma
  { count: 12, from: 0.5, to: 0.66, rx: [30, 110], ry: [2, 6], color: [236, 112, 44] }, // bolsas de fusión
] as const;

/** Píxeles RGBA del corte, con la fila 0 en la superficie. Se repite sin costura a lo ancho. */
export function paintStrata(width: number, height: number): Uint8Array {
  const data = new Uint8Array(width * height * 4);
  const rand = random(500);
  const tau = (2 * Math.PI) / width;
  const put = (x: number, y: number, c: Rgb, shade: number) => {
    const i = (y * width + x) * 4;
    data[i] = Math.min(255, c[0] * shade);
    data[i + 1] = Math.min(255, c[1] * shade);
    data[i + 2] = Math.min(255, c[2] * shade);
    data[i + 3] = 255;
  };

  for (let x = 0; x < width; x += 1) {
    // Los límites ondulan: senos de periodo entero para que el borde case.
    const wave = 0.012 * Math.sin(3 * tau * x) + 0.006 * Math.sin(11 * tau * x + 1.7) + 0.003 * Math.sin(37 * tau * x);
    for (let y = 0; y < height; y += 1) {
      const f = y / (height - 1);
      const bent = Math.min(Math.max(f + wave * Math.min(f * 8, 1), 0), 1);
      const depth = bent ** (1 / DEPTH_POWER) * THICKNESS_KM;
      const layer = layerAt(depth);
      const below = drawnFraction(layer.bottom) - bent;
      const seam = layer.bottom < THICKNESS_KM && below < 1.5 / height ? 0.62 : 1;
      put(x, y, densityColor(densityAt(depth)), seam * (0.92 + 0.16 * rand()));
    }
  }

  for (const kind of CAVITIES) {
    for (let n = 0; n < kind.count; n += 1) {
      const cx = rand() * width;
      const cy = (kind.from + rand() * (kind.to - kind.from)) * height;
      const rx = kind.rx[0] + rand() * (kind.rx[1] - kind.rx[0]);
      const ry = kind.ry[0] + rand() * (kind.ry[1] - kind.ry[0]);
      for (let dy = -Math.ceil(ry); dy <= ry; dy += 1) {
        const y = Math.round(cy) + dy;
        if (y < 0 || y >= height) continue;
        for (let dx = -Math.ceil(rx); dx <= rx; dx += 1) {
          const r = (dx / rx) ** 2 + (dy / ry) ** 2;
          if (r > 1) continue;
          put((Math.round(cx) + dx + width) % width, y, kind.color, r > 0.6 ? 0.7 : 1);
        }
      }
    }
  }
  return data;
}
