import { afterEach, describe, expect, it } from "vitest";
import { dms, formatNumber, planeCoords, scaleBar, setThousands } from "../core/coords";

afterEach(() => setThousands("comma"));

describe("coordenadas", () => {
  it("grados, minutos y segundos sin llegar nunca a 60", () => {
    expect(dms(5.5087333, "N", "S")).toBe(`5°30'31.44"N`);
    expect(dms(-0.7557, "E", "W")).toBe(`0°45'20.52"W`);
    expect(dms(9.9999999, "N", "S")).toBe(`10°0'0.00"N`);
  });

  it("rectángulo: x al este y z al norte, desde 0°, 0°", () => {
    const p = planeCoords("rect", 90, -180);
    expect(p.x).toBeCloseTo(-20015, 0);
    expect(p.z).toBeCloseTo(10007.5, 0);
  });

  it("disco: origen en 0°, 0° y el polo norte al norte de él", () => {
    expect(planeCoords("disc", 0, 0).x).toBeCloseTo(0, 6);
    expect(planeCoords("disc", 0, 0).z).toBeCloseTo(0, 6);
    expect(planeCoords("disc", 90, 45).z).toBeCloseTo(10007.5, 0);
    expect(planeCoords("disc", 0, 90).x).toBeCloseTo(10007.5, 0);
    expect(planeCoords("disc", 0, 90).z).toBeCloseTo(10007.5, 0);
  });
});

describe("cifras", () => {
  it("cambia el separador de miles y, con punto, la coma decimal", () => {
    expect(formatNumber(1234567.5, 1)).toBe("1,234,567.5");
    setThousands("dot");
    expect(formatNumber(-1200.25, 2)).toBe("−1.200,25");
    setThousands("semicolon");
    expect(formatNumber(1200)).toBe("1;200");
  });

  it("la barra de escala usa 1, 2 o 5", () => {
    expect(scaleBar(1000, 110)).toEqual({ meters: 100_000, px: 100 });
  });
});
