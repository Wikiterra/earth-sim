// Demos: el motor de línea de tiempo y los datos, con los mismos casos que la
// suite de Godot (`_test_demo_timeline`, `_test_demo_data`, `_test_demo_text`).

import { readFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { indicePuntero, LineaDemo, type NodoDemo } from "../core/demos";
import { parseCsv, tablaTextos } from "../ui/textos";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const leer = (rel: string) => readFile(join(ROOT, rel), "utf8");

const lineal = (ref: string, fin: number, duracionMs: number, retardoMs = 0): NodoDemo => ({
  ValueRef: ref,
  EndValue: fin,
  TimeSpan: duracionMs,
  Delay: retardoMs,
  Sweep: "linear",
});

describe("línea de tiempo de las demos", () => {
  it("interpola lineal: a 0,5 s vale 5 y al final exactamente 10", () => {
    const v: Record<string, unknown> = { x: 0 };
    const linea = new LineaDemo({ Mode: "serial", TaskList: [lineal("x", 10, 1000)] }, v);
    for (let i = 0; i < 500; i += 1) linea.step(0.001);
    expect(Math.abs(Number(v.x) - 5)).toBeLessThan(0.02);
    for (let i = 0; i < 600; i += 1) linea.step(0.001);
    expect(Number(v.x)).toBeCloseTo(10, 9);
  });

  it("el coseno pasa por el mismo medio pero más despacio al principio", () => {
    const v: Record<string, unknown> = { x: 0 };
    const linea = new LineaDemo(
      { Mode: "serial", TaskList: [{ ValueRef: "x", EndValue: 10, TimeSpan: 1000, Sweep: "cosine" }] },
      v,
    );
    for (let i = 0; i < 250; i += 1) linea.step(0.001);
    expect(Math.abs(Number(v.x) - 10 * (0.5 - 0.5 * Math.cos(Math.PI * 0.25)))).toBeLessThan(0.01);
  });

  it("el retardo no toca nada y luego arranca desde el valor actual", () => {
    const v: Record<string, unknown> = { x: 2 };
    const linea = new LineaDemo({ Mode: "serial", TaskList: [lineal("x", 12, 1000, 1000)] }, v);
    for (let i = 0; i < 900; i += 1) linea.step(0.001);
    expect(v.x).toBe(2);
    for (let i = 0; i < 1200; i += 1) linea.step(0.001);
    expect(Number(v.x)).toBeCloseTo(12, 9);
  });

  it("en serie la segunda tarea arranca donde acabó la primera", () => {
    const v: Record<string, unknown> = { x: 0 };
    const linea = new LineaDemo(
      { Mode: "serial", TaskList: [lineal("x", 4, 1000), lineal("x", 10, 1000)] },
      v,
    );
    for (let i = 0; i < 1000; i += 1) linea.step(0.001);
    expect(Number(v.x)).toBeCloseTo(4, 9);
    for (let i = 0; i < 1000; i += 1) linea.step(0.001);
    expect(Number(v.x)).toBeCloseTo(10, 9);
  });

  it("en paralelo acaba con la última tarea", () => {
    const v: Record<string, unknown> = { a: 0, b: 0 };
    const linea = new LineaDemo(
      {
        Mode: "parallel",
        TaskList: [
          { Mode: "serial", TaskList: [lineal("a", 1, 1000)] },
          { Mode: "serial", TaskList: [lineal("b", 2, 2000)] },
        ],
      },
      v,
    );
    let terminado = false;
    for (let i = 0; i < 3000 && !terminado; i += 1) terminado = linea.step(0.001);
    expect(terminado).toBe(true);
    expect(Number(v.a)).toBeCloseTo(1, 9);
    expect(Number(v.b)).toBeCloseTo(2, 9);
  });

  it("texto y booleanos se fijan de golpe, sin interpolación", () => {
    const v: Record<string, unknown> = { texto: "", capa: true };
    const linea = new LineaDemo(
      {
        TaskList: [
          { ValueRef: "texto", EndValue: "hola" },
          { ValueRef: "capa", EndValue: false },
        ],
      },
      v,
    );
    linea.step(1 / 60);
    expect(v.texto).toBe("hola");
    expect(v.capa).toBe(false);
  });

  it("refs() no repite y reconoce el puntero", () => {
    const arbol: NodoDemo = {
      TaskList: [{ ValueRef: "a", EndValue: 1 }, { TaskList: [{ ValueRef: "a", EndValue: 2 }] }],
    };
    expect(LineaDemo.refs(arbol)).toEqual(["a"]);
    expect(indicePuntero("PointerFrom[1]")).toEqual({ name: "PointerFrom", index: 1 });
    expect(indicePuntero("DateTime").name).toBe("");
  });
});

describe("datos de las demos", () => {
  it("son seis, en el orden de la web, con un estado más que animaciones", async () => {
    const datos = JSON.parse(await leer("data/demos.json")) as {
      demos: Array<{ name: string; states: unknown[]; anims: unknown[] }>;
    };
    expect(datos.demos).toHaveLength(6);
    expect(datos.demos.map((d) => d.name)).toEqual(["Intro", "Eclipses", "Equinox", "DayNight", "Poles", "Stars"]);
    for (const demo of datos.demos) expect(demo.states.length, demo.name).toBe(demo.anims.length + 1);
  });

  it("los textos de demo están en los dos idiomas y los estados solo llevan claves", async () => {
    const tabla = tablaTextos([await leer("i18n/demo.csv"), await leer("i18n/ui.csv")]);
    const demos = tablaTextos([await leer("i18n/demo.csv")]);
    expect(demos.size).toBe(107);
    for (const [clave, fila] of demos) {
      expect(fila.es, clave).not.toBe("");
      expect(fila.en, clave).not.toBe("");
    }

    const datos = JSON.parse(await leer("data/demos.json")) as {
      demos: Array<{ states: Array<Record<string, unknown>> }>;
    };
    let sueltos = 0;
    for (const demo of datos.demos) {
      for (const estado of demo.states) {
        for (const campo of ["Description", "PointerText"]) {
          const texto = String(estado[campo] ?? "");
          if (texto !== "" && !texto.startsWith("demo.")) sueltos += 1;
        }
      }
    }
    expect(sueltos).toBe(0);
    expect(tabla.size).toBeGreaterThan(107);
  });

  it("el CSV se parsea con comas y comillas dentro de los campos", () => {
    const filas = parseCsv('a,"uno, dos","one, two"\nb,"con ""comillas""","with ""quotes"""\n');
    expect(filas).toEqual([
      ["a", "uno, dos", "one, two"],
      ["b", 'con "comillas"', 'with "quotes"'],
    ]);
  });
});
