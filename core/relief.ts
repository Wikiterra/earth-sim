/**
 * relief.ts — relieve cercano de la primera persona, limitado por la óptica.
 *
 * La visual que roza el horizonte pasa, a una distancia `d`, a
 * `(d_h − d)² / 2R′` sobre la superficie. Un bulto más bajo que eso no puede
 * tapar el horizonte: por eso el relieve se queda a la mitad y se apaga solo
 * antes de llegar. El detalle fino desaparece además cuando ya no se resolvería.
 */

/** Altura máxima del relieve, en metros. */
export const MAX_AMPLITUDE_M = 3;
/** El relieve nunca llega más lejos que esto, aunque el horizonte esté lejos. */
export const MAX_REACH_M = 900;
/** Radio llano bajo los pies: la altura del ojo se sigue midiendo desde el suelo. */
export const FLAT_RADIUS_M = 12;

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(Math.max((x - a) / (b - a), 0), 1);
  return t * t * (3 - 2 * t);
};

/** Hasta dónde hay relieve, para un horizonte a `distance` metros. */
export function reliefReach(distance: number): number {
  return Math.min(0.6 * distance, MAX_REACH_M);
}

/** Cuánto puede subir o bajar el suelo a `d` metros del observador. */
export function reliefAmplitude(d: number, height: number, distance: number, radius: number): number {
  const reach = reliefReach(distance);
  if (d >= reach) return 0;
  const sightDrop = (distance - d) ** 2 / (2 * radius);
  const cap = Math.min(MAX_AMPLITUDE_M, 0.5 * height, 0.5 * sightDrop);
  return cap * smooth(0, FLAT_RADIUS_M, d) * (1 - smooth(0.35 * reach, reach, d));
}

/** Longitud de onda (m), peso y giro de cada escala del relieve. */
export const OCTAVES = [
  { wave: 140, weight: 0.55, twist: 0.4 },
  { wave: 41, weight: 0.3, twist: 1.9 },
  { wave: 13, weight: 0.15, twist: 3.1 },
] as const;

/**
 * Forma del suelo en un punto del mundo (x = este, z = sur) visto a `d` metros:
 * altura en [−1, 1] y su pendiente, para sombrear sin tres evaluaciones.
 */
export function reliefShape(x: number, z: number, d: number): { high: number; dx: number; dz: number } {
  let high = 0;
  let dx = 0;
  let dz = 0;
  for (const { wave, weight, twist } of OCTAVES) {
    const shown = 1 - smooth(12 * wave, 30 * wave, d);
    if (shown <= 0) continue;
    const c = Math.cos(twist);
    const s = Math.sin(twist);
    const k = (2 * Math.PI) / wave;
    const u = (x * c - z * s) * k;
    const v = (x * s + z * c) * k * 0.83;
    const p = weight * shown;
    high += p * Math.sin(u) * Math.cos(v);
    const du = p * Math.cos(u) * Math.cos(v) * k;
    const dv = -p * Math.sin(u) * Math.sin(v) * k * 0.83;
    dx += du * c + dv * s;
    dz += -du * s + dv * c;
  }
  return { high, dx, dz };
}
