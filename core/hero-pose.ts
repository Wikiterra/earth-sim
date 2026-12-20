/**
 * hero-pose.ts — las posturas del héroe como ángulos de articulación, sin three.
 *
 * Ejes del cuerpo (mirando a −z): `pitch` positivo lleva el miembro que cuelga
 * hacia delante (o sube la mirada); `out` positivo lo separa del cuerpo. Los
 * valores `l`/`r` son izquierda y derecha; todo en radianes.
 */

export const JOINTS = [
  "spine", "neck", "head",
  "shoulderL", "shoulderR", "elbowL", "elbowR",
  "hipL", "hipR", "kneeL", "kneeR", "ankleL", "ankleR",
  "armOutL", "armOutR", "legOutL", "legOutR",
] as const;
export type Joint = (typeof JOINTS)[number];
export type Angles = Record<Joint, number>;

export interface Motion {
  phase: "walk" | "jump" | "fly";
  /** Avance 0..1. */
  move: number;
  turbo: boolean;
  /** Avanzando en el aire: tumbado. */
  soaring: boolean;
  /** Velocidad vertical del salto (m/s). */
  vy: number;
  /** Fase de la zancada (rad). */
  stride: number;
  /** Flexión al aterrizar, 1 → 0. */
  squash: number;
  time: number;
  /** Cabeceo de la vista (rad): la cabeza acompaña. */
  look: number;
}

export const restAngles = (): Angles => Object.fromEntries(JOINTS.map((j) => [j, 0])) as Angles;

/** Zancadas por segundo (rad/s): andando, y corriendo con turbo. */
export const strideRate = (turbo: boolean): number => (turbo ? 12 : 8);

export function heroPose(m: Motion): Angles {
  const a = restAngles();
  // Respira siempre; los brazos nunca pegados al cuerpo.
  a.spine = 0.018 * Math.sin(m.time * 1.7);
  a.armOutL = a.armOutR = 0.07 + 0.012 * Math.sin(m.time * 1.7);
  a.elbowL = a.elbowR = 0.18;
  a.head = m.look * 0.5;

  if (m.phase === "fly") {
    if (m.soaring) {
      // Un puño por delante; con turbo, los dos. La cabeza mira al frente.
      a.shoulderR = 3.05;
      a.elbowR = 0.05;
      a.shoulderL = m.turbo ? 3.05 : -0.12;
      a.elbowL = m.turbo ? 0.05 : 0.12;
      a.armOutL = a.armOutR = 0.05;
      a.neck = 0.45;
      a.head = 0.5;
      a.spine = -0.08;
      const kick = 0.05 * Math.sin(m.time * 6);
      a.hipL = kick;
      a.hipR = -kick;
      a.kneeL = -0.06;
      a.kneeR = m.turbo ? -0.06 : -0.22;
      a.ankleL = a.ankleR = -0.85;
    } else {
      // Flotando: una rodilla recogida, brazos abiertos, vaivén lento.
      const drift = Math.sin(m.time * 1.9);
      a.armOutL = a.armOutR = 0.38 + 0.05 * drift;
      a.elbowL = a.elbowR = 0.35;
      a.hipR = 0.35 + 0.04 * drift;
      a.kneeR = -0.75;
      a.hipL = -0.05;
      a.kneeL = -0.12;
      a.ankleL = a.ankleR = -0.55;
    }
    return a;
  }

  if (m.phase === "jump") {
    const rising = Math.min(Math.max(m.vy / 5, -1), 1) * 0.5 + 0.5;
    a.shoulderL = a.shoulderR = 0.25 + 1.5 * rising;
    a.armOutL = a.armOutR = 0.15 + 0.45 * (1 - rising);
    a.elbowL = a.elbowR = 0.5;
    a.hipL = 0.25 + 0.5 * rising;
    a.kneeL = -0.45 - 0.85 * rising;
    a.hipR = 0.15;
    a.kneeR = -0.35;
    a.ankleL = a.ankleR = -0.35;
    return a;
  }

  const run = m.turbo ? 1 : 0;
  const k = Math.min(Math.max(m.move, 0), 1);
  if (k > 0.02) {
    const swing = (0.52 + 0.35 * run) * k;
    const s = Math.sin(m.stride);
    const c = Math.cos(m.stride);
    a.hipL = swing * s;
    a.hipR = -swing * s;
    // La rodilla se dobla al recoger la pierna, no al apoyarla.
    a.kneeL = -(0.08 + Math.max(0, c) * (0.95 + 0.6 * run)) * k;
    a.kneeR = -(0.08 + Math.max(0, -c) * (0.95 + 0.6 * run)) * k;
    a.ankleL = 0.18 * c * k;
    a.ankleR = -0.18 * c * k;
    a.shoulderL = -swing * 0.85 * s;
    a.shoulderR = swing * 0.85 * s;
    a.elbowL = 0.18 + (0.35 + 0.9 * run) * k;
    a.elbowR = a.elbowL;
    a.spine += -(0.07 + 0.16 * run) * k;
    a.head += 0.1 * run * k;
  }
  if (m.squash > 0) {
    a.hipL += 0.75 * m.squash;
    a.hipR += 0.75 * m.squash;
    a.kneeL -= 1.35 * m.squash;
    a.kneeR -= 1.35 * m.squash;
    a.ankleL += 0.55 * m.squash;
    a.ankleR += 0.55 * m.squash;
    a.spine -= 0.35 * m.squash;
    a.armOutL += 0.4 * m.squash;
    a.armOutR += 0.4 * m.squash;
  }
  return a;
}
