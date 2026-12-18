// Gematría contra el oráculo (51 filas, 17 cifrados) y normalización de texto.

import { readFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { normalize, allValues, value, type Cipher } from "../core/gematria";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const json = async (rel: string) => JSON.parse(await readFile(join(ROOT, rel), "utf8"));

describe("gematría", () => {
  it("reproduce las 51 filas del oráculo con sus 17 cifrados", async () => {
    const ciphers = (await json("data/ciphers.json")) as Cipher[];
    const ref = (await json("tests/golden/gematria_ref.json")) as Array<{ cipher: string; text: string; total: number }>;
    expect(ciphers).toHaveLength(17);
    expect(ref).toHaveLength(51);

    for (const row of ref) {
      const cipher = ciphers.find((c) => c.id === row.cipher);
      expect(cipher, row.cipher).toBeDefined();
      if (!cipher) continue;
      expect(value(row.text, cipher).total, `${row.cipher} ${row.text}`).toBe(row.total);
    }
  });

  it("normaliza acentos, eñes y ligaduras como Godot", () => {
    expect(normalize("Ñandú")).toBe("NANDU");
    expect(normalize("Łódź")).toBe("LODZ");
    expect(normalize("Øre")).toBe("ORE");
    expect(normalize("  dos   espacios  ")).toBe("DOS ESPACIOS");
    expect(normalize("Æsir ßeta")).toBe("AESIR SSETA");
    expect(normalize("¡Hola, mundo! 123")).toBe("HOLA MUNDO");
  });

  it("devuelve palabra a palabra y suma el total", async () => {
    const ciphers = (await json("data/ciphers.json")) as Cipher[];
    const english = ciphers.find((c) => c.id === "english_ordinal");
    expect(english).toBeDefined();
    if (!english) return;
    const r = value("Wiki Terra", english);
    expect(r.words).toEqual([
      { word: "WIKI", value: 23 + 9 + 11 + 9 },
      { word: "TERRA", value: 20 + 5 + 18 + 18 + 1 },
    ]);
    expect(r.total).toBe(114);
  });

  it("un texto sin letras vale 0 en todos los cifrados", async () => {
    const ciphers = (await json("data/ciphers.json")) as Cipher[];
    for (const r of allValues("!!! 123", ciphers)) expect(r.total).toBe(0);
  });
});
