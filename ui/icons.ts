/** icons.ts — dibujos de línea propios para los mandos del héroe y la navegación. */

const PATHS = {
  /** Entrar a Explorar: escudo con «S» de superhéroe (dibujo propio). */
  superman:
    '<path d="M12 2l8 3v6c0 5-3.5 9-8 11-4.5-2-8-6-8-11V5z"/><path d="M15.6 8.6c-1.2-1.2-2.6-1.6-4-1.5-3.2.2-4 2.7-1.8 3.7l3.2 1.5c2.6 1.2 2 3.8-1.2 4.1-1.6.2-3-.4-4.2-1.4"/>',
  /** Salir de Explorar: puerta con flecha. */
  exit: '<path d="M10 4H5v16h5"/><path d="M14 8l4 4-4 4M18 12H9"/>',
  fly: '<path d="M3 17l7-3 4 6 7-16-16 7 6 4"/>',
  ascend: '<path d="M12 19V5M6 11l6-6 6 6"/>',
  descend: '<path d="M12 5v14M6 13l6 6 6-6"/>',
  turbo: '<path d="M13 2L4 14h6l-1 8 9-12h-6z"/>',
  /** Saltar / despegar: flecha hacia arriba sobre el suelo. */
  jump: '<path d="M12 16V5M7 10l5-5 5 5M5 20h14"/>',
  laser: '<path d="M2 8c2-3 6-3 8 0-2 3-6 3-8 0z"/><path d="M10 8l12 9M9 10l9 11"/>',
  telescope: '<path d="M3 13l13-7 3 5-13 6zM10 15l-3 7M11 15l4 7"/>',
  binoculars: '<circle cx="6" cy="16" r="4"/><circle cx="18" cy="16" r="4"/><path d="M2 16L6 5h3l1 11M22 16L18 5h-3l-1 11M10 10h4"/>',
  hero_eyes: '<path d="M2 12c4-7 16-7 20 0-4 7-16 7-20 0z"/><circle cx="12" cy="12" r="3"/>',
} as const;

export type IconName = keyof typeof PATHS;

export function icon(name: IconName): string {
  return `<svg class="ico" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${PATHS[name]}</svg>`;
}
