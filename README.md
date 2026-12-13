# earth-sim — Three.js

Simulador de la Tierra en el navegador: globo, domo, disco y rectángulo, con
calendario UTC, capas, demos, primera persona con óptica, carta natal y
gematría. Es el relevo de `../earth-sim-godot`, que a su vez porta la web
`../earth-sim-jsgraph` (legacy, publicada y sin desarrollo nuevo).

Estado: **corte 0** (repo y línea base). La app de medida aún no existe; ver el
ROADMAP central para el corte en curso.

## Abrir

```sh
pnpm install
pnpm dev          # servidor de desarrollo
pnpm build        # build de producción en dist/
pnpm test         # oráculo numérico (Vitest)
pnpm bench        # medidas de rendimiento en Chromium
```

## Qué se mantiene del oráculo

`tests/golden/` y `data/` vienen de `earth-sim-godot` tal cual, con sus hashes en
`data/PROVENANCE.md`. No se editan a mano: se sincronizan con

```sh
node tools/sync-from-godot.mjs
```

que falla si el repo de Godot no está en el commit esperado o si un fichero
cambió sin actualizar el manifiesto.

## Documentación

- [`AGENTS.md`](AGENTS.md) — contrato para agentes: arquitectura y reglas.
- [`docs/linea-base.md`](docs/linea-base.md) — medidas de la web publicada y de
  la exportación web de Godot, y el presupuesto que sale de ellas.
- [`data/PROVENANCE.md`](data/PROVENANCE.md) — origen, commit y licencia de cada
  dato.
