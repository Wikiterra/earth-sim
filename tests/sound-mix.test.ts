import { describe, expect, it } from "vitest";
import { waterMix, windMix } from "../core/sound-mix";

describe("mezcla de sonido", () => {
  it("el viento crece con la velocidad y se apaga sin aire", () => {
    expect(windMix(200, 1).gain).toBeGreaterThan(windMix(20, 1).gain);
    expect(windMix(200, 1).cutoff).toBeGreaterThan(windMix(20, 1).cutoff);
    expect(windMix(200, 0).gain).toBe(0);
  });

  it("el agua solo se oye a ras de ella", () => {
    expect(waterMix(true, 2)).toBeGreaterThan(0.2);
    expect(waterMix(true, 100)).toBe(0);
    expect(waterMix(false, 2)).toBe(0);
  });
});
