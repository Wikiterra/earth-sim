// Página de estado del corte 0. No hay escena todavía: `world/` se estrena en el
// corte 2. Aquí solo se comprueba que el estado de la simulación y los datos
// heredados están donde toca.

import { ESTADO_REPO } from "./estado";

const dl = document.querySelector<HTMLDListElement>("#estado");
if (dl) {
  for (const [clave, valor] of Object.entries(ESTADO_REPO)) {
    const dt = document.createElement("dt");
    dt.textContent = clave;
    const dd = document.createElement("dd");
    dd.textContent = valor;
    dl.append(dt, dd);
  }
}
