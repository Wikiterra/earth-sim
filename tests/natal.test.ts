// Carta natal contra el oráculo: 48 cartas que calcula el propio Godot
// (`tests/golden/chart_ref.json`, volcado con `Chart.build` sobre
// `data/historical.json`).

import { readFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { buildChart, type ChartPosition } from "../core/natal";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const json = async (rel: string) => JSON.parse(await readFile(join(ROOT, rel), "utf8"));

interface HistoricalEntry {
  id: string;
  lat: number;
  lon: number;
  gast: number;
  eps: number;
  reliability?: string;
  positions: Record<string, { lon: number; lat: number }>;
}

interface GoldenChart {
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

const near = (a: number, b: number, tol = 1e-8) => Math.abs(a - b) <= tol * Math.max(1, Math.abs(b));
const angleDelta = (a: number, b: number) => Math.abs(((a - b + 540) % 360) - 180);

describe("carta natal", () => {
  it("reproduce las 48 cartas del oráculo", async () => {
    const entries = (await json("data/historical.json")) as HistoricalEntry[];
    const goldenCharts = (await json("tests/golden/chart_ref.json")) as GoldenChart[];
    expect(entries).toHaveLength(48);
    expect(goldenCharts).toHaveLength(48);

    for (let i = 0; i < entries.length; i += 1) {
      const entry = entries[i]!;
      const golden = goldenCharts[i]!;
      expect(golden.id, "el oráculo va en el mismo orden").toBe(entry.id);

      const hasTime = golden.has_time;
      const chart = buildChart(
        entry.positions as unknown as Record<string, ChartPosition>,
        entry.gast,
        entry.eps,
        entry.lat,
        entry.lon,
        hasTime,
      );

      expect(chart.has_time, entry.id).toBe(hasTime);
      expect(chart.houses_fallback, entry.id).toBe(golden.fallback);

      if (!hasTime) {
        expect(chart.asc, entry.id).toBeNull();
        expect(chart.mc, entry.id).toBeNull();
        expect(chart.cusps).toHaveLength(0);
      } else {
        expect(angleDelta(chart.asc ?? Number.NaN, golden.asc ?? 0), `${entry.id}: asc`).toBeLessThan(1e-8);
        expect(angleDelta(chart.mc ?? Number.NaN, golden.mc ?? 0), `${entry.id}: mc`).toBeLessThan(1e-8);
        expect(chart.cusps).toHaveLength(12);
        for (let c = 0; c < 12; c += 1) {
          expect(angleDelta(chart.cusps[c] ?? Number.NaN, golden.cusps[c] ?? 0), `${entry.id}: cúspide ${c + 1}`).toBeLessThan(1e-8);
        }
      }

      for (const [id, expected] of Object.entries(golden.bodies)) {
        const own = chart.bodies[id];
        expect(own, `${entry.id}: ${id}`).toBeDefined();
        if (!own) continue;
        expect(angleDelta(own.lon, expected.lon), `${entry.id}: ${id} lon`).toBeLessThan(2e-6);
        expect(own.sign, `${entry.id}: ${id} signo`).toBe(expected.sign);
        expect(own.house, `${entry.id}: ${id} casa`).toBe(expected.house);
        expect(Math.abs(own.deg_in_sign - expected.deg), `${entry.id}: ${id} grado`).toBeLessThan(2e-6);
      }

      expect(chart.aspects, `${entry.id}: aspectos`).toHaveLength(golden.aspects.length);
      for (let a = 0; a < golden.aspects.length; a += 1) {
        const expected = golden.aspects[a]!;
        const own = chart.aspects[a]!;
        expect([own.a, own.b, own.kind], `${entry.id}: aspecto ${a}`).toEqual([expected.a, expected.b, expected.kind]);
        expect(Math.abs(own.orb - expected.orb), `${entry.id}: orbe ${a}`).toBeLessThan(2e-6);
      }

      for (const [key, list] of Object.entries(golden.elements)) {
        const [element, modality] = key.split("_");
        expect(chart.elements[element ?? ""]?.[modality ?? ""] ?? [], `${entry.id}: ${key}`).toEqual(list);
      }
    }
  });

  it("una carta sin hora no tiene casas ni ascendente", async () => {
    const entries = (await json("data/historical.json")) as HistoricalEntry[];
    const withoutTime = entries.find((e) => e.reliability !== "H");
    expect(withoutTime).toBeDefined();
    if (!withoutTime) return;
    const chart = buildChart(withoutTime.positions as unknown as Record<string, ChartPosition>, withoutTime.gast, withoutTime.eps, withoutTime.lat, withoutTime.lon, false);
    expect(chart.asc).toBeNull();
    expect(chart.cusps).toHaveLength(0);
    expect(Object.values(chart.bodies).every((b) => b.house === 0)).toBe(true);
  });

  it("el ascendente y el medio cielo están dentro de la carta", async () => {
    const entries = (await json("data/historical.json")) as HistoricalEntry[];
    const withTime = entries.filter((e) => e.reliability === "H").slice(0, 5);
    for (const e of withTime) {
      const chart = buildChart(e.positions as unknown as Record<string, ChartPosition>, e.gast, e.eps, e.lat, e.lon, true);
      expect(chart.asc).toBeGreaterThanOrEqual(0);
      expect(chart.asc).toBeLessThan(360);
      expect(chart.mc).toBeGreaterThanOrEqual(0);
      expect(chart.mc).toBeLessThan(360);
      expect(near(chart.eps, e.eps, 1e-12)).toBe(true);
    }
  });
});
