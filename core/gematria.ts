/**
 * gematria.ts — gematría local.
 *
 * Port de `earth-sim-godot/core/gematria.gd`. Los cifrados viven en
 * `data/ciphers.json` (generado por `tools/gen-ciphers.py`), cada uno con su
 * fuente; ninguno viene de gematrinator.com.
 */

export interface Cipher {
  id: string;
  name: string;
  values: Record<string, number>;
  rule: string;
  source: string;
}

export interface GematriaResult {
  total: number;
  words: Array<{ word: string; value: number }>;
}

/** Pares diacrítico → letra base (mayúsculas y minúsculas). */
const FOLDS: Record<string, string> = {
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
export function normalize(text: string): string {
  let output = "";
  for (const ch of text) {
    const folded = FOLDS[ch];
    if (folded) {
      output += folded;
      continue;
    }
    const up = ch.toUpperCase();
    const code = up.codePointAt(0) ?? 0;
    if ((code >= 65 && code <= 90) || up === " ") output += up;
    else if (ch === "\t" || ch === "\n" || ch === "\r") output += " ";
  }
  return output.split(" ").filter(Boolean).join(" ");
}

export function value(text: string, cipher: Cipher): GematriaResult {
  const norm = normalize(text);
  let total = 0;
  const words: Array<{ word: string; value: number }> = [];
  if (norm !== "") {
    for (const word of norm.split(" ")) {
      let v = 0;
      for (const ch of word) v += cipher.values[ch] ?? 0;
      words.push({ word: word, value: v });
      total += v;
    }
  }
  return { total, words };
}

/** Un resultado por cifrado, en el orden de `data/ciphers.json`. */
export function allValues(text: string, ciphers: Cipher[]): Array<GematriaResult & { id: string; name: string }> {
  return ciphers.map((c) => ({ ...value(text, c), id: c.id, name: c.name }));
}
