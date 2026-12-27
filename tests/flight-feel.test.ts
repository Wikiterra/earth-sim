import { describe, expect, it } from "vitest";
import { impactShake, isHardLanding, speedLevel } from "../core/flight-feel";
import { JUMP_MPS } from "../core/flight";
import { createSpeedEffects, speedIntensity } from "../world/speed-effects";

describe("cómo se nota la velocidad", () => {
  it("crece poco a poco, sin saltos, de 25 m/s al turbo", () => {
    expect(speedLevel(25)).toBe(0);
    expect(speedLevel(480)).toBeCloseTo(1, 9);
    for (let v = 1; v < 1000; v += 1) {
      const step = speedLevel(v + 1) - speedLevel(v);
      expect(step).toBeGreaterThanOrEqual(0);
      expect(step).toBeLessThan(0.02);
    }
    expect(speedIntensity(false, true, 900)).toBe(0);
  });

  it("un salto normal no agrieta el suelo; caer a plomo, sí", () => {
    expect(impactShake(JUMP_MPS)).toBe(0);
    expect(isHardLanding(impactShake(20))).toBe(false);
    expect(isHardLanding(impactShake(50))).toBe(true);
  });

  it("los golpes se encienden, se apagan solos y no dejan números rotos", () => {
    const fx = createSpeedEffects();
    const still = { flying: false, turbo: false, speed: 0, time: 0 };
    fx.update(0.016, still);
    expect(fx.group.visible).toBe(false);
    fx.kick();
    fx.shock();
    fx.update(0.016, still);
    expect(fx.group.visible).toBe(true);
    for (let i = 0; i < 120; i += 1) fx.update(0.016, { flying: true, turbo: true, speed: i * 8, time: i / 60 });
    fx.group.traverse((o) => {
      const values = (o as { geometry?: { getAttribute(n: string): { array: ArrayLike<number> } } }).geometry?.getAttribute("position").array;
      if (values) expect(Array.from(values).every(Number.isFinite)).toBe(true);
    });
    for (let i = 0; i < 200; i += 1) fx.update(0.016, still);
    expect(fx.group.visible).toBe(false);
  });
});
