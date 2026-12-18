/**
 * tokens.ts — paleta y superficies, en un solo sitio.
 *
 * Los colores viven aquí (no repartidos por CSS) para que una prueba pueda
 * comprobar el contraste WCAG AA de cada par texto/fondo en claro y oscuro.
 * `applyTokens` los publica como variables CSS; el CSS solo usa `var()`.
 */

export interface Palette {
  background: string;
  surface: string;
  surfaceHigh: string;
  text: string;
  textMuted: string;
  border: string;
  brand: string;
  brandText: string;
  brandSoft: string;
  sunDirection: string;
  moonValue: string;
}

/** Claro: el texto es casi negro sobre blanco roto; la marca oscurecida para poder usarse como texto. */
export const LIGHT: Palette = {
  background: "#f4f6f9",
  surface: "#ffffff",
  surfaceHigh: "#e9edf3",
  text: "#12151b",
  textMuted: "#4f5866",
  border: "#ccd3de",
  brand: "#a8461a",
  brandText: "#ffffff",
  brandSoft: "#fde7d9",
  sunDirection: "#c97a12",
  moonValue: "#3d5a86",
};

export const DARK: Palette = {
  background: "#0d1015",
  surface: "#161b23",
  surfaceHigh: "#1f2530",
  text: "#f2f5f9",
  textMuted: "#a9b2c1",
  border: "#2c333f",
  brand: "#ff9552",
  brandText: "#1a0f06",
  brandSoft: "#3a2415",
  sunDirection: "#ffc46b",
  moonValue: "#a8c4f0",
};

/** Luminancia relativa de un color CSS (#rgb o #rrggbb). */
export function luminance(color: string): number {
  const hex = color.replace("#", "");
  const width = hex.length === 3 ? 1 : 2;
  const channels = [0, 1, 2].map((i) => {
    const chunk = hex.slice(i * width, i * width + width);
    const v = parseInt(width === 1 ? chunk + chunk : chunk, 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * (channels[0] ?? 0) + 0.7152 * (channels[1] ?? 0) + 0.0722 * (channels[2] ?? 0);
}

/** Contraste WCAG entre dos colores (de 1 a 21). */
export function contrast(a: string, b: string): number {
  const la = luminance(a);
  const lb = luminance(b);
  const [light, dark] = la > lb ? [la, lb] : [lb, la];
  return (light + 0.05) / (dark + 0.05);
}

/** Publica la paleta como variables CSS en `:root`. */
export function applyTokens(palette: Palette = DARK): void {
  const root = document.documentElement;
  const vars: Record<string, string> = {
    "--background": palette.background,
    "--surface": palette.surface,
    "--surface-high": palette.surfaceHigh,
    "--text": palette.text,
    "--text-muted": palette.textMuted,
    "--border": palette.border,
    "--brand": palette.brand,
    "--brand-text": palette.brandText,
    "--brand-soft": palette.brandSoft,
    "--sun": palette.sunDirection,
    "--moon": palette.moonValue,
    "--radius": "10px",
    "--space-1": "4px",
    "--space-2": "8px",
    "--space-3": "12px",
    "--space-4": "16px",
    "--space-5": "24px",
    "--touch-size": "44px",
  };
  for (const [key, value] of Object.entries(vars)) root.style.setProperty(key, value);
  root.style.colorScheme = palette === LIGHT ? "light" : "dark";
}

/** Paleta guardada por el usuario; por defecto, oscuro (la escena es el espacio). */
export function savedTheme(): Palette {
  try {
    return localStorage.getItem("earthsim:theme") === "light" ? LIGHT : DARK;
  } catch {
    return DARK;
  }
}

/** Aplica y guarda la paleta. Devuelve la que quedó. */
export function setTheme(label: "light" | "dark"): Palette {
  const palette = label === "light" ? LIGHT : DARK;
  applyTokens(palette);
  try {
    localStorage.setItem("earthsim:theme", label);
  } catch {
    /* sin almacenamiento: solo se aplica */
  }
  return palette;
}
