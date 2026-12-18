# Elevación de la Tierra

`elevation.dat` (gzip, 2160×1080, unos 18 km por celda en el ecuador) lo genera
`tools/build-terrain.mjs` a partir de:

| Fuente | Fichero | Licencia |
|---|---|---|
| [ETOPO 2022](https://doi.org/10.25921/fd45-gt74) 60″, NOAA NCEI, vía ERDDAP `z[0:5:10799][0:5:21599]` | `etopo.dods` | uso y redistribución libres |
| [Natural Earth](https://www.naturalearthdata.com/) 50m `ne_50m_land` y `ne_50m_lakes` | `land.geojson`, `lakes.geojson` | dominio público |

`detail/` son los mismos datos a 4320×2160 (9 km por celda) en mosaicos de
120×120 (10°), solo donde hay tierra; `detail/index.json` los lista. A pie se
bajan los de alrededor del personaje.

## Vistas del mapa

`realistic.jpg` (2048×1024) y `borders.dat` (gzip de líneas en vigésimos de
grado) los genera `tools/build-basemap.py` desde Natural Earth, dominio público:
`NE2_50M_SR_W` (guardado como `natural-earth-2.png`) y
`ne_50m_admin_0_boundary_lines_land` (`borders.geojson`). Las fronteras son las
de facto que publica Natural Earth.

Formato: ancho, alto y cota máxima (uint16 LE, 2 bytes de reserva) y, por fila
de norte a sur desde −180°, un byte por celda: la diferencia con la celda del
oeste de `signo(h)·√(|h|/9000)·127`. Positivo es tierra y negativo agua.
