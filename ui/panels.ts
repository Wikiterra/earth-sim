/**
 * panels.ts — carta, parámetros y tutorial ocupan el mismo sitio: solo uno a la
 * vez, entre la barra y el pie, y Esc cierra el que esté abierto.
 */

const sheets = new Set<HTMLElement>();

export interface Leaf {
  toggle(): void;
  openSheet(): void;
  close(): void;
  isOpen(): boolean;
}

/** Convierte un elemento en panel exclusivo. */
export function createSheet(panel: HTMLElement, onToggle: (isOpen: boolean) => void = () => {}): Leaf {
  panel.classList.add("sheet");
  panel.hidden = true;
  sheets.add(panel);
  const setOpen = (isOpen: boolean) => {
    if (panel.hidden !== isOpen) return;
    if (isOpen) {
      for (const other of sheets) if (other !== panel && !other.contains(panel)) other.dispatchEvent(new Event("cerrar-hoja"));
    }
    panel.hidden = !isOpen;
    onToggle(isOpen);
  };
  panel.addEventListener("cerrar-hoja", () => setOpen(false));
  window.addEventListener("keydown", (ev) => {
    if (ev.code !== "Escape" || panel.hidden || ev.defaultPrevented) return;
    setOpen(false);
  });
  return {
    toggle: () => setOpen(panel.hidden === true),
    openSheet: () => setOpen(true),
    close: () => setOpen(false),
    isOpen: () => !panel.hidden,
  };
}

/** Publica el alto de la barra y del pie, para que los paneles no los pisen. */
export function measureChrome(topBar: HTMLElement, footer: HTMLElement): void {
  const observer = new ResizeObserver(() => {
    const root = document.documentElement.style;
    root.setProperty("--topbar-height", `${topBar.offsetHeight}px`);
    root.setProperty("--footer-height", `${footer.offsetHeight}px`);
  });
  observer.observe(topBar);
  observer.observe(footer);
}
