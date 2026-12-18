// La cámara orbital: desplazar, inclinar y girar.

import { describe, expect, it } from "vitest";
import { clampView, eyeDirection, northAngle, northDirection, orbitPose, panFlat, viewAt, type CameraInput } from "../core/camera";

const base: CameraInput = { shape: "disc", radius: 100, direction: 0, height: 30, distance: 1000, viewX: 0, viewZ: 0, tilt: 0, twist: 0 };
const length = (a: readonly number[], b: readonly number[]) => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!);

describe("cámara orbital", () => {
  it("en el plano, desplazar mueve a la vez el ojo y lo mirado", () => {
    const a = orbitPose(base);
    const b = orbitPose({ ...base, viewX: 10, viewZ: -5 });
    expect(b.target).toEqual([10, 0, -5]);
    expect(length(b.eye, b.target)).toBeCloseTo(length(a.eye, a.target), 9);
  });

  it("en la esfera, inclinar y girar no cambian ni el punto mirado ni la distancia", () => {
    const sphere: CameraInput = { ...base, shape: "sphere" };
    const flat = orbitPose(sphere);
    const tilted = orbitPose({ ...sphere, tilt: 40, twist: 70 });
    expect(length(tilted.target, flat.target)).toBeCloseTo(0, 9);
    expect(length(tilted.eye, tilted.target)).toBeCloseTo(length(flat.eye, flat.target), 9);
    expect(length(tilted.eye, flat.eye)).toBeGreaterThan(100);
  });

  it("sin inclinar, la esfera se ve como siempre: hacia el centro y el norte arriba", () => {
    const pose = orbitPose({ ...base, shape: "sphere", height: 0 });
    expect(pose.eye[0]).toBeCloseTo(1000, 9);
    expect(pose.up[1]).toBeCloseTo(1, 9);
  });

  it("arrastrar a la derecha desplaza lo mirado a la izquierda", () => {
    // Con la cámara en +X, la derecha de la pantalla es −Z.
    const d = panFlat(0, 90, 10, 0);
    expect(d.x).toBeCloseTo(0, 9);
    expect(d.z).toBeCloseTo(10, 9);
  });

  it("no deja salir del mapa", () => {
    expect(Math.hypot(clampView("disc", 100, 300, 400).x, clampView("disc", 100, 300, 400).z)).toBeCloseTo(100, 9);
    expect(clampView("rect", 100, 300, -400)).toEqual({ x: 50, z: -100 });
    expect(clampView("sphere", 100, 3, 4)).toEqual({ x: 0, z: 0 });
  });
});

describe("norte", () => {
  it("en el rectángulo gira con la cámara y en el disco apunta al centro", () => {
    expect(northAngle("rect", 0, 50, 20)).toBeCloseTo(0, 9);
    expect(northAngle("rect", 40, 0, 0)).toBeCloseTo(40, 9);
    // Mirando un punto al este del polo (+Z es oeste), el centro queda a la izquierda o la derecha.
    expect(Math.abs(northAngle("disc", 0, 0, -50))).toBeCloseTo(90, 9);
  });

  it("«norte arriba» deja el ángulo en cero", () => {
    for (const [x, z] of [[0, 0], [30, -50], [-70, 10]] as const) {
      expect(northAngle("disc", northDirection("disc", x, z), x, z)).toBeCloseTo(0, 9);
    }
  });
});

describe("volver a un lugar", () => {
  it("deja el punto en el centro en las tres formas", () => {
    const [x, y, z] = eyeDirection(viewAt("sphere", 100, 40, -3).CameraDirection!, viewAt("sphere", 100, 40, -3).CameraHeight!);
    const rad = Math.PI / 180;
    expect(x).toBeCloseTo(Math.cos(40 * rad) * Math.cos(-3 * rad), 9);
    expect(y).toBeCloseTo(Math.sin(40 * rad), 9);
    expect(z).toBeCloseTo(-Math.cos(40 * rad) * Math.sin(-3 * rad), 9);
    expect(viewAt("rect", 180, 40, 90)).toEqual({ ViewX: -40, ViewZ: -90 });
  });
});
