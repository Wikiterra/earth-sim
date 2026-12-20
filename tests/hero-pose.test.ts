import { describe, expect, it } from "vitest";
import { heroPose, type Motion } from "../core/hero-pose";

const still: Motion = { phase: "walk", move: 0, turbo: false, soaring: false, vy: 0, stride: Math.PI / 2, squash: 0, time: 0, look: 0 };

describe("posturas del héroe", () => {
  it("al andar las piernas van alternas y los brazos al contrario", () => {
    const a = heroPose({ ...still, move: 1 });
    expect(a.hipL).toBeCloseTo(-a.hipR);
    expect(Math.sign(a.shoulderL)).toBe(-Math.sign(a.hipL));
    expect(a.kneeL).toBeLessThanOrEqual(0);
  });

  it("volando lleva un puño por delante, y los dos con turbo", () => {
    const cruise = heroPose({ ...still, phase: "fly", soaring: true });
    expect(cruise.shoulderR).toBeGreaterThan(2.8);
    expect(cruise.shoulderL).toBeLessThan(0);
    expect(heroPose({ ...still, phase: "fly", soaring: true, turbo: true }).shoulderL).toBeGreaterThan(2.8);
  });

  it("al aterrizar flexiona las rodillas", () => {
    expect(heroPose({ ...still, squash: 1 }).kneeL).toBeLessThan(-1);
  });
});
