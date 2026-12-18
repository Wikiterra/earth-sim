/**
 * unidades.ts — métrico o imperial y K, °C o °F.
 *
 * El estado y la física van siempre en SI (metros y kelvin); aquí solo se
 * convierte lo que se enseña y lo que se teclea.
 */

export const SISTEMAS = ["metrico", "imperial"] as const;
export type Sistema = (typeof SISTEMAS)[number];
export const ESCALAS_TEMPERATURA = ["K", "C", "F"] as const;
export type EscalaTemperatura = (typeof ESCALAS_TEMPERATURA)[number];

export const M_POR_PIE = 0.3048;
export const M_POR_MILLA = 1609.344;

export function desdeKelvin(kelvin: number, escala: EscalaTemperatura): number {
  if (escala === "C") return kelvin - 273.15;
  if (escala === "F") return (kelvin - 273.15) * 1.8 + 32;
  return kelvin;
}

export function textoTemperatura(kelvin: number, escala: EscalaTemperatura): string {
  return `${desdeKelvin(kelvin, escala).toFixed(1)} ${escala === "K" ? "K" : `°${escala}`}`;
}

/** Altura de un objeto o del ojo: m (o km) en métrico, pies en imperial. */
export function textoAltura(metros: number, sistema: Sistema): string {
  if (sistema === "imperial") {
    const pies = metros / M_POR_PIE;
    return `${pies.toFixed(Math.abs(pies) < 100 ? 1 : 0)} ft`;
  }
  if (Math.abs(metros) >= 1000) return `${(metros / 1000).toFixed(2)} km`;
  return `${metros.toFixed(Math.abs(metros) < 100 ? 1 : 0)} m`;
}

/** Longitud medida sobre el terreno: de m/km o de ft/mi según su tamaño. */
export function textoDistancia(metros: number, sistema: Sistema): string {
  if (sistema === "imperial") {
    if (Math.abs(metros) >= M_POR_MILLA) return `${(metros / M_POR_MILLA).toFixed(2)} mi`;
    return `${(metros / M_POR_PIE).toFixed(2)} ft`;
  }
  if (Math.abs(metros) >= 1000) return `${(metros / 1000).toFixed(2)} km`;
  return `${metros.toFixed(2)} m`;
}

/** Cifra redonda en km o mi (tamaños del domo, radios). */
export function textoKilometros(km: number, sistema: Sistema): string {
  return sistema === "imperial" ? `${((km * 1000) / M_POR_MILLA).toFixed(0)} mi` : `${km.toFixed(0)} km`;
}

/** Unidades de los campos que se teclean: distancia larga y altura. */
export function campoDistancia(sistema: Sistema): { unidad: string; metros: number } {
  return sistema === "imperial" ? { unidad: "mi", metros: M_POR_MILLA } : { unidad: "km", metros: 1000 };
}

export function campoAltura(sistema: Sistema): { unidad: string; metros: number } {
  return sistema === "imperial" ? { unidad: "ft", metros: M_POR_PIE } : { unidad: "m", metros: 1 };
}
