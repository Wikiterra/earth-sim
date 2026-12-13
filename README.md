# earth-sim — Three.js

Simulador de la Tierra en el navegador: globo, domo, disco y rectángulo, con
calendario UTC, capas, demos, primera persona con óptica, carta natal y
gematría. Es el relevo de `../earth-sim-godot`, que a su vez porta la web
`../earth-sim-jsgraph` (legacy, publicada y sin desarrollo nuevo).

Estado: **cortes 0-1 hechos y mundo del corte 2 en marcha**. Ya hay app jugable
en el navegador con las tres formas, día/noche, sol y luna, capas y primera
persona con luz y sombras; faltan demos, óptica, carta natal y paridad.

## Abrir

```sh
pnpm install
pnpm dev          # servidor de desarrollo
pnpm build        # build de producción en dist/
pnpm test         # oráculo numérico (Vitest)
pnpm bench        # medidas de rendimiento en Chromium
```

## Qué hay hecho

| Área | Estado |
|---|---|
| Núcleo (`core/`) | física, fechas, efemérides, astronomía del modelo, tres formas y caminante, con el oráculo en verde |
| Mundo (`world/`) | esfera/disco/rectángulo con textura equirectangular, terminador suave, halo atmosférico, rejilla, domos, estrellas, sol y luna |
| Primera persona | suelo con luz direccional real, sombras PCF y gnomon; WASD, Q/E y arrastre |
| Interfaz (`ui/`) | HUD con fecha UTC editable, reproducción, forma, capas, lectura de sol/luna y temas claro/oscuro con contraste AA comprobado |
| Carta natal | pendiente (corte 5), con las efemérides por partes |

## Qué se mantiene del oráculo

`tests/golden/` y `data/` vienen de `earth-sim-godot` tal cual, con sus hashes en
`data/manifest.json`. No se editan a mano: se sincronizan con

```sh
node tools/sync-from-godot.mjs          # copia y regenera el manifiesto
node tools/sync-from-godot.mjs --check  # falla si algo se desvía
```

## Documentación

- [`AGENTS.md`](AGENTS.md) — contrato para agentes: arquitectura y reglas.
- [`docs/linea-base.md`](docs/linea-base.md) — medidas de la web publicada y de
  la exportación web de Godot, y el presupuesto que sale de ellas.
- [`data/PROVENANCE.md`](data/PROVENANCE.md) — origen, commit y licencia de cada
  dato.
