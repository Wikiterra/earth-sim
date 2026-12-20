/**
 * aim.ts — apuntado láser en 3D: corte del rayo de la vista con el suelo curvo
 * (o plano) y con los objetivos. Matemática pura en metros y coordenadas de la
 * escena a pie (x este, y arriba, z sur), sin three, para poder probarla.
 */

export type AimKind = "ground" | "target" | "sky";

export interface AimInfo {
  kind: AimKind;
  /** Número del objetivo alcanzado (0 o 1), si lo es. */
  target: number | null;
  /** Distancia sobre el terreno desde el observador al punto de impacto (m). */
  distance: number;
  /** Altura del punto de impacto sobre el suelo que tiene debajo (m); 0 en el suelo. */
  height: number;
}

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

/** Caída de la superficie curva a `horizontal` m del observador, con radio R. */
export function groundDrop(horizontal: number, radius: number): number {
  const d = Math.min(Math.abs(horizontal), radius);
  const inside = Math.sqrt(Math.max(radius * radius - d * d, 0));
  const sum = radius + inside;
  // R − sqrt(R² − d²) escrito como d²/(R + sqrt(R² − d²)): sin cancelación.
  return sum > 0 ? (d * d) / sum : d;
}

/** Altura del suelo (m) respecto al pie del observador en (x, z) m. */
export function groundHeight(x: number, z: number, radius: number): number {
  return -groundDrop(Math.hypot(x, z), radius);
}

export function pointAt(origin: Vec3, dir: Vec3, t: number): Vec3 {
  return { x: origin.x + dir.x * t, y: origin.y + dir.y * t, z: origin.z + dir.z * t };
}

/** Altura del rayo menos altura del suelo en `t`: negativo es bajo tierra. */
function clearance(origin: Vec3, dir: Vec3, radius: number, t: number): number {
  const x = origin.x + dir.x * t;
  const z = origin.z + dir.z * t;
  return origin.y + dir.y * t - groundHeight(x, z, radius);
}

/**
 * Primer corte del rayo con el suelo, desde `minDistance` hasta `maxDistance`.
 * Marcha con paso creciente y bisección al cambiar de signo. Hacia arriba
 * (`dir.y >= 0`) el suelo se aleja y no hay corte.
 */
export function intersectGround(
  origin: Vec3,
  dir: Vec3,
  radius: number,
  maxDistance: number,
  minDistance = 0.05,
): { distance: number; point: Vec3 } | null {
  if (dir.y >= 0) return null;
  let t = Math.min(minDistance, maxDistance);
  if (clearance(origin, dir, radius, t) <= 0) return { distance: t, point: pointAt(origin, dir, t) };
  let step = Math.max(0.05, t * 0.5);
  for (let i = 0; i < 260 && t < maxDistance; i += 1) {
    const next = Math.min(t + step, maxDistance);
    if (clearance(origin, dir, radius, next) <= 0) {
      let lo = t;
      let hi = next;
      for (let k = 0; k < 40; k += 1) {
        const mid = (lo + hi) / 2;
        if (clearance(origin, dir, radius, mid) > 0) lo = mid;
        else hi = mid;
      }
      const hit = (lo + hi) / 2;
      return { distance: hit, point: pointAt(origin, dir, hit) };
    }
    t = next;
    step = Math.min(step * 1.09, Math.max(1, t * 0.06));
  }
  return null;
}

/** Decide qué alcanza el rayo: el objetivo más cercano o el suelo; si nada, el cielo. */
export function pickAim(
  ground: { distance: number } | null,
  target: { distance: number; index: number } | null,
  skyDistance: number,
): AimInfo {
  if (target && (!ground || target.distance <= ground.distance)) {
    return { kind: "target", target: target.index, distance: target.distance, height: 0 };
  }
  if (ground) return { kind: "ground", target: null, distance: ground.distance, height: 0 };
  return { kind: "sky", target: null, distance: skyDistance, height: 0 };
}
