// Ventanas del deslizador, lunaciones y unidades.

import { describe, expect, it } from "vitest";
import { desdePartes, partes } from "../core/fechas";
import { desplazar, fechaEnPaso, lunacion, lunaNueva, ventana, VISTAS, type Rotulos } from "../core/linea-tiempo";
import { desdeKelvin, textoAltura, textoDistancia, textoTemperatura } from "../core/unidades";

const rotulos: Rotulos = { mes: (m) => `m${m}`, diaSemana: (d) => `d${d}` };

describe("línea de tiempo", () => {
  const fecha = desdePartes(2024, 2, 29, 10, 37);

  it("cada ventana contiene la fecha y el paso cero es su inicio", () => {
    for (const vista of VISTAS) {
      const v = ventana(vista, fecha, rotulos);
      expect(fecha, vista).toBeGreaterThanOrEqual(v.inicio);
      expect(fecha, vista).toBeLessThan(v.inicio + v.duracion);
      for (const m of v.marcas) expect(m.en).toBeLessThanOrEqual(v.duracion + 1e-9);
    }
  });

  it("parte la hora en minutos, el día en horas y el año en meses", () => {
    expect(ventana("hora", fecha, rotulos).marcas).toHaveLength(61);
    expect(ventana("dia", fecha, rotulos).marcas).toHaveLength(25);
    const anio = ventana("anio", fecha, rotulos);
    expect(anio.duracion).toBe(366);
    expect(anio.marcas.flatMap((m) => m.rotulo ?? [])).toHaveLength(12);
  });

  it("una hora en punto pertenece a su hora y la semana empieza en lunes", () => {
    const enPunto = desdePartes(2026, 12, 18, 10, 0);
    expect(partes(ventana("hora", enPunto, rotulos).inicio).hour).toBe(10);
    const lunes = partes(ventana("semana", enPunto, rotulos).inicio);
    // El 18.12.2026 es viernes.
    expect([lunes.month, lunes.day, lunes.hour]).toEqual([12, 14, 0]);
  });

  it("mover el deslizador conserva lo más fino que el paso", () => {
    const anio = ventana("anio", fecha, rotulos);
    expect(partes(fechaEnPaso(anio, fecha, 0))).toMatchObject({ month: 1, day: 1, hour: 10, minute: 37 });
    const hora = ventana("hora", fecha, rotulos);
    expect(partes(fechaEnPaso(hora, fecha, 59))).toMatchObject({ hour: 10, minute: 59 });
  });

  it("‹ y › saltan una ventana entera", () => {
    expect(partes(desplazar("anio", fecha, 1))).toMatchObject({ year: 2025, month: 2, day: 28 });
    expect(partes(desplazar("semana", fecha, -1))).toMatchObject({ month: 2, day: 22 });
    expect(lunacion(desplazar("luna", fecha, 1))).toBe(lunacion(fecha) + 1);
  });

  it("la luna nueva coincide con la de los eclipses de Sol", () => {
    for (const [y, m, d, h, min] of [
      [2017, 8, 21, 18, 30],
      [2024, 4, 8, 18, 21],
      [2026, 8, 12, 17, 37],
    ] as const) {
      const real = desdePartes(y, m, d, h, min);
      const calculada = lunaNueva(lunacion(real + 1));
      expect(Math.abs(calculada - real) * 1440, `${y}-${m}-${d}`).toBeLessThan(15);
    }
  });
});

describe("unidades", () => {
  it("convierte la temperatura", () => {
    expect(desdeKelvin(273.15, "C")).toBeCloseTo(0, 9);
    expect(desdeKelvin(373.15, "F")).toBeCloseTo(212, 9);
    expect(textoTemperatura(288.15, "K")).toBe("288.1 K");
    expect(textoTemperatura(288.15, "C")).toBe("15.0 °C");
  });

  it("escribe alturas y distancias en el sistema elegido", () => {
    expect(textoAltura(1.7, "metrico")).toBe("1.7 m");
    expect(textoAltura(12_000, "metrico")).toBe("12.00 km");
    expect(textoAltura(0.3048, "imperial")).toBe("1.0 ft");
    expect(textoDistancia(1609.344 * 3, "imperial")).toBe("3.00 mi");
    expect(textoDistancia(4700, "metrico")).toBe("4.70 km");
  });
});
