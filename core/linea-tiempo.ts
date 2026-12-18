/**
 * linea-tiempo.ts — las ventanas del deslizador de tiempo.
 *
 * Cada vista enseña un tramo de calendario (UTC) con su paso y sus
 * particiones: la hora en minutos, el día en horas, la semana y la lunación en
 * días y el año en meses. Todo en días de simulación, sin DOM.
 */

import { desdePartes, DIAS_UNIX_HASTA_CERO, partes, posMod } from "./fechas";

export const VISTAS = ["hora", "dia", "semana", "luna", "anio"] as const;
export type Vista = (typeof VISTAS)[number];

const MINUTO = 1 / 1440;
const HORA = 1 / 24;
/** JD de la medianoche que abre el día cero de la simulación. */
const JD_CERO = 2440587.5 + DIAS_UNIX_HASTA_CERO;

export interface Marca {
  /** Días desde el inicio de la ventana. */
  en: number;
  /** Las mayores llevan línea larga; las que tienen rótulo, texto. */
  mayor: boolean;
  rotulo?: string;
}

export interface Ventana {
  inicio: number;
  duracion: number;
  /** Paso del deslizador, en días. */
  paso: number;
  marcas: Marca[];
}

/**
 * Luna nueva de la lunación `k` (k = 0 en enero de 2000), en días de
 * simulación. Meeus, cap. 49, con los términos mayores: error de pocos minutos.
 */
export function lunaNueva(k: number): number {
  const rad = Math.PI / 180;
  const t = k / 1236.85;
  const e = 1 - 0.002516 * t;
  const m = (2.5534 + 29.1053567 * k) * rad;
  const n = (201.5643 + 385.81693528 * k) * rad;
  const f = (160.7108 + 390.67050284 * k) * rad;
  const jde =
    2451550.09766 +
    29.530588861 * k +
    0.00015437 * t * t -
    0.4072 * Math.sin(n) +
    0.17241 * e * Math.sin(m) +
    0.01608 * Math.sin(2 * n) +
    0.01039 * Math.sin(2 * f) +
    0.00739 * e * Math.sin(n - m) -
    0.00514 * e * Math.sin(n + m) +
    0.00208 * e * e * Math.sin(2 * m) -
    0.00111 * Math.sin(n - 2 * f);
  return jde - JD_CERO;
}

/** Índice de la lunación en la que cae `dias`. */
export function lunacion(dias: number): number {
  let k = Math.floor((dias + JD_CERO - 2451550.09766) / 29.530588861);
  // La media se separa de la verdadera menos de un día: como mucho un ajuste.
  if (lunaNueva(k) > dias + MINUTO / 2) k -= 1;
  else if (lunaNueva(k + 1) <= dias + MINUTO / 2) k += 1;
  return k;
}

const dos = (n: number) => String(n).padStart(2, "0");

export interface Rotulos {
  /** Nombre corto del mes (1-12) y del día de la semana (0 = lunes). */
  mes(mes: number): string;
  diaSemana(dia: number): string;
}

/** La ventana de la vista que contiene `dias`. */
export function ventana(vista: Vista, dias: number, rotulos: Rotulos): Ventana {
  // Las fechas tienen resolución de un minuto: sin este margen, 10:00 caería en las 09.
  const ahora = dias + MINUTO / 2;
  const marcas: Marca[] = [];
  if (vista === "hora") {
    const inicio = Math.floor(ahora / HORA) * HORA;
    const { hour } = partes(inicio);
    for (let i = 0; i <= 60; i += 1) {
      const mayor = i % 10 === 0;
      marcas.push({ en: i * MINUTO, mayor, ...(mayor && i < 60 ? { rotulo: `${dos(hour)}:${dos(i)}` } : {}) });
    }
    return { inicio, duracion: HORA, paso: MINUTO, marcas };
  }
  if (vista === "dia") {
    for (let i = 0; i <= 24; i += 1) {
      marcas.push({ en: i * HORA, mayor: i % 3 === 0, ...(i % 3 === 0 && i < 24 ? { rotulo: `${dos(i)}h` } : {}) });
    }
    return { inicio: Math.floor(ahora), duracion: 1, paso: 15 * MINUTO, marcas };
  }
  if (vista === "semana") {
    // El día cero (1.1.2017) fue domingo; las semanas empiezan en lunes.
    const inicio = Math.floor(ahora) - posMod(Math.floor(ahora) + 6, 7);
    for (let i = 0; i <= 7; i += 1) {
      marcas.push({ en: i, mayor: true });
      if (i < 7) {
        marcas.push({ en: i + 0.5, mayor: false, rotulo: `${rotulos.diaSemana(i)} ${partes(inicio + i).day}` });
      }
    }
    return { inicio, duracion: 7, paso: HORA, marcas };
  }
  if (vista === "luna") {
    const k = lunacion(dias);
    const inicio = lunaNueva(k);
    const duracion = lunaNueva(k + 1) - inicio;
    for (let i = 0; i < duracion; i += 1) marcas.push({ en: i, mayor: false });
    ["●", "◐", "○", "◑"].forEach((fase, i) => marcas.push({ en: (duracion * i) / 4, mayor: true, rotulo: fase }));
    return { inicio, duracion, paso: 6 * HORA, marcas };
  }
  const { year } = partes(ahora);
  const inicio = desdePartes(year, 1, 1, 0, 0);
  const duracion = desdePartes(year + 1, 1, 1, 0, 0) - inicio;
  for (let m = 1; m <= 13; m += 1) {
    const en = desdePartes(year, m, 1, 0, 0) - inicio;
    marcas.push({ en, mayor: true });
    if (m <= 12) marcas.push({ en: en + 15, mayor: false, rotulo: rotulos.mes(m) });
  }
  return { inicio, duracion, paso: 1, marcas };
}

/**
 * Nueva fecha al poner el deslizador en `paso` pasos desde el inicio. Se
 * conserva lo que es más fino que el paso: en la vista de año, la hora del día.
 */
export function fechaEnPaso(v: Ventana, dias: number, paso: number): number {
  const resto = posMod(dias - v.inicio + MINUTO / 2, v.paso) - MINUTO / 2;
  const nueva = v.inicio + paso * v.paso + resto;
  return Math.min(Math.max(nueva, v.inicio), v.inicio + v.duracion - MINUTO);
}

/** La misma posición en la ventana anterior (−1) o siguiente (+1). */
export function desplazar(vista: Vista, dias: number, sentido: 1 | -1): number {
  if (vista === "hora") return dias + sentido * HORA;
  if (vista === "dia") return dias + sentido;
  if (vista === "semana") return dias + sentido * 7;
  if (vista === "luna") {
    const k = lunacion(dias);
    const edad = dias - lunaNueva(k);
    const largo = lunaNueva(k + sentido + 1) - lunaNueva(k + sentido);
    return lunaNueva(k + sentido) + Math.min(edad, largo - MINUTO);
  }
  const p = partes(dias);
  // El 29 de febrero cae en el 28 los años que no lo tienen.
  const dia = p.month === 2 && p.day === 29 ? 28 : p.day;
  return desdePartes(p.year + sentido, p.month, dia, p.hour, p.minute);
}
