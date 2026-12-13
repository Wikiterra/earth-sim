// Carta natal contra el oráculo: 48 cartas que calcula el propio Godot
// (`tests/golden/chart_ref.json`, volcado con `Chart.build` sobre
// `data/historical.json`).

import { readFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { construirCarta, type PosicionCarta } from "../core/natal";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const json = async (rel: string) => JSON.parse(await readFile(join(ROOT, rel), "utf8"));

interface EntradaHistorica {
  id: string;
  lat: number;
  lon: number;
  gast: number;
  eps: number;
  reliability?: string;
  positions: Record<string, { lon: number; lat: number }>;
}

interface CartaGolden {
  id: string;
  has_time: boolean;
  asc: number | null;
  mc: number | null;
  cusps: number[];
  fallback: boolean;
  bodies: Record<string, { lon: number; sign: number; house: number; deg: number }>;
  aspects: Array<{ a: string; b: string; kind: string; orb: number }>;
  elements: Record<string, string[]>;
}

const cerca = (a: number, b: number, tol = 1e-8) => Math.abs(a - b) <= tol * Math.max(1, Math.abs(b));
const difAngular = (a: number, b: number) => Math.abs(((a - b + 540) % 360) - 180);

describe("carta natal", () => {
  it("reproduce las 48 cartas del oráculo", async () => {
    const entradas = (await json("data/historical.json")) as EntradaHistorica[];
    const goldens = (await json("tests/golden/chart_ref.json")) as CartaGolden[];
    expect(entradas).toHaveLength(48);
    expect(goldens).toHaveLength(48);

    for (let i = 0; i < entradas.length; i += 1) {
      const entrada = entradas[i]!;
      const golden = goldens[i]!;
      expect(golden.id, "el oráculo va en el mismo orden").toBe(entrada.id);

      const hasTime = golden.has_time;
      const carta = construirCarta(
        entrada.positions as unknown as Record<string, PosicionCarta>,
        entrada.gast,
        entrada.eps,
        entrada.lat,
        entrada.lon,
        hasTime,
      );

      expect(carta.has_time, entrada.id).toBe(hasTime);
      expect(carta.houses_fallback, entrada.id).toBe(golden.fallback);

      if (!hasTime) {
        expect(carta.asc, entrada.id).toBeNull();
        expect(carta.mc, entrada.id).toBeNull();
        expect(carta.cusps).toHaveLength(0);
      } else {
        expect(difAngular(carta.asc ?? Number.NaN, golden.asc ?? 0), `${entrada.id}: asc`).toBeLessThan(1e-8);
        expect(difAngular(carta.mc ?? Number.NaN, golden.mc ?? 0), `${entrada.id}: mc`).toBeLessThan(1e-8);
        expect(carta.cusps).toHaveLength(12);
        for (let c = 0; c < 12; c += 1) {
          expect(difAngular(carta.cusps[c] ?? Number.NaN, golden.cusps[c] ?? 0), `${entrada.id}: cúspide ${c + 1}`).toBeLessThan(1e-8);
        }
      }

      for (const [id, esperado] of Object.entries(golden.bodies)) {
        const propio = carta.bodies[id];
        expect(propio, `${entrada.id}: ${id}`).toBeDefined();
        if (!propio) continue;
        expect(difAngular(propio.lon, esperado.lon), `${entrada.id}: ${id} lon`).toBeLessThan(2e-6);
        expect(propio.sign, `${entrada.id}: ${id} signo`).toBe(esperado.sign);
        expect(propio.house, `${entrada.id}: ${id} casa`).toBe(esperado.house);
        expect(Math.abs(propio.deg_in_sign - esperado.deg), `${entrada.id}: ${id} grado`).toBeLessThan(2e-6);
      }

      expect(carta.aspects, `${entrada.id}: aspectos`).toHaveLength(golden.aspects.length);
      for (let a = 0; a < golden.aspects.length; a += 1) {
        const esperado = golden.aspects[a]!;
        const propio = carta.aspects[a]!;
        expect([propio.a, propio.b, propio.kind], `${entrada.id}: aspecto ${a}`).toEqual([esperado.a, esperado.b, esperado.kind]);
        expect(Math.abs(propio.orb - esperado.orb), `${entrada.id}: orbe ${a}`).toBeLessThan(2e-6);
      }

      for (const [clave, lista] of Object.entries(golden.elements)) {
        const [elemento, modalidad] = clave.split("_");
        expect(carta.elements[elemento ?? ""]?.[modalidad ?? ""] ?? [], `${entrada.id}: ${clave}`).toEqual(lista);
      }
    }
  });

  it("una carta sin hora no tiene casas ni ascendente", async () => {
    const entradas = (await json("data/historical.json")) as EntradaHistorica[];
    const sinHora = entradas.find((e) => e.reliability !== "H");
    expect(sinHora).toBeDefined();
    if (!sinHora) return;
    const carta = construirCarta(sinHora.positions as unknown as Record<string, PosicionCarta>, sinHora.gast, sinHora.eps, sinHora.lat, sinHora.lon, false);
    expect(carta.asc).toBeNull();
    expect(carta.cusps).toHaveLength(0);
    expect(Object.values(carta.bodies).every((b) => b.house === 0)).toBe(true);
  });

  it("el ascendente y el medio cielo están dentro de la carta", async () => {
    const entradas = (await json("data/historical.json")) as EntradaHistorica[];
    const conHora = entradas.filter((e) => e.reliability === "H").slice(0, 5);
    for (const e of conHora) {
      const carta = construirCarta(e.positions as unknown as Record<string, PosicionCarta>, e.gast, e.eps, e.lat, e.lon, true);
      expect(carta.asc).toBeGreaterThanOrEqual(0);
      expect(carta.asc).toBeLessThan(360);
      expect(carta.mc).toBeGreaterThanOrEqual(0);
      expect(carta.mc).toBeLessThan(360);
      expect(cerca(carta.eps, e.eps, 1e-12)).toBe(true);
    }
  });
});
