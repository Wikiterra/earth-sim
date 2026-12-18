// La elevación contra lugares cuya altura y orilla se conocen.
import { raisePoint } from "../core/world-geometry";

import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { groundAt, offsetPoint } from "../core/local-terrain";
import { paintCarto, paintMap } from "../core/map-paint";
import { parseTerrain, tilesAround } from "../core/terrain";

const terrain = parseTerrain(new Uint8Array(gunzipSync(readFileSync(new URL("../public/terrain/elevation.dat", import.meta.url)))));

describe("terreno", () => {
  it("separa tierra y mar", () => {
    const places: Array<[string, number, number, boolean]> = [
      ["Madrid", 40.4, -3.7, true],
      ["Ámsterdam, bajo el nivel del mar", 52.3, 4.9, true],
      ["Atlántico", 30, -40, false],
      ["Mediterráneo", 38, 5, false],
      ["mar Caspio", 42, 50, false],
      ["Antártida", -80, 0, true],
      ["Pacífico en el meridiano 180", 0, 180, false],
    ];
    for (const [name, lat, lng, land] of places) expect(terrain.isLand(lat, lng), name).toBe(land);
  });

  it("tiene montañas, mesetas y fosas", () => {
    expect(terrain.elevationAt(28, 87)).toBeGreaterThan(4000); // Himalaya
    expect(terrain.elevationAt(33, 90)).toBeGreaterThan(4000); // Tíbet
    expect(terrain.elevationAt(40.4, -3.7)).toBeGreaterThan(400);
    expect(terrain.elevationAt(40.4, -3.7)).toBeLessThan(1000);
    expect(terrain.elevationAt(11.3, 142.3)).toBeLessThan(-6000); // fosa de las Marianas
  });

  it("es continuo al cruzar el meridiano 180", () => {
    expect(terrain.elevationAt(-20, 179.999)).toBeCloseTo(terrain.elevationAt(-20, -179.999), -1);
  });
});

describe("suelo a pie", () => {
  it("el mar es llano y la tierra conserva su altura grande", () => {
    expect(groundAt(terrain, 30, -40)).toEqual({ height: 0, water: true });
    const tibet = groundAt(terrain, 33, 90);
    expect(tibet.water).toBe(false);
    expect(Math.abs(tibet.height - terrain.elevationAt(33, 90))).toBeLessThan(800);
  });

  it("el punto a una distancia y un rumbo cae donde debe", () => {
    const north = offsetPoint(0, 0, 0, 111_195);
    expect(north.lat).toBeCloseTo(1, 3);
    expect(offsetPoint(0, 179.9, 90, 22_239).lng).toBeCloseTo(-179.9, 3);
  });

  it("el mapa pinta el mar azul y la tierra no", () => {
    const pixels = paintMap(terrain, 360);
    const at = (lat: number, lng: number) => pixels.slice((Math.floor(90 - lat) * 360 + Math.floor(lng + 180)) * 4).slice(0, 3);
    const [r1, g1, b1] = at(30, -40);
    expect(b1!).toBeGreaterThan(g1! + 8);
    expect(b1!).toBeGreaterThan(r1!);
    const [, g2, b2] = at(40.4, -3.7);
    expect(g2!).toBeGreaterThan(b2!);
  });
});

describe("relieve del mapa", () => {
  it("sube el punto por la normal de cada forma", () => {
    expect(raisePoint("rect", 100, [1, 2, 0], 5)).toEqual([1, 2, 5]);
    const [x, y, z] = raisePoint("sphere", 100, [0, 60, 80], 5);
    expect(Math.hypot(x, y, z)).toBeCloseTo(105, 9);
  });
});

describe("mosaicos de detalle", () => {
  const read = (path: string) => new Uint8Array(gunzipSync(readFileSync(`public/terrain/${path}`)));

  it("pide los de alrededor y cierra el meridiano 180", () => {
    expect(tilesAround(46.5, 8, 3.5).sort()).toEqual(["18_4", "19_4"].sort());
    expect(tilesAround(0.5, 179, 3.5).sort()).toEqual(["0_8", "0_9", "35_8", "35_9"].sort());
  });

  it("afina donde se carga y no toca el resto", () => {
    const terrain = parseTerrain(read("elevation.dat"));
    const far = terrain.elevationAt(28, 86.9);
    const near = terrain.elevationAt(46.5, 8);
    terrain.addTile("26_6", read("detail/26_6.dat"));
    expect(terrain.elevationAt(46.5, 8)).toBe(near);
    expect(terrain.elevationAt(28, 86.9)).not.toBe(far);
    // Sin escalón al salir del mosaico.
    expect(Math.abs(terrain.elevationAt(28, 89.999) - terrain.elevationAt(28, 90.001))).toBeLessThan(60);
  });
});

describe("cartografía", () => {
  it("pinta plano: agua azul y tierra clara", () => {
    const terrain = parseTerrain(new Uint8Array(gunzipSync(readFileSync("public/terrain/elevation.dat"))));
    const pixels = paintCarto(terrain, 360);
    const at = (lat: number, lng: number) => [...pixels.slice(((90 - lat) * 360 + lng + 180) * 4, ((90 - lat) * 360 + lng + 180) * 4 + 3)];
    expect(at(0, -140)).toEqual([158, 196, 232]);
    expect(at(24, 10)).toEqual([236, 231, 217]);
  });
});
