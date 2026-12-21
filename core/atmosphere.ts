/**
 * atmosphere.ts — atmósfera estándar (ISA) hasta 100 km: temperatura, presión y
 * densidad con la altura, y refracción atmosférica que sale de ellas.
 *
 * La ISA es la referencia para la refracción a cualquier altura: a 0 m coincide
 * con `refractionCoefficient("pt", …)` (misma fórmula k = 503·P/T²·(0.0343+dT/dh)),
 * y al subir el aire se enrarece y la refracción baja sola. La presión y la
 * temperatura de nivel del mar del observador escalan el perfil (las capas
 * mantienen su forma), así que los valores por defecto son el aire estándar.
 * De 85 a 100 km se prolonga la última capa isoterma: allí el aire es tan tenue
 * que la refracción ya es despreciable.
 */

import {
  computeHorizonGeometry,
  computeRefractedRadius,
  computeRefractionFactor,
  EARTH_RADIUS_M,
} from "./physics";
import { REFR_COEFF_CONST, STD_TEMP_GRADIENT } from "./constants";

const G0 = 9.80665;
const R_AIR = 287.05287;
const T0 = 288.15;
const P0_MBAR = 1013.25;
const RHO0 = 1.225;
/** Radio terrestre para pasar altura geométrica a geopotencial. */
const R_EARTH_M = 6_356_766;

export interface StandardLayer {
  /** Base geopotencial (m). */
  base: number;
  /** Gradiente térmico (K/m). */
  lapse: number;
  /** Temperatura en la base (K). */
  temperature: number;
  /** Presión en la base (hPa). */
  pressure: number;
}

/** Capas de la ISA (0-85 km) y su prolongación isoterma hasta 100 km. */
export const ISA_LAYERS: readonly StandardLayer[] = (() => {
  /** [base de la capa siguiente (m geopotenciales), gradiente de esa capa (K/m)]. */
  const bounds: Array<[number, number]> = [
    [11_000, 0],
    [20_000, 0.001],
    [32_000, 0.0028],
    [47_000, 0],
    [51_000, -0.0028],
    [71_000, -0.002],
    [84_852, 0],
  ];
  const layers: StandardLayer[] = [{ base: 0, lapse: -0.0065, temperature: T0, pressure: P0_MBAR }];
  for (const [top, nextLapse] of bounds) {
    const prev = layers[layers.length - 1]!;
    const dz = top - prev.base;
    const temp = prev.temperature + prev.lapse * dz;
    const pressure =
      Math.abs(prev.lapse) < 1e-12
        ? prev.pressure * Math.exp((-G0 * dz) / (R_AIR * prev.temperature))
        : prev.pressure * (temp / prev.temperature) ** ((-G0) / (R_AIR * prev.lapse));
    layers.push({ base: top, lapse: nextLapse, temperature: temp, pressure });
  }
  return layers;
})();

function geopotential(altitudeM: number): number {
  const z = Math.min(Math.max(altitudeM, 0), 100_000);
  return (R_EARTH_M * z) / (R_EARTH_M + z);
}

function isaLayer(altitudeM: number): StandardLayer {
  const h = geopotential(altitudeM);
  let found = ISA_LAYERS[0]!;
  for (const layer of ISA_LAYERS) if (h >= layer.base) found = layer;
  return found;
}

export interface AtmosphereState {
  temperatureK: number;
  pressureMbar: number;
  densityKgM3: number;
  /** Gradiente térmico local (K/m). */
  lapse: number;
}

/** Atmósfera estándar internacional a una altura geométrica (m), 0-100 km. */
export function standardAtmosphere(altitudeM: number): AtmosphereState {
  const h = geopotential(altitudeM);
  const layer = isaLayer(altitudeM);
  const dz = h - layer.base;
  const temperatureK = Math.max(layer.temperature + layer.lapse * dz, 1);
  const pressureMbar =
    Math.abs(layer.lapse) < 1e-12
      ? layer.pressure * Math.exp((-G0 * dz) / (R_AIR * layer.temperature))
      : layer.pressure * (temperatureK / layer.temperature) ** ((-G0) / (R_AIR * layer.lapse));
  return {
    temperatureK,
    pressureMbar,
    densityKgM3: (pressureMbar * 100) / (R_AIR * temperatureK),
    lapse: layer.lapse,
  };
}

/**
 * Aire local a la altura del ojo escalando la ISA con la presión y la
 * temperatura de nivel del mar del observador (por defecto, 1013,25 hPa y
 * 288,15 K: la atmósfera estándar tal cual).
 */
export function airAt(altitudeM: number, seaPressureMbar: number, seaTemperatureK: number): AtmosphereState {
  const standard = standardAtmosphere(altitudeM);
  const tempRatio = seaTemperatureK / T0;
  return {
    temperatureK: standard.temperatureK * tempRatio,
    pressureMbar: standard.pressureMbar * (seaPressureMbar / P0_MBAR),
    densityKgM3: standard.densityKgM3 * (seaPressureMbar / P0_MBAR) / tempRatio,
    // El gradiente de la ISA no se escala: a nivel del mar la fórmula del
    // oráculo usa siempre -0,0065 K/m aunque cambien P y T.
    lapse: standard.lapse,
  };
}

/**
 * Coeficiente de refracción k a la altura del ojo. Un modo fijo ("0", "0.13",
 * "0.17") se respeta; "pt" sale del aire local según la atmósfera estándar
 * escalada por la presión y temperatura de nivel del mar.
 */
export function refractionAt(
  mode: string,
  altitudeM: number,
  seaPressureMbar: number,
  seaTemperatureK: number,
): number {
  if (mode !== "pt") {
    const fixed = Number(mode);
    if (Number.isFinite(fixed)) return fixed;
  }
  const air = airAt(altitudeM, seaPressureMbar, seaTemperatureK);
  // Misma fórmula que el oráculo (k = 503·P/T²·(0.0343 + dT/dh)), con el
  // gradiente local de la ISA: a 0 m es -0,0065 K/m y da k ≈ 0,1706.
  return REFR_COEFF_CONST * (air.pressureMbar / (air.temperatureK * air.temperatureK)) * (STD_TEMP_GRADIENT + air.lapse);
}

/** Distancia al horizonte y caídas (grados) con el aire estándar a esa altura. */
export function horizonAt(
  altitudeM: number,
  mode: string,
  seaPressureMbar: number,
  seaTemperatureK: number,
): { distance: number; geometric: number; refracted: number; k: number } {
  const k = refractionAt(mode, altitudeM, seaPressureMbar, seaTemperatureK);
  const geometric = computeHorizonGeometry(EARTH_RADIUS_M, Math.max(altitudeM, 1e-3));
  const refracted = computeHorizonGeometry(
    computeRefractedRadius(EARTH_RADIUS_M, computeRefractionFactor(k)),
    Math.max(altitudeM, 1e-3),
  );
  const deg = (rad: number) => (rad * 180) / Math.PI;
  return {
    distance: refracted.horizSurfDist,
    geometric: deg(geometric.horizDropAnglFromEyeLvl),
    refracted: deg(refracted.horizDropAnglFromEyeLvl),
    k,
  };
}

export { RHO0 };

/**
 * Cuánto de atardecer hay (0..1) según la altura del Sol en grados: empieza a
 * 12°, es pleno con el Sol en el horizonte y se apaga a -10° (crepúsculo náutico).
 */
export function twilight(sunElevation: number): number {
  const t = sunElevation >= 0 ? 1 - sunElevation / 12 : 1 + sunElevation / 10;
  const x = Math.min(Math.max(t, 0), 1);
  return x * x * (3 - 2 * x);
}
