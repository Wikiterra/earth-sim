// =============================================================================
// constants.ts — constantes compartidas y ayudantes de trigonometría.
//
// Port de `earth-sim-jsgraph/packages/jsgraph-vendor/src/core/constants.ts`
// (mismos valores y nombres). En este repo es ESM puro: se quitó el
// `Object.assign(globalThis, …)` que la web necesitaba para sus paneles legacy.
//
// Físicas:
//   SENSOR_DIAGONAL_35MM — diagonal de un sensor de 35 mm (43,2 mm).
//   REFR_COEFF_CONST     — 503 K/mb, de la fórmula de Edlén.
//   STD_TEMP_GRADIENT    — 0,0343 K/m, gradiente estándar ICAO.
//   KELVIN_OFFSET        — 273,15, Celsius a Kelvin.
// =============================================================================

export const DefaultDigits = 2;
export const DeviceRatio_Off = 1.5;
export const PI90 = Math.PI / 2;

// —— Physical & optical constants ——
export const SENSOR_DIAGONAL_35MM = 43.2;   // mm
export const REFR_COEFF_CONST = 503;        // K/mb — Edlén formula constant
export const STD_TEMP_GRADIENT = 0.0343;    // K/m  — standard lapse rate
export const KELVIN_OFFSET = 273.15;        // °C → K

// —— Clamp limits ——
export const FOCAL_LENGTH_MIN = 21;         // mm
export const FOCAL_LENGTH_MAX = 10000;      // mm
export const VIEW_ANGLE_MIN = 0.1;          // °
export const VIEW_ANGLE_MAX = 160;          // °
export const TILT_MIN = -85;                // °
export const TILT_MAX = 45;                 // °
export const PAN_MIN = -180;                // °
export const PAN_MAX = 180;                 // °
export const HEIGHT_MIN = 0.001;            // m
export const HEIGHT_MAX = 1e9;              // m
export const EARTH_RADIUS_MIN = 100000;     // m

// —— Object / target clamp limits ——
export const OBJ_SIZE_MIN = 0.001;          // m
export const OBJ_SIZE_MAX = 1e9;            // m
export const OBJ_DELTA_DIST_MIN = 0.001;    // m

// —— Refraction / atmosphere clamp limits ——
export const TEMP_K_MIN = 3;                // K
export const TEMP_K_MAX = 10000;            // K
export const PRESSURE_MIN_MBAR = 0.001;     // mbar
export const PRESSURE_MAX_MBAR = 10000;     // mbar

export function toRad(a: number): number {
  return (a * Math.PI) / 180;
}

export function toDeg(a: number): number {
  return (a * 180) / Math.PI;
}
