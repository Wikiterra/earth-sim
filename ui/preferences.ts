/**
 * preferences.ts — unidades y escala de temperatura elegidas, guardadas en el
 * navegador. No son estado de la simulación: el estado sigue en SI.
 */

import { setThousands, THOUSANDS, type Thousands } from "../core/coords";
import { TEMPERATURE_SCALES, SYSTEMS, type TemperatureScale, type UnitSystem } from "../core/units";

export interface Preferences {
  readonly units: UnitSystem;
  readonly temperature: TemperatureScale;
  setUnits(value: UnitSystem): void;
  setTemperature(value: TemperatureScale): void;
  readonly thousands: Thousands;
  setThousands(value: Thousands): void;
}

const UNITS_KEY = "earthsim:units";
const TEMPERATURE_KEY = "earthsim:temperature";
const THOUSANDS_KEY = "earthsim:thousands";

function read<T extends string>(key: string, valid: readonly T[], fallbackValue: T): T {
  try {
    const value = localStorage.getItem(key) as T | null;
    return value !== null && valid.includes(value) ? value : fallbackValue;
  } catch {
    return fallbackValue;
  }
}

function write(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* sin almacenamiento: solo dura la visita */
  }
}

/** `onToggle` repinta la interfaz. */
export function createPreferences(onToggle: () => void): Preferences {
  let units = read<UnitSystem>(UNITS_KEY, SYSTEMS, "metric");
  let temperature = read<TemperatureScale>(TEMPERATURE_KEY, TEMPERATURE_SCALES, "C");
  let thousands = read<Thousands>(THOUSANDS_KEY, THOUSANDS, "comma");
  setThousands(thousands);
  return {
    get thousands() {
      return thousands;
    },
    setThousands(value) {
      thousands = value;
      setThousands(value);
      write(THOUSANDS_KEY, value);
      onToggle();
    },
    get units() {
      return units;
    },
    get temperature() {
      return temperature;
    },
    setUnits(value) {
      units = value;
      write(UNITS_KEY, value);
      onToggle();
    },
    setTemperature(value) {
      temperature = value;
      write(TEMPERATURE_KEY, value);
      onToggle();
    },
  };
}
