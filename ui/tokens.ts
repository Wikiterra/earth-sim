/**
 * tokens.ts — paleta y superficies, en un solo sitio.
 *
 * Los colores viven aquí (no repartidos por CSS) para que una prueba pueda
 * comprobar el contraste WCAG AA de cada par texto/fondo en claro y oscuro.
 * `aplicarTokens` los publica como variables CSS; el CSS solo usa `var()`.
 */

export interface Paleta {
  fondo: string;
  superficie: string;
  superficieAlta: string;
  texto: string;
  textoSuave: string;
  borde: string;
  marca: string;
  marcaTexto: string;
  marcaSuave: string;
  sol: string;
  luna: string;
}

/** Claro: el texto es casi negro sobre blanco roto; la marca oscurecida para poder usarse como texto. */
export const CLARO: Paleta = {
  fondo: "#f4f6f9",
  superficie: "#ffffff",
  superficieAlta: "#e9edf3",
  texto: "#12151b",
  textoSuave: "#4f5866",
  borde: "#ccd3de",
  marca: "#a8461a",
  marcaTexto: "#ffffff",
  marcaSuave: "#fde7d9",
  sol: "#c97a12",
  luna: "#3d5a86",
};

export const OSCURO: Paleta = {
  fondo: "#0d1015",
  superficie: "#161b23",
  superficieAlta: "#1f2530",
  texto: "#f2f5f9",
  textoSuave: "#a9b2c1",
  borde: "#2c333f",
  marca: "#ff9552",
  marcaTexto: "#1a0f06",
  marcaSuave: "#3a2415",
  sol: "#ffc46b",
  luna: "#a8c4f0",
};

/** Luminancia relativa de un color CSS (#rgb o #rrggbb). */
export function luminancia(color: string): number {
  const hex = color.replace("#", "");
  const ancho = hex.length === 3 ? 1 : 2;
  const canales = [0, 1, 2].map((i) => {
    const trozo = hex.slice(i * ancho, i * ancho + ancho);
    const v = parseInt(ancho === 1 ? trozo + trozo : trozo, 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * (canales[0] ?? 0) + 0.7152 * (canales[1] ?? 0) + 0.0722 * (canales[2] ?? 0);
}

/** Contraste WCAG entre dos colores (de 1 a 21). */
export function contraste(a: string, b: string): number {
  const la = luminancia(a);
  const lb = luminancia(b);
  const [claro, oscuro] = la > lb ? [la, lb] : [lb, la];
  return (claro + 0.05) / (oscuro + 0.05);
}

/** Publica la paleta como variables CSS en `:root`. */
export function aplicarTokens(paleta: Paleta = OSCURO): void {
  const raiz = document.documentElement;
  const vars: Record<string, string> = {
    "--fondo": paleta.fondo,
    "--superficie": paleta.superficie,
    "--superficie-alta": paleta.superficieAlta,
    "--texto": paleta.texto,
    "--texto-suave": paleta.textoSuave,
    "--borde": paleta.borde,
    "--marca": paleta.marca,
    "--marca-texto": paleta.marcaTexto,
    "--marca-suave": paleta.marcaSuave,
    "--sol": paleta.sol,
    "--luna": paleta.luna,
    "--radio": "10px",
    "--espacio-1": "4px",
    "--espacio-2": "8px",
    "--espacio-3": "12px",
    "--espacio-4": "16px",
    "--espacio-5": "24px",
    "--toque": "44px",
  };
  for (const [clave, valor] of Object.entries(vars)) raiz.style.setProperty(clave, valor);
  raiz.style.colorScheme = paleta === CLARO ? "light" : "dark";
}

/** Paleta guardada por el usuario; por defecto, oscuro (la escena es el espacio). */
export function temaGuardado(): Paleta {
  try {
    return localStorage.getItem("earthsim:tema") === "claro" ? CLARO : OSCURO;
  } catch {
    return OSCURO;
  }
}

/** Aplica y guarda la paleta. Devuelve la que quedó. */
export function ponerTema(nombre: "claro" | "oscuro"): Paleta {
  const paleta = nombre === "claro" ? CLARO : OSCURO;
  aplicarTokens(paleta);
  try {
    localStorage.setItem("earthsim:tema", nombre);
  } catch {
    /* sin almacenamiento: solo se aplica */
  }
  return paleta;
}
