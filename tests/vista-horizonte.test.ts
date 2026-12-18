import { describe, expect, it } from "vitest";
import {
  coeficienteRefraccion,
  datosObjetivo,
  datosVista,
  encuadrarObjetivo,
  fovVertical,
  puntoSuperficie,
} from "../core/vista-horizonte";

describe("vista del horizonte", () => {
  it("a 100 m ve el horizonte a 35,7 km sin refracción y a 39 km con k = 0,17", () => {
    expect(datosVista(100, 0).distancia / 1000).toBeCloseTo(35.7, 1);
    expect(datosVista(100, 0.17).distancia / 1000).toBeCloseTo(39.2, 0);
  });

  it("toma k de la presión y temperatura o de un valor fijo", () => {
    expect(coeficienteRefraccion("pt", 1013.25, 288.15)).toBeCloseTo(0.171, 3);
    expect(coeficienteRefraccion("0", 1013.25, 288.15)).toBe(0);
    expect(coeficienteRefraccion("0.13", 500, 250)).toBe(0.13);
  });

  it("el punto del horizonte cae bajo el ojo con el ángulo de caída", () => {
    const vista = datosVista(100, 0.17);
    const p = puntoSuperficie(vista.distancia, vista.radio);
    expect(Math.atan2(vista.altura + p.caida, p.avance)).toBeCloseTo(vista.dipRefractado, 9);
  });

  it("no oculta nada antes del horizonte y oculta la base después", () => {
    const vista = datosVista(2, 0);
    expect(datosObjetivo(3000, 10, vista).objHidden).toBe(0);
    // 12 km desde 2 m: unos 4 m ocultos, medidos desde el horizonte a 5 km.
    expect(datosObjetivo(12000, 10, vista).objHidden).toBeCloseTo(3.79, 1);
    expect(datosObjetivo(60000, 10, vista).objHidden).toBe(10);
  });

  it("la focal larga estrecha el campo y el encuadre apunta al objetivo", () => {
    expect(fovVertical(50, 1.5)).toBeCloseTo(27, 0);
    expect(fovVertical(3000, 1.5)).toBeLessThan(0.5);
    const lejos = encuadrarObjetivo(12000, 10, datosVista(2, 0), 1.5);
    expect(lejos.focal).toBeGreaterThan(300);
    expect(Math.abs(lejos.cabeceo)).toBeLessThan(0.2);
  });
});
