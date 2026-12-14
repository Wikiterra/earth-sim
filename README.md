# earth-sim — Three.js

Simulador de la Tierra en el navegador: globo, domo, disco y rectángulo, con
calendario UTC, capas, demos, primera persona con óptica, carta natal y
gematría. Es el relevo de `../earth-sim-godot`, que a su vez porta la web
`../earth-sim-jsgraph` (legacy, publicada y sin desarrollo nuevo).

Estado: **cortes 0-2 hechos y publicada**. La app está en
<https://wikiterra.github.io/earth-sim-threejs/>; cada push a `main` la
despliega con GitHub Actions. Faltan parámetros, óptica, relieve del terreno,
i18n y las capas que aún no están.

## Abrir

- **Publicada**: <https://wikiterra.github.io/earth-sim-threejs/>
- En local:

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
| Disc Earth | domo general y **cúpula inferior (infierno)** con el toro electromagnético animado; el domo es azimutal y está centrado en el polo norte |
| Profundidad | los mundos planos tienen **canto** (pared vertical de 350 km), no son una hoja de papel; las estrellas solo se dibujan en el hemisferio superior |
| Primera persona | suelo con luz direccional real, sombras PCF y gnomon; WASD, Q/E y arrastre |
| Interfaz (`ui/`) | HUD con fecha UTC editable, reproducción, forma, capas, lectura de sol/luna y temas claro/oscuro con contraste AA comprobado |
| Demos | Las seis de Godot (Intro, Eclipses, Equinox, DayNight, Poles, Stars) con su reproductor y textos del CSV |
| Carta natal | Rueda, posiciones, aspectos, elementos y gematría; 48 precargados y perfiles propios; **viaja a la fecha del nacimiento** y restaura al salir; efemérides por partes (solo el año necesario) |

## Carta natal

El botón **Carta** abre el panel. Al elegir un precargado o calcular un perfil, la
simulación se va al día y la hora del nacimiento y el observador al lugar; **Salir
y volver** restaura la fecha y el lugar anteriores. Cualquier cambio de fecha
(reproducir, ±1 día, calendario) sale del modo Carta y manda la fecha nueva,
igual que en Godot.

Las efemérides no se descargan enteras: `tools/shard-ephemeris.mjs` trocea
`data/ephemeris.bin` en `public/efemerides/<cuerpo>/<año>.bin` (3-14 KB por
fichero) y el navegador pide solo el año de la carta. El binario completo sigue
siendo el oráculo de las pruebas.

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
