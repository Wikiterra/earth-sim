import { describe, expect, it } from "vitest";
import { turnHero, type TurnInput } from "../core/hero-turn";

const idle: TurnInput = { yaw: 0, heading: 90, phase: "walk", forward: 0, strafe: 0, laser: false };
const run = (input: TurnInput, seconds = 3) => {
  let yaw = input.yaw;
  for (let i = 0; i < seconds * 60; i += 1) yaw = turnHero({ ...input, yaw }, 1 / 60).yaw;
  return yaw;
};

describe("giro del héroe", () => {
  it("parado no gira aunque gire la cámara, ni a pie ni flotando", () => {
    expect(run(idle)).toBe(0);
    expect(run({ ...idle, phase: "fly" })).toBe(0);
  });

  it("al andar se vuelve hacia donde avanza respecto a la cámara", () => {
    expect(run({ ...idle, forward: 1 })).toBeCloseTo(90, 1);
    expect(run({ ...idle, forward: -1 })).toBeCloseTo(270, 1);
    expect(run({ ...idle, strafe: 1 })).toBeCloseTo(180, 1);
  });

  it("volando frena mirando al frente y vira más despacio que a pie", () => {
    expect(run({ ...idle, phase: "fly", forward: -1 })).toBeCloseTo(90, 1);
    const air = turnHero({ ...idle, phase: "fly", forward: 1, heading: 150 }, 1 / 60).rate;
    const ground = turnHero({ ...idle, forward: 1, heading: 150 }, 1 / 60).rate;
    expect(air).toBeGreaterThan(0);
    expect(air).toBeLessThan(ground);
  });

  it("disparando mira a la mira", () => {
    expect(run({ ...idle, laser: true })).toBeCloseTo(90, 1);
  });
});
