/**
 * hero-blend.ts — cuánto pesa cada clip del héroe según lo que hace. Los clips
 * se animan en Character-Studio (scripts/hero_clips.py). Sin three.
 */

import type { HeroPhase } from "./flight";

export const CLIPS = ["idle", "walk", "run", "rise", "fall", "land", "hover", "fly", "turbo"] as const;
export type Clip = (typeof CLIPS)[number];
export type Weights = Record<Clip, number>;

export interface Motion {
  phase: HeroPhase;
  /** Avance 0..1 sobre el suelo. */
  move: number;
  turbo: boolean;
  /** Avanzando en el aire: tumbado. */
  soaring: boolean;
  /** Velocidad vertical del salto (m/s). */
  vy: number;
  /** Flexión al aterrizar, 1 → 0. */
  squash: number;
}

/** Zancadas (rad/s, π por pisada): andando, y corriendo con turbo. */
export const strideRate = (turbo: boolean): number => (turbo ? 20 : 13);

const clamp = (x: number) => Math.min(Math.max(x, 0), 1);

export function clipWeights({ phase, move, turbo, soaring, vy, squash }: Motion): Weights {
  const w = Object.fromEntries(CLIPS.map((c) => [c, 0])) as Weights;
  if (phase === "fly") {
    w[soaring ? (turbo ? "turbo" : "fly") : "hover"] = 1;
    return w;
  }
  if (phase === "jump") {
    w.rise = clamp(vy / 10 + 0.5);
    w.fall = 1 - w.rise;
  } else {
    const k = move > 0.05 ? clamp(move) : 0;
    w[turbo ? "run" : "walk"] = k;
    w.idle = 1 - k;
  }
  const land = clamp(squash);
  for (const c of CLIPS) w[c] *= 1 - land;
  w.land = land;
  return w;
}
