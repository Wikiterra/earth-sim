/** icons.ts — dibujos de línea propios para los mandos del héroe y la navegación. */

const PATHS = {
  /** Entrar a Explorar: mono con capa de héroe (dibujo propio). */
  hero:
    '<path d="M6 11C3 9 3 5.5 6 5.5S9 8 8.5 10"/><path d="M18 11c3-2 3-5.5 0-5.5S15 8 15.5 10"/><path d="M12 4c4 0 6 2.6 6 6.2 0 3.2-2.2 5.3-6 5.3s-6-2.1-6-5.3C6 6.6 8 4 12 4z"/><path d="M9.2 9.800h5.600M10 13.500c.6.5 1.3.7 2 .7s1.4-.2 2-.7"/><path d="M5 17l-2 4 5-1.500M19 17l2 4-5-1.500M8 15.500c1.2 1.8 2.2 2.5 4 2.500s2.8-.7 4-2.500"/>',
  /** Salir de Explorar: puerta con flecha. */
  exit: '<path d="M10 4H5v16h5"/><path d="M14 8l4 4-4 4M18 12H9"/>',
  fly: '<path d="M3 17l7-3 4 6 7-16-16 7 6 4"/>',
  ascend: '<path d="M12 19V5M6 11l6-6 6 6"/>',
  descend: '<path d="M12 5v14M6 13l6 6 6-6"/>',
  /** Turbo: rayo con estela. */
  turbo: '<path d="M16 2L9 13.500h5L12.500 22 21 10h-5.500z"/><path d="M2 7.500h6M1.500 12h4M3 16.500h4.500"/>',
  /** Saltar / despegar: doble flecha hacia arriba. */
  jump: '<path d="M6 12l6-6 6 6M6 19l6-6 6 6"/>',
  /** Láser: el ojo, el haz y el punto donde da. */
  laser: '<path d="M1.500 12c2.500-5 8.500-5 11 0-2.500 5-8.500 5-11 0z"/><circle cx="7" cy="12" r="1.200"/><path d="M15.500 12h4"/><circle cx="21.500" cy="12" r="1.200" fill="currentColor"/>',
  telescope: '<path d="M3 13l13-7 3 5-13 6zM10 15l-3 7M11 15l4 7"/>',
  binoculars: '<circle cx="6" cy="16" r="4"/><circle cx="18" cy="16" r="4"/><path d="M2 16L6 5h3l1 11M22 16L18 5h-3l-1 11M10 10h4"/>',
  hero_eyes: '<path d="M2 12c4-7 16-7 20 0-4 7-16 7-20 0z"/><circle cx="12" cy="12" r="3"/>',
} as const;

export type IconName = keyof typeof PATHS;

export function icon(name: IconName): string {
  return `<svg class="ico" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${PATHS[name]}</svg>`;
}
