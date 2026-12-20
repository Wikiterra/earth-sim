/**
 * hero-turn.ts — hacia dónde mira el cuerpo. La cámara gira libre alrededor del
 * héroe; él solo se vuelve cuando avanza o dispara. Grados; 0 = norte.
 */

import type { HeroPhase } from "./flight";

export interface TurnInput {
  /** Orientación actual del cuerpo. */
  yaw: number;
  /** Rumbo de la cámara. */
  heading: number;
  phase: HeroPhase;
  forward: number;
  strafe: number;
  laser: boolean;
}

export interface Turn {
  yaw: number;
  /** Grados por segundo de este paso: en el aire da el alabeo. */
  rate: number;
}

/** A pie se revuelve rápido; en el aire vira con más arco. */
const GROUND_DPS = 720;
const AIR_DPS = 240;
const MOVING = 0.06;

const wrap = (value: number) => ((((value + 180) % 360) + 360) % 360) - 180;

function goal({ yaw, heading, phase, forward, strafe, laser }: TurnInput): number {
  if (laser) return heading;
  const offset = (Math.atan2(strafe, forward) * 180) / Math.PI;
  if (phase !== "fly") return Math.hypot(forward, strafe) > MOVING ? heading + offset : yaw;
  if (forward > MOVING) return heading + offset;
  // Frenando o de lado en el aire sigue mirando al frente, como un vehículo.
  return Math.hypot(forward, strafe) > MOVING ? heading : yaw;
}

export function turnHero(input: TurnInput, dt: number): Turn {
  if (dt <= 0) return { yaw: input.yaw, rate: 0 };
  const flying = input.phase === "fly";
  const max = (flying ? AIR_DPS : GROUND_DPS) * dt;
  const delta = wrap(goal(input) - input.yaw);
  const eased = delta * Math.min(1, dt * (flying ? 5 : 12));
  const turned = Math.min(Math.max(eased, -max), max);
  return { yaw: (((input.yaw + turned) % 360) + 360) % 360, rate: turned / dt };
}
