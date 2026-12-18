/**
 * units.ts — métrico o imperial y K, °C o °F.
 *
 * El estado y la física van siempre en SI (metros y kelvin); aquí solo se
 * convierte lo que se enseña y lo que se teclea.
 */

import { formatNumber } from "./coords";

export const SYSTEMS = ["metric", "imperial"] as const;
export type UnitSystem = (typeof SYSTEMS)[number];
export const TEMPERATURE_SCALES = ["K", "C", "F"] as const;
export type TemperatureScale = (typeof TEMPERATURE_SCALES)[number];

export const M_PER_FOOT = 0.3048;
export const M_PER_MILE = 1609.344;

export function fromKelvin(kelvin: number, scaleName: TemperatureScale): number {
  if (scaleName === "C") return kelvin - 273.15;
  if (scaleName === "F") return (kelvin - 273.15) * 1.8 + 32;
  return kelvin;
}

export function formatTemperature(kelvin: number, scaleName: TemperatureScale): string {
  return `${fromKelvin(kelvin, scaleName).toFixed(1)} ${scaleName === "K" ? "K" : `°${scaleName}`}`;
}

/** Altura de un objeto o del ojo: m (o km) en métrico, pies en imperial. */
export function formatHeight(meters: number, system: UnitSystem): string {
  if (system === "imperial") {
    const feet = meters / M_PER_FOOT;
    return `${formatNumber(feet, Math.abs(feet) < 100 ? 1 : 0)} ft`;
  }
  if (Math.abs(meters) >= 1000) return `${formatNumber(meters / 1000, 2)} km`;
  return `${formatNumber(meters, Math.abs(meters) < 100 ? 1 : 0)} m`;
}

/** Longitud medida sobre el terreno: de m/km o de ft/mi según su tamaño. */
export function formatDistance(meters: number, system: UnitSystem): string {
  if (system === "imperial") {
    if (Math.abs(meters) >= M_PER_MILE) return `${formatNumber(meters / M_PER_MILE, 2)} mi`;
    return `${formatNumber(meters / M_PER_FOOT, 2)} ft`;
  }
  if (Math.abs(meters) >= 1000) return `${formatNumber(meters / 1000, 2)} km`;
  return `${formatNumber(meters, 2)} m`;
}

/** Cifra redonda en km o mi (tamaños del domo, radios). */
export function formatKilometers(km: number, system: UnitSystem): string {
  return system === "imperial" ? `${formatNumber((km * 1000) / M_PER_MILE)} mi` : `${formatNumber(km)} km`;
}

/** Unidades de los campos que se teclean: distancia larga y altura. */
export function distanceField(system: UnitSystem): { unit: string; meters: number } {
  return system === "imperial" ? { unit: "mi", meters: M_PER_MILE } : { unit: "km", meters: 1000 };
}

export function heightField(system: UnitSystem): { unit: string; meters: number } {
  return system === "imperial" ? { unit: "ft", meters: M_PER_FOOT } : { unit: "m", meters: 1 };
}
