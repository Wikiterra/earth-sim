/**
 * relieve.ts — relieve cercano de la primera persona, limitado por la óptica.
 *
 * La visual que roza el horizonte pasa, a una distancia `d`, a
 * `(d_h − d)² / 2R′` sobre la superficie. Un bulto más bajo que eso no puede
 * tapar el horizonte: por eso el relieve se queda a la mitad y se apaga solo
 * antes de llegar. El detalle fino desaparece además cuando ya no se resolvería.
 */

/** Altura máxima del relieve, en metros. */
export const AMPLITUD_MAX_M = 3;
/** El relieve nunca llega más lejos que esto, aunque el horizonte esté lejos. */
export const ALCANCE_MAX_M = 900;
/** Radio llano bajo los pies: la altura del ojo se sigue midiendo desde el suelo. */
export const LLANO_M = 12;

const suave = (a: number, b: number, x: number) => {
  const t = Math.min(Math.max((x - a) / (b - a), 0), 1);
  return t * t * (3 - 2 * t);
};

/** Hasta dónde hay relieve, para un horizonte a `distancia` metros. */
export function alcanceRelieve(distancia: number): number {
  return Math.min(0.6 * distancia, ALCANCE_MAX_M);
}

/** Cuánto puede subir o bajar el suelo a `d` metros del observador. */
export function amplitudRelieve(d: number, altura: number, distancia: number, radio: number): number {
  const alcance = alcanceRelieve(distancia);
  if (d >= alcance) return 0;
  const visual = (distancia - d) ** 2 / (2 * radio);
  const tope = Math.min(AMPLITUD_MAX_M, 0.5 * altura, 0.5 * visual);
  return tope * suave(0, LLANO_M, d) * (1 - suave(0.35 * alcance, alcance, d));
}

/** Longitud de onda (m), peso y giro de cada escala del relieve. */
export const ESCALAS = [
  { onda: 140, peso: 0.55, giro: 0.4 },
  { onda: 41, peso: 0.3, giro: 1.9 },
  { onda: 13, peso: 0.15, giro: 3.1 },
] as const;

/**
 * Forma del suelo en un punto del mundo (x = este, z = sur) visto a `d` metros:
 * altura en [−1, 1] y su pendiente, para sombrear sin tres evaluaciones.
 */
export function formaRelieve(x: number, z: number, d: number): { alto: number; dx: number; dz: number } {
  let alto = 0;
  let dx = 0;
  let dz = 0;
  for (const { onda, peso, giro } of ESCALAS) {
    const visible = 1 - suave(12 * onda, 30 * onda, d);
    if (visible <= 0) continue;
    const c = Math.cos(giro);
    const s = Math.sin(giro);
    const k = (2 * Math.PI) / onda;
    const u = (x * c - z * s) * k;
    const v = (x * s + z * c) * k * 0.83;
    const p = peso * visible;
    alto += p * Math.sin(u) * Math.cos(v);
    const du = p * Math.cos(u) * Math.cos(v) * k;
    const dv = -p * Math.sin(u) * Math.sin(v) * k * 0.83;
    dx += du * c + dv * s;
    dz += -du * s + dv * c;
  }
  return { alto, dx, dz };
}
