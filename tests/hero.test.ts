import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CLIPS } from "../core/hero-blend";

describe("héroe realista", () => {
  it("public/hero/hero.glb trae una malla con esqueleto y pesa poco", () => {
    const file = new URL("../public/hero/hero.glb", import.meta.url);
    const bytes = readFileSync(file);
    expect(bytes.readUInt32LE(0)).toBe(0x46546c67); // "glTF"
    expect(bytes.readUInt32LE(4)).toBe(2);
    const jsonLength = bytes.readUInt32LE(12);
    const json = JSON.parse(bytes.subarray(20, 20 + jsonLength).toString("utf8")) as {
      nodes: Array<{ name?: string; mesh?: number }>;
      meshes: Array<{ name?: string }>;
      materials: Array<{ name?: string }>;
      images: unknown[];
      skins?: unknown[];
      animations?: Array<{ name: string }>;
    };
    const names = json.nodes.map((n) => n.name);
    expect(names).toEqual(expect.arrayContaining(["stand", "upperarm01.L", "lowerleg01.R", "head"]));
    expect(json.meshes).toHaveLength(1);
    // Los clips que mezcla world/hero-rig.ts.
    expect(json.animations?.map((c) => c.name)).toEqual(expect.arrayContaining([...CLIPS]));
    expect(json.materials.map((m) => m.name)).toEqual(
      expect.arrayContaining(["hero-suit", "hero-blue", "hero-skin", "hero-eye", "hero-hair"]),
    );
    // El traje y los azules llevan micro-relieve de tejido (mapa normal).
    for (const name of ["hero-suit", "hero-blue"]) {
      const material = json.materials.find((m) => m.name === name) as { normalTexture?: unknown } | undefined;
      expect(material?.normalTexture, name).toBeDefined();
    }
    expect(json.images.length).toBeLessThanOrEqual(6);
    expect(json.skins).toHaveLength(1); // se anima por huesos (world/hero-rig.ts)
    expect(bytes.length).toBeLessThan(2_500_000);
  });
});
