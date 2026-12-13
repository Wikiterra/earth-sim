// Comprueba que los datos heredados de Godot están íntegros y que el oráculo
// tiene la forma que esperan las pruebas del núcleo (corte 1). No mide
// astronomía: eso llega con `core/`.

import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel: string) => readFile(join(ROOT, rel));
const json = async (rel: string) => JSON.parse((await read(rel)).toString("utf8"));

type Manifiesto = { origin_commit: string; files: Record<string, string> };

describe("datos heredados", () => {
  it("cada fichero coincide con el sha256 del manifiesto", async () => {
    const man = (await json("data/manifest.json")) as Manifiesto;
    const rutas = Object.keys(man.files);
    expect(rutas.length).toBeGreaterThan(10);

    for (const rel of rutas) {
      const digest = createHash("sha256").update(await read(rel)).digest("hex");
      expect(digest, rel).toBe(man.files[rel]);
    }
  });

  it("la cabecera de efemérides cabe en el binario", async () => {
    const cabecera = await json("data/ephemeris.json");
    const bin = await read("data/ephemeris.bin");
    expect(cabecera.epoch_jd_tt).toBeLessThan(cabecera.end_jd_tt);

    const cuerpos = Object.keys(cabecera.bodies);
    expect(cuerpos).toHaveLength(12);
    expect(cuerpos).toContain("chiron");
    expect(cuerpos).toContain("node");

    for (const nombre of cuerpos) {
      const b = cabecera.bodies[nombre];
      // 6 puntos de Lagrange por muestra, 8 bytes cada uno (lon + lat float32).
      expect(b.offset + b.count * 8, nombre).toBeLessThanOrEqual(bin.length);
      expect(b.start_jd_tt).toBeLessThanOrEqual(cabecera.epoch_jd_tt);
    }
  });

  it("el oráculo de física conserva sus familias de casos", async () => {
    const fisica = await json("tests/golden/physics.json");
    for (const familia of ["coeff", "gradient", "factor", "radius", "horizon", "leftRight", "refraction", "objects"]) {
      expect(Array.isArray(fisica[familia]), familia).toBe(true);
      expect(fisica[familia].length, familia).toBeGreaterThan(0);
    }
  });

  it("el oráculo de efemérides trae 60 instantes por cuerpo y filas de Horizons", async () => {
    const ref = (await json("tests/golden/ephemeris_ref.json")) as Array<{
      body: string;
      jd_tt: number;
      lon: number;
      lat: number;
      horizons?: boolean;
    }>;

    const porCuerpo = new Map<string, number>();
    for (const fila of ref) porCuerpo.set(fila.body, (porCuerpo.get(fila.body) ?? 0) + 1);
    expect(porCuerpo.size).toBe(12);
    // 60 instantes pseudoaleatorios por cuerpo; Sol, Luna, Marte y Quirón suman
    // además 3 fechas contrastadas con Horizons.
    for (const [cuerpo, cuantas] of porCuerpo) {
      expect(cuantas, cuerpo).toBeGreaterThanOrEqual(60);
      expect([60, 63], cuerpo).toContain(cuantas);
    }

    const horizons = ref.filter((f) => f.horizons);
    expect(horizons).toHaveLength(12);
    expect(new Set(horizons.map((f) => f.body))).toEqual(new Set(["sun", "moon", "mars", "chiron"]));

    for (const fila of ref) {
      expect(fila.lon).toBeGreaterThanOrEqual(0);
      expect(fila.lon).toBeLessThan(360);
      expect(Math.abs(fila.lat)).toBeLessThan(90);
    }
  });

  it("el oráculo de gematría cubre los 17 cifrados", async () => {
    const ref = (await json("tests/golden/gematria_ref.json")) as Array<{
      cipher: string;
      text: string;
      total: number;
    }>;
    const ciphers = new Set(ref.map((f) => f.cipher));
    expect(ciphers.size).toBe(17);
    for (const fila of ref) expect(Number.isInteger(fila.total), fila.text).toBe(true);
  });

  it("las instantáneas de estado de la web traen las claves del simulador", async () => {
    const estados = [
      "tests/golden/default-state-chromium-linux.json",
      "tests/golden/tfe-state-chromium-linux.json",
      "tests/golden/world-rect-chromium-linux.json",
      "tests/golden/world-sphere-chromium-linux.json",
    ];
    for (const rel of estados) {
      const estado = await json(rel);
      for (const clave of ["ObserverLat", "ObserverLong", "DateTime", "RadiusEarth", "SunCelestCoord", "MoonDomeCoord"]) {
        expect(estado[clave], `${rel}: ${clave}`).toBeDefined();
      }
      expect(estado.SidericDay).toBeCloseTo(23.93447, 5);
    }
  });
});
