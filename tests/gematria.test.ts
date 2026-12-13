// Gematría contra el oráculo (51 filas, 17 cifrados) y normalización de texto.

import { readFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { normalizar, todosLosValores, valor, type Cifrado } from "../core/gematria";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const json = async (rel: string) => JSON.parse(await readFile(join(ROOT, rel), "utf8"));

describe("gematría", () => {
  it("reproduce las 51 filas del oráculo con sus 17 cifrados", async () => {
    const cifrados = (await json("data/ciphers.json")) as Cifrado[];
    const ref = (await json("tests/golden/gematria_ref.json")) as Array<{ cipher: string; text: string; total: number }>;
    expect(cifrados).toHaveLength(17);
    expect(ref).toHaveLength(51);

    for (const fila of ref) {
      const cifrado = cifrados.find((c) => c.id === fila.cipher);
      expect(cifrado, fila.cipher).toBeDefined();
      if (!cifrado) continue;
      expect(valor(fila.text, cifrado).total, `${fila.cipher} ${fila.text}`).toBe(fila.total);
    }
  });

  it("normaliza acentos, eñes y ligaduras como Godot", () => {
    expect(normalizar("Ñandú")).toBe("NANDU");
    expect(normalizar("Łódź")).toBe("LODZ");
    expect(normalizar("Øre")).toBe("ORE");
    expect(normalizar("  dos   espacios  ")).toBe("DOS ESPACIOS");
    expect(normalizar("Æsir ßeta")).toBe("AESIR SSETA");
    expect(normalizar("¡Hola, mundo! 123")).toBe("HOLA MUNDO");
  });

  it("devuelve palabra a palabra y suma el total", async () => {
    const cifrados = (await json("data/ciphers.json")) as Cifrado[];
    const ingles = cifrados.find((c) => c.id === "english_ordinal");
    expect(ingles).toBeDefined();
    if (!ingles) return;
    const r = valor("Wiki Terra", ingles);
    expect(r.words).toEqual([
      { word: "WIKI", value: 23 + 9 + 11 + 9 },
      { word: "TERRA", value: 20 + 5 + 18 + 18 + 1 },
    ]);
    expect(r.total).toBe(114);
  });

  it("un texto sin letras vale 0 en todos los cifrados", async () => {
    const cifrados = (await json("data/ciphers.json")) as Cifrado[];
    for (const r of todosLosValores("!!! 123", cifrados)) expect(r.total).toBe(0);
  });
});
