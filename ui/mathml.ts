/**
 * mathml.ts — las pocas fórmulas de la app en MathML nativo: el navegador las
 * compone sin librería ni fuentes añadidas.
 */

const NS = "http://www.w3.org/1998/Math/MathML";

export type Term = string | MathMLElement;

function element(tag: string, children: Term[]): MathMLElement {
  const e = document.createElementNS(NS, tag) as MathMLElement;
  e.append(...children.map((c) => (typeof c === "string" ? token(c) : c)));
  return e;
}

/** Número, operador o identificador, según lo que sea el texto. */
export function token(text: string): MathMLElement {
  const tag = /^−?[\d.]+$/.test(text) ? "mn" : /^[=+\-−·×/(),≈]$/.test(text) ? "mo" : "mi";
  const e = document.createElementNS(NS, tag) as MathMLElement;
  e.textContent = text;
  return e;
}

/** Texto corriente dentro de una fórmula (unidades, rótulos). */
export function words(text: string): MathMLElement {
  const e = document.createElementNS(NS, "mtext") as MathMLElement;
  e.textContent = text;
  return e;
}

export const row = (...c: Term[]) => element("mrow", c);
export const frac = (top: Term, bottom: Term) => element("mfrac", [top, bottom]);
export const sqrt = (...c: Term[]) => element("msqrt", c);
export const sup = (base: Term, exponent: Term) => element("msup", [base, exponent]);
export const sub = (base: Term, index: Term) => element("msub", [base, index]);

/** Entre paréntesis que abarcan todo lo que encierran (los dibuja el CSS). */
export function fenced(...c: Term[]): MathMLElement {
  const e = element("mrow", c);
  e.setAttribute("class", "fenced");
  return e;
}

export function math(...c: Term[]): MathMLElement {
  const e = element("math", c);
  e.setAttribute("display", "block");
  return e;
}
