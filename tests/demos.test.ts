// Demos: el motor de línea de tiempo y los datos, con los mismos casos que la
// suite de Godot (`_test_demo_timeline`, `_test_demo_data`, `_test_demo_text`).

import { readFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { pointerIndex, DemoTimeline, type DemoNode } from "../core/demos";
import { parseCsv, textTable } from "../ui/i18n";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel: string) => readFile(join(ROOT, rel), "utf8");

const linear = (ref: string, end: number, durationMs: number, delayMs = 0): DemoNode => ({
  ValueRef: ref,
  EndValue: end,
  TimeSpan: durationMs,
  Delay: delayMs,
  Sweep: "linear",
});

describe("línea de tiempo de las demos", () => {
  it("interpola lineal: a 0,5 s vale 5 y al final exactamente 10", () => {
    const v: Record<string, unknown> = { x: 0 };
    const timeline = new DemoTimeline({ Mode: "serial", TaskList: [linear("x", 10, 1000)] }, v);
    for (let i = 0; i < 500; i += 1) timeline.step(0.001);
    expect(Math.abs(Number(v.x) - 5)).toBeLessThan(0.02);
    for (let i = 0; i < 600; i += 1) timeline.step(0.001);
    expect(Number(v.x)).toBeCloseTo(10, 9);
  });

  it("el coseno pasa por el mismo medio pero más despacio al principio", () => {
    const v: Record<string, unknown> = { x: 0 };
    const timeline = new DemoTimeline(
      { Mode: "serial", TaskList: [{ ValueRef: "x", EndValue: 10, TimeSpan: 1000, Sweep: "cosine" }] },
      v,
    );
    for (let i = 0; i < 250; i += 1) timeline.step(0.001);
    expect(Math.abs(Number(v.x) - 10 * (0.5 - 0.5 * Math.cos(Math.PI * 0.25)))).toBeLessThan(0.01);
  });

  it("el retardo no toca nada y luego arranca desde el valor actual", () => {
    const v: Record<string, unknown> = { x: 2 };
    const timeline = new DemoTimeline({ Mode: "serial", TaskList: [linear("x", 12, 1000, 1000)] }, v);
    for (let i = 0; i < 900; i += 1) timeline.step(0.001);
    expect(v.x).toBe(2);
    for (let i = 0; i < 1200; i += 1) timeline.step(0.001);
    expect(Number(v.x)).toBeCloseTo(12, 9);
  });

  it("en serie la segunda tarea arranca donde acabó la primera", () => {
    const v: Record<string, unknown> = { x: 0 };
    const timeline = new DemoTimeline(
      { Mode: "serial", TaskList: [linear("x", 4, 1000), linear("x", 10, 1000)] },
      v,
    );
    for (let i = 0; i < 1000; i += 1) timeline.step(0.001);
    expect(Number(v.x)).toBeCloseTo(4, 9);
    for (let i = 0; i < 1000; i += 1) timeline.step(0.001);
    expect(Number(v.x)).toBeCloseTo(10, 9);
  });

  it("en paralelo acaba con la última tarea", () => {
    const v: Record<string, unknown> = { a: 0, b: 0 };
    const timeline = new DemoTimeline(
      {
        Mode: "parallel",
        TaskList: [
          { Mode: "serial", TaskList: [linear("a", 1, 1000)] },
          { Mode: "serial", TaskList: [linear("b", 2, 2000)] },
        ],
      },
      v,
    );
    let complete = false;
    for (let i = 0; i < 3000 && !complete; i += 1) complete = timeline.step(0.001);
    expect(complete).toBe(true);
    expect(Number(v.a)).toBeCloseTo(1, 9);
    expect(Number(v.b)).toBeCloseTo(2, 9);
  });

  it("texto y booleanos se fijan de golpe, sin interpolación", () => {
    const v: Record<string, unknown> = { text: "", layer: true };
    const timeline = new DemoTimeline(
      {
        TaskList: [
          { ValueRef: "texto", EndValue: "hola" },
          { ValueRef: "capa", EndValue: false },
        ],
      },
      v,
    );
    timeline.step(1 / 60);
    expect(v.texto).toBe("hola");
    expect(v.capa).toBe(false);
  });

  it("refs() no repite y reconoce el puntero", () => {
    const tree: DemoNode = {
      TaskList: [{ ValueRef: "a", EndValue: 1 }, { TaskList: [{ ValueRef: "a", EndValue: 2 }] }],
    };
    expect(DemoTimeline.refs(tree)).toEqual(["a"]);
    expect(pointerIndex("PointerFrom[1]")).toEqual({ name: "PointerFrom", index: 1 });
    expect(pointerIndex("DateTime").name).toBe("");
  });
});

describe("datos de las demos", () => {
  it("son seis, en el orden de la web, con un estado más que animaciones", async () => {
    const data = JSON.parse(await read("data/demos.json")) as {
      demos: Array<{ name: string; states: unknown[]; anims: unknown[] }>;
    };
    expect(data.demos).toHaveLength(6);
    expect(data.demos.map((d) => d.name)).toEqual(["Intro", "Eclipses", "Equinox", "DayNight", "Poles", "Stars"]);
    for (const demo of data.demos) expect(demo.states.length, demo.name).toBe(demo.anims.length + 1);
  });

  it("los textos de demo están en los dos idiomas y los estados solo llevan claves", async () => {
    const table = textTable([await read("i18n/demo.csv"), await read("i18n/ui.csv")]);
    const demos = textTable([await read("i18n/demo.csv")]);
    expect(demos.size).toBe(107);
    for (const [key, row] of demos) {
      expect(row.es, key).not.toBe("");
      expect(row.en, key).not.toBe("");
    }

    const data = JSON.parse(await read("data/demos.json")) as {
      demos: Array<{ states: Array<Record<string, unknown>> }>;
    };
    let loose = 0;
    for (const demo of data.demos) {
      for (const state of demo.states) {
        for (const field of ["Description", "PointerText"]) {
          const text = String(state[field] ?? "");
          if (text !== "" && !text.startsWith("demo.")) loose += 1;
        }
      }
    }
    expect(loose).toBe(0);
    expect(table.size).toBeGreaterThan(107);
  });

  it("el CSV se parsea con comas y comillas dentro de los campos", () => {
    const rows = parseCsv('a,"uno, dos","one, two"\nb,"con ""comillas""","with ""quotes"""\n');
    expect(rows).toEqual([
      ["a", "uno, dos", "one, two"],
      ["b", 'con "comillas"', 'with "quotes"'],
    ]);
  });
});
