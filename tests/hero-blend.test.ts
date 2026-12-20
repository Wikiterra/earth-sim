import { describe, expect, it } from "vitest";
import { CLIPS, clipWeights, type Motion } from "../core/hero-blend";

const still: Motion = { phase: "walk", move: 0, turbo: false, soaring: false, vy: 0, squash: 0 };
const total = (m: Motion) => CLIPS.reduce((sum, c) => sum + clipWeights(m)[c], 0);

describe("mezcla de clips del héroe", () => {
  it("quieto respira; andando anda y con turbo corre", () => {
    expect(clipWeights(still).idle).toBe(1);
    expect(clipWeights({ ...still, move: 1 }).walk).toBe(1);
    expect(clipWeights({ ...still, move: 1, turbo: true }).run).toBe(1);
  });

  it("en el aire flota, vuela o va con turbo", () => {
    expect(clipWeights({ ...still, phase: "fly" }).hover).toBe(1);
    expect(clipWeights({ ...still, phase: "fly", soaring: true }).fly).toBe(1);
    expect(clipWeights({ ...still, phase: "fly", soaring: true, turbo: true }).turbo).toBe(1);
  });

  it("el salto pasa de subir a caer y el aterrizaje flexiona", () => {
    expect(clipWeights({ ...still, phase: "jump", vy: 5 }).rise).toBe(1);
    expect(clipWeights({ ...still, phase: "jump", vy: -5 }).fall).toBe(1);
    expect(clipWeights({ ...still, squash: 1 }).land).toBe(1);
  });

  it("los pesos siempre suman uno", () => {
    for (const m of [still, { ...still, move: 0.5, squash: 0.3 }, { ...still, phase: "jump" as const, vy: 1 }]) {
      expect(total(m)).toBeCloseTo(1);
    }
  });
});
