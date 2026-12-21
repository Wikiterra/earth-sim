/**
 * Transición entre geometrías: la misma rejilla lat/lng pasa de la posición de
 * una forma a la de otra. Es matemática pura (arrays de posiciones), sin three.
 */

/** Duración por defecto de la transición, en milisegundos. */
export const MORPH_MS = 1200;

/** Suavizado de entrada y salida: 0 → 0, 1 → 1, pendiente nula en los extremos. */
export function easeInOut(t: number): number {
  const x = Math.min(1, Math.max(0, t));
  return x * x * (3 - 2 * x);
}

/**
 * Mezcla dos listas de posiciones (x, y, z por vértice) y escribe en `out`.
 * Con `t` = 0 deja exactamente `from`; con `t` = 1, exactamente `to`.
 */
export function blendPositions(from: ArrayLike<number>, to: ArrayLike<number>, t: number, out: Float32Array): void {
  if (from.length !== to.length || out.length !== from.length) {
    throw new Error("Las dos formas deben tener la misma rejilla");
  }
  const k = Math.min(1, Math.max(0, t));
  if (k === 0) {
    for (let i = 0; i < out.length; i += 1) out[i] = from[i]!;
    return;
  }
  if (k === 1) {
    for (let i = 0; i < out.length; i += 1) out[i] = to[i]!;
    return;
  }
  for (let i = 0; i < out.length; i += 1) {
    const a = from[i]!;
    out[i] = a + (to[i]! - a) * k;
  }
}
