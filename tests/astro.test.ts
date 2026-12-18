// Astronomía del modelo contra los snapshots de la web: mismo procedimiento que
// `tests/run.gd::_test_golden` (14 claves en común por escenario, 1e-8 relativa)
// y los casos de `_test_luminaries` y `_test_edges`.

import { readFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  compute,
  coordToLatLng,
  earthRotAngle,
  localGlobeToAngles,
  RADIUS_FE,
  type Derived,
} from "../core/astro";
import { SHAPES, latLngToScene } from "../core/world-geometry";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

interface Scenario {
  fileName: string;
  lat: number;
  lng: number;
  dt: number;
  forma: "disc" | "rect" | "sphere";
}

const SCENARIOS: Scenario[] = [
  { fileName: "default-state-chromium-linux.json", lat: 0, lng: 15, dt: 360.5, forma: "disc" },
  { fileName: "tfe-state-chromium-linux.json", lat: -79.78324896, lng: -83.33692904, dt: 2904.5, forma: "disc" },
  { fileName: "world-rect-chromium-linux.json", lat: 0, lng: 15, dt: 360.5, forma: "rect" },
  { fileName: "world-sphere-chromium-linux.json", lat: 0, lng: 15, dt: 360.5, forma: "sphere" },
];

/** Los snapshots de la web guardan 10 cifras significativas. */
const near = (a: number, b: number) => Math.abs(a - b) <= 1e-8 * Math.max(1, Math.abs(b));

function compare(got: unknown, want: unknown, where: string): void {
  if (typeof want === "number") {
    expect(near(got as number, want), `${where}: ${got} != ${want}`).toBe(true);
    return;
  }
  if (Array.isArray(want)) {
    const g = got as number[];
    expect(g.length, `${where}: longitud`).toBe(want.length);
    want.forEach((w, i) => {
      expect(near(g[i] ?? Number.NaN, w as number), `${where}[${i}]: ${g[i]} != ${w}`).toBe(true);
    });
    return;
  }
  if (want && typeof want === "object") {
    for (const key of Object.keys(want as Record<string, unknown>)) {
      const w = (want as Record<string, unknown>)[key];
      const g = (got as Record<string, unknown>)?.[key];
      compare(g, w, `${where}.${key}`);
    }
  }
}

const json = async (rel: string) => JSON.parse(await readFile(join(ROOT, rel), "utf8"));

describe("astronomía del modelo", () => {
  it("reproduce los cuatro snapshots de la web", async () => {
    for (const esc of SCENARIOS) {
      const golden = await json(`tests/golden/${esc.fileName}`);
      const got = compute(esc.dt, esc.lat, esc.lng, esc.forma, 1, 9000, 5000) as unknown as Record<string, unknown>;
      let compared = 0;
      for (const key of Object.keys(got)) {
        if (!(key in golden)) continue;
        compared += 1;
        compare(got[key], golden[key], `${esc.fileName}.${key}`);
      }
      expect(compared, `${esc.fileName}: claves comparadas`).toBe(14);
    }
  });

  it("el sol avanza ~15° por hora al oeste en las tres formas", () => {
    const clockText = 1 / 24;
    for (const forma of SHAPES) {
      const a = compute(360.5, 0, 15, forma, 1, 9000, 5000);
      const b = compute(360.5 + clockText, 0, 15, forma, 1, 9000, 5000);
      const lngA = (a.SunSubPoint as { lng: number }).lng;
      const lngB = (b.SunSubPoint as { lng: number }).lng;
      const step = (((lngB - lngA + 540) % 360) - 180) as number;
      expect(Math.abs(step + 15), `${forma}: ${step}`).toBeLessThan(0.5);
    }
  });

  it("el sol se coloca según la forma", () => {
    for (const forma of SHAPES) {
      const d = compute(360.5, 0, 15, forma, 1, 9000, 5000);
      const pos = d.SunScenePos as number[];
      const sub = d.SunSubPoint as { lat: number; lng: number };

      if (forma === "sphere") {
        const radial = Math.hypot(pos[0] ?? 0, pos[1] ?? 0, pos[2] ?? 0);
        expect(Math.abs(radial - (RADIUS_FE + 9000))).toBeLessThan(1e-6);
      } else if (forma === "rect") {
        const floorValue = latLngToScene("rect", RADIUS_FE, sub.lat, sub.lng);
        expect(Math.abs((pos[2] ?? 0) - 9000)).toBeLessThan(1e-9);
        expect(Math.abs((pos[0] ?? 0) - floorValue[0])).toBeLessThan(1e-9);
        expect(Math.abs((pos[1] ?? 0) - floorValue[1])).toBeLessThan(1e-9);
      } else {
        // En el disco el azimut del sol es su longitud subsolar.
        const az = (Math.atan2(pos[1] ?? 0, pos[0] ?? 0) * 180) / Math.PI;
        const delta = ((az - sub.lng + 540) % 360) - 180;
        expect(Math.abs(delta)).toBeLessThan(1e-6);
      }
    }
  });

  it("el punto subsolar del eclipse de 2017 cae donde toca (±5°)", () => {
    const d = compute(232.75, 0, 0, "disc", 1, 9000, 5000);
    const sub = d.SunSubPoint as { lat: number; lng: number };
    expect(Math.abs(sub.lat - 11.7)).toBeLessThan(5);
    expect(Math.abs(sub.lng + 87)).toBeLessThan(5);
  });

  it("sin NaN en polos ni con fechas extremas", () => {
    for (const dt of [-1000.25, 0, 1e6]) {
      const rot = earthRotAngle(dt);
      expect(rot).toBeGreaterThanOrEqual(0);
      expect(rot).toBeLessThan(360);
    }
    for (const lat of [90, -90]) {
      for (const forma of SHAPES) {
        const d = compute(360.5, lat, 0, forma, 1, 9000, 5000) as Derived;
        for (const key of ["SunScenePos", "MoonScenePos", "SunFeCelestSphereCoord", "ObserverFeCoord"]) {
          for (const c of d[key] as number[]) expect(Number.isFinite(c), `${forma} ${lat} ${key}`).toBe(true);
        }
        expect(Number.isFinite((d.SunAnglesGlobe as { azimuth: number }).azimuth)).toBe(true);
      }
    }
  });

  it("la longitud subsolar se queda en [-180, 180) dos días", () => {
    for (let h = 0; h < 48; h += 1) {
      const lng = (compute(360 + h / 24, 0, 0, "rect", 1, 9000, 5000).SunSubPoint as { lng: number }).lng;
      expect(lng, `hora ${h}`).toBeGreaterThanOrEqual(-180);
      expect(lng).toBeLessThan(180);
    }
  });

  it("cenit, polo sur y domo bajo no rompen nada", () => {
    const zenith = localGlobeToAngles([1, 0, 0]);
    expect(zenith.azimuth).toBe(0);
    expect(Math.abs(zenith.elevation - 90)).toBeLessThan(1e-9);
    expect(coordToLatLng([0, 0, -1])).toEqual({ lat: -90, lng: 0 });
  });
});
