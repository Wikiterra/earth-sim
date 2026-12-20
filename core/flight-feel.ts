/**
 * flight-feel.ts — cómo se nota el vuelo en la cámara: alabeo en los giros,
 * retraso al acelerar, campo de visión con la velocidad y sacudidas. Sin three.
 */

export interface Feel {
  /** Metros de más entre la cámara y el héroe. */
  surge: number;
  /** Alabeo en radianes; positivo hacia la derecha. */
  bank: number;
  /** Sacudida 0..1. */
  shake: number;
}

export interface FeelInput {
  /** Velocidad de vuelo (m/s); 0 en el suelo. */
  speed: number;
  /** m/s². */
  accel: number;
  /** Giro del rumbo en grados/s. */
  turnRate: number;
}

export const MAX_BANK = 0.5;
export const restFeel = (): Feel => ({ surge: 0, bank: 0, shake: 0 });

const clamp = (x: number, lo: number, hi: number) => Math.min(Math.max(x, lo), hi);

export function stepFeel(feel: Feel, { speed, accel, turnRate }: FeelInput, dt: number): Feel {
  const fast = Math.min(Math.abs(speed) / 60, 1);
  const bank = clamp(turnRate * 0.006, -MAX_BANK, MAX_BANK) * fast;
  const surge = clamp(accel * 0.03, -1, 2.2) + Math.min(Math.abs(speed) / 400, 1);
  return {
    surge: feel.surge + (surge - feel.surge) * Math.min(1, dt * 3),
    bank: feel.bank + (bank - feel.bank) * Math.min(1, dt * 4),
    shake: feel.shake * Math.exp(-3.5 * dt),
  };
}

/** Factor del campo de visión: se abre con la velocidad, hasta un 24 %. */
export const speedFov = (speed: number): number => 1 + 0.24 * (1 - Math.exp(-Math.abs(speed) / 220));

/** Sacudida de un aterrizaje a `impact` m/s: por debajo de 8 no se nota. */
export const impactShake = (impact: number): number => clamp((impact - 8) / 60, 0, 1);
