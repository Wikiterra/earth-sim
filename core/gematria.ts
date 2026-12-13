/**
 * gematria.ts — gematría local.
 *
 * Port de `earth-sim-godot/core/gematria.gd`. Los cifrados viven en
 * `data/ciphers.json` (generado por `tools/gen-ciphers.py`), cada uno con su
 * fuente; ninguno viene de gematrinator.com.
 */

export interface Cifrado {
  id: string;
  name: string;
  values: Record<string, number>;
  rule: string;
  source: string;
}

export interface ResultadoGematria {
  total: number;
  words: Array<{ word: string; value: number }>;
}

/** Pares diacrítico → letra base (mayúsculas y minúsculas). */
const PLIEGUES: Record<string, string> = {
  À: "A", Á: "A", Â: "A", Ã: "A", Ä: "A", Å: "A", Ā: "A", Ă: "A", Ą: "A",
  à: "A", á: "A", â: "A", ã: "A", ä: "A", å: "A", ā: "A", ă: "A", ą: "A",
  Ç: "C", Ć: "C", Ĉ: "C", Ċ: "C", Č: "C", ç: "C", ć: "C", ĉ: "C", ċ: "C", č: "C",
  Ď: "D", Đ: "D", ď: "D", đ: "D", Ð: "D", ð: "D",
  È: "E", É: "E", Ê: "E", Ë: "E", Ē: "E", Ĕ: "E", Ė: "E", Ę: "E", Ě: "E",
  è: "E", é: "E", ê: "E", ë: "E", ē: "E", ĕ: "E", ė: "E", ę: "E", ě: "E",
  Ĝ: "G", Ğ: "G", Ġ: "G", Ģ: "G", ĝ: "G", ğ: "G", ġ: "G", ģ: "G",
  Ĥ: "H", Ħ: "H", ĥ: "H", ħ: "H",
  Ì: "I", Í: "I", Î: "I", Ï: "I", Ĩ: "I", Ī: "I", Ĭ: "I", Į: "I", İ: "I",
  ì: "I", í: "I", î: "I", ï: "I", ĩ: "I", ī: "I", ĭ: "I", į: "I", ı: "I",
  Ĵ: "J", ĵ: "J", Ķ: "K", ķ: "K",
  Ĺ: "L", Ļ: "L", Ľ: "L", Ŀ: "L", Ł: "L", ĺ: "L", ļ: "L", ľ: "L", ŀ: "L", ł: "L",
  Ñ: "N", Ń: "N", Ņ: "N", Ň: "N", ñ: "N", ń: "N", ņ: "N", ň: "N",
  Ò: "O", Ó: "O", Ô: "O", Õ: "O", Ö: "O", Ø: "O", Ō: "O", Ŏ: "O", Ő: "O",
  ò: "O", ó: "O", ô: "O", õ: "O", ö: "O", ø: "O", ō: "O", ŏ: "O", ő: "O",
  Ŕ: "R", Ŗ: "R", Ř: "R", ŕ: "R", ŗ: "R", ř: "R",
  Ś: "S", Ŝ: "S", Ş: "S", Š: "S", ś: "S", ŝ: "S", ş: "S", š: "S",
  Ţ: "T", Ť: "T", Ŧ: "T", ţ: "T", ť: "T", ŧ: "T",
  Ù: "U", Ú: "U", Û: "U", Ü: "U", Ũ: "U", Ū: "U", Ŭ: "U", Ů: "U", Ű: "U", Ų: "U",
  ù: "U", ú: "U", û: "U", ü: "U", ũ: "U", ū: "U", ŭ: "U", ů: "U", ű: "U", ų: "U",
  Ŵ: "W", ŵ: "W", Ý: "Y", Ŷ: "Y", Ÿ: "Y", ý: "Y", ÿ: "Y", ŷ: "Y",
  Ź: "Z", Ż: "Z", Ž: "Z", ź: "Z", ż: "Z", ž: "Z",
  Æ: "AE", æ: "AE", Ǽ: "AE", ǽ: "AE", Œ: "OE", œ: "OE", ß: "SS", Þ: "TH", þ: "TH",
};

/** Mayúsculas, sin diacríticos; solo A-Z y espacios simples. */
export function normalizar(texto: string): string {
  let salida = "";
  for (const ch of texto) {
    const plegado = PLIEGUES[ch];
    if (plegado) {
      salida += plegado;
      continue;
    }
    const arriba = ch.toUpperCase();
    const codigo = arriba.codePointAt(0) ?? 0;
    if ((codigo >= 65 && codigo <= 90) || arriba === " ") salida += arriba;
    else if (ch === "\t" || ch === "\n" || ch === "\r") salida += " ";
  }
  return salida.split(" ").filter(Boolean).join(" ");
}

export function valor(texto: string, cifrado: Cifrado): ResultadoGematria {
  const norm = normalizar(texto);
  let total = 0;
  const words: Array<{ word: string; value: number }> = [];
  if (norm !== "") {
    for (const palabra of norm.split(" ")) {
      let v = 0;
      for (const ch of palabra) v += cifrado.values[ch] ?? 0;
      words.push({ word: palabra, value: v });
      total += v;
    }
  }
  return { total, words };
}

/** Un resultado por cifrado, en el orden de `data/ciphers.json`. */
export function todosLosValores(texto: string, cifrados: Cifrado[]): Array<ResultadoGematria & { id: string; name: string }> {
  return cifrados.map((c) => ({ ...valor(texto, c), id: c.id, name: c.name }));
}
