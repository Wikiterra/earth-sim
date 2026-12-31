# Línea base y presupuesto

Medido el 13 dic 2026 con `bench/measure.mjs`. Estas son las únicas cifras que
valen: si algo no está aquí, no está medido.

## Entorno

- Windows, NVIDIA GeForce RTX 2060 SUPER (ANGLE/D3D11, sin SwiftShader).
- Chromium 160 (Playwright), **con ventana**, 1280×760, escala 1, locale `es-ES`,
  zona `UTC`.
- Caché de red frío por corrida (contexto nuevo), calentamiento de 5 s tras
  `load`, FPS sobre 10-12 s de `requestAnimationFrame`.
- Mediana de 5 corridas (web) y 3 (Godot; cada corrida descarga 24 MB).
- La web publicada se sirve desde GitHub Pages, así que su tiempo lleva la red
  encima (varía entre 0,7 s y 3,3 s en las corridas). La exportación de Godot se
  sirvió en local con gzip y COOP/COEP: **su tiempo no lleva red**, su peso sí es
  el real.

## Medidas

| Métrica | Web publicada (`/jsgraph/app/fed-wabis/`) | Godot 4.7.2 export web | App nueva (`dist`, 13 dic) | Presupuesto |
|---|---|---|---|---|
| Peso descargado | **110 KB** (384 KB decodificados, 7 peticiones) | **24,2 MB** (54,2 MB decodificados, 15 peticiones) | **164 KB** (724 KB decodificados, 7 peticiones) | techo: 24,2 MB; no llegar al de Godot |
| Primera pintura (FCP) | 1.472 ms | 1.295 ms en local | 1.316 ms | ≤ 1.500 ms |
| Primer fotograma de canvas | 1.567 ms | no medible (ver nota) | 1.656 ms | ≤ 1.800 ms |
| FPS | 59,9 (16,7 ms; p95 16,8) | 60,0 (16,7 ms; p95 16,8) | 59,9 (16,7 ms; p95 16,8) | 60 fps a 1280×760 |
| Heap JS | 5,1 MB | 10,4 MB | 6,7 MB | ≤ 10 MB |
| Peticiones | 7 | 15 | 7 | sin límite; manda el peso |

## Medida del 19 dic (Explore con héroe y leyenda nueva)

`node bench/measure.mjs http://localhost:4180/ --label=earth-sim-explorar --runs=5 --seconds=12`
sobre `dist` con gzip, Chromium 160 con ventana, 1280x760, RTX 2060 SUPER, caché frío.
Evidencia: `bench/out/earth-sim-explorar-2026-12-19T04-30-34-720Z.json` (ignorado por git).

| Métrica | Valor | Presupuesto |
|---|---|---|
| Peso descargado | 1.436 KB codificados (2.294 KB decodificados, 13 peticiones; incluye las fuentes de símbolos y el índice de efemérides) | techo 24,2 MB; se mantiene muy por debajo |
| Primera vista | canvas 993 ms · FCP 1.428 ms · load 235 ms | ≤ 1.500 ms FCP, ≤ 1.800 ms canvas |
| FPS | 59,9 (fotograma 16,7 ms; p95 16,8) | 60 fps a 1280x760 |
| Heap JS | 5,3 MB | ≤ 10 MB |

No empeora la referencia de rendimiento (60 fps, heap ≤ 10 MB, FCP ≤ 1.500 ms).
Lo que más pesa sigue siendo el bundle de Three.js (235 KB gzip) y las fuentes
Noto de símbolos (0,9 MB); el vuelo, la leyenda y el apuntado láser añaden
kilobytes de lógica y ninguno de ellos toca el bucle de render orbital.

### Héroe realista (mismo 19 dic, `bf2c8cf` + `hero.glb`)

`node bench/measure.mjs http://localhost:4180/ --label=earth-sim-heroe-realista --runs=5 --seconds=12`
sobre `dist` con gzip, mismas condiciones. Evidencia:
`bench/out/earth-sim-heroe-realista-2026-12-19T04-55-23-837Z.json`.

| Métrica | Valor | Presupuesto |
|---|---|---|
| Peso descargado (carga inicial) | 1.463 KB codificados (2.388 KB decodificados, 13 peticiones) | techo 24,2 MB; el GLB del héroe no entra aquí |
| Primera vista | canvas 1.036 ms · FCP 1.448 ms · load 281 ms | ≤ 1.500 ms FCP, ≤ 1.800 ms canvas |
| FPS | 59,9 (16,7 ms; p95 16,8) | 60 fps a 1280x760 |
| Heap JS | 5,4 MB | ≤ 10 MB |

El héroe realista (`public/hero/hero.glb`, 1,83 MB: dos posturas estáticas con
texturas 512/256) se pide **solo al entrar a Explorar**; la carga inicial de la
app no cambia de peticiones y solo suma ~27 KB al bundle (GLTFLoader). El
trabajo pesado del GLB es render de malla estática, sin esqueleto ni morphs.

Lectura de la app nueva (medida en local sobre `dist` con gzip, 1 corrida; la
mediana se repetirá en el corte 3):

- **Peso**: 164 KB codificados, de ellos 156 KB son el bundle (three.js manda) y
  6,5 KB las demos (130 KB de JSON que comprimen muy bien). Es **1,5× la web y
  1/148 de Godot**.
- **Primera vista**: 1,66 s de canvas. El coste no es la red (load 827 ms) sino
  rasterizar el SVG del mapa (2048×1024) y el primer render. Candidato claro:
  rasterizar a 1024 y subir a 2048 en reposo.
- **Heap**: 6,7 MB, entre la web y Godot.
- **FPS**: 59,9 estables con la GPU real, sin posproceso.
- **Pendiente de medir**: la carta (efemérides por partes) y el paseo, que son
  los dos picos de trabajo.

Presupuesto = **no empeorar la mejor referencia en ninguna métrica**. Donde la
web no sirve de referencia (texturas), el techo es Godot. Los topes absolutos de
peso de texturas se fijan al medir el corte 2 con la esfera real, y se anotan en
esta tabla; hoy no hay referencia para eso y no se inventa.

## Hallazgos del corte 0

1. **El export de `earth-sim-godot` sale sin las efemérides.** Ningún preset
   (`export_presets.cfg`) incluye `data/*.bin`, y Godot no exporta ficheros que
   no sean recursos si no están en `include_filter`. El `.pck` pasa de 3,1 MB a
   13,8 MB al añadirlas. En el editor no se nota porque lee `res://`. Para medir
   se exportó una copia temporal con `include_filter="data/*.bin,data/*.json"`;
   el repo de Godot no se tocó. Como ese repo se archiva, no se arregla allí: la
   app nueva carga los shards por red y esto queda como lección.
2. **El wasm es el 80 % del peso de Godot**: 38,8 MB crudos, 24,2 MB con gzip
   (el `.pck` con efemérides son 13,8 MB y el JS 0,3 MB). Es la razón por la que
   la app nueva no puede ser un port literal: el núcleo en TS pesa kilobytes.
3. **El sondeo de primer canvas no vale para Godot**: tras presentar el búfer,
   `readPixels` devuelve negro, así que la sonda no ve el primer fotograma. Para
   esa referencia se usa FCP. La app nueva emitirá `performance.mark` en su
   primer fotograma real y la sonda preferirá esa marca.
4. **El heap JS no cuenta la GPU ni la memoria del wasm**: 10,4 MB de heap con
   54 MB de payload no es contradictorio. La memoria gráfica se anota aparte
   cuando el corte 2 tenga texturas (no hay API fiable en Chromium sin flags).

## Repetir

```sh
node bench/measure.mjs https://wikiterra.github.io/jsgraph/app/fed-wabis/ --label=web-publicada --runs=5
node bench/serve.mjs <carpeta-export-godot> --port=8800 --coop --gzip
node bench/measure.mjs http://127.0.0.1:8800/ --label=godot-web --runs=3
```

Los JSON con el detalle quedan en `bench/out/` (ignorado por git); la mediana es
la de este documento.

## 18 dic: unidades, alemán, línea de tiempo y paisaje único

`dist` en local (`vite preview`), 1280×760, mediana de 3 corridas de 8 s: **259 KB**
codificados (1.051 KB decodificados, 11 peticiones), FCP 1.240 ms, heap 7,4 MB y
59,9 fps. El bundle son 204 KB con gzip. Mide la vista orbital al arrancar: el
paseo, la subida a 12 km y la carta siguen sin medir.

## 18 dic: relieve, cámara y Explorar

`dist` en local (`vite preview`), 1280×760, mediana de 3 corridas de 8 s:
**1.143 KB** codificados (1.950 KB decodificados, 12 peticiones), primer canvas
956 ms, primer pintado 1.292 ms, heap 7,0 MB y 59,9 fps. Casi todo el
incremento sobre los 259 KB es el relieve, que se carga tras la primera vista.

A pie (una corrida de 8 s por caso, Alpes): 60 fps quieto y andando; corriendo,
59,1 fps con un único fotograma de 50 ms al remuestrear el terreno. Sin medir en
un móvil real. `bench/measure.mjs` escribe el JSON pero a veces no termina solo.

## 18 dic: montañas en volumen y detalle de 9 km

Una corrida de 3 s, 1280×760: **1.145 KB** codificados, FCP 1.124 ms, 59,9 fps
y heap **23 MB** (antes 7: es la malla del relieve). Rehacer la malla al cambiar
de forma o exageración cuesta 35-70 ms. A pie los mosaicos suman unos 5 KB cada
uno; corriendo, 59 fps con algún fotograma de 50-67 ms.

## 18 dic: detalle por teselas, husos y paseo

`dist` local, 1280×760, 2 corridas: 1402 KB (13 peticiones), primer canvas 860 ms,
59,9 fps, heap 11,0 MB (el objetivo era ≤ 10 MB). La vista inicial no pide teselas:
la elevación detallada solo se baja al acercarse o a pie, y no entra en esa cifra.
Andando: 59,5 fps.

## 18 dic: cielo real

`dist` local, 1280×760, 3 corridas de 8 s: **1422 KB** codificados (13
peticiones), primer canvas 946 ms, FCP 1284 ms, 59,9 fps. El heap va de 10 a
28 MB entre corridas según cuándo pasa el recolector, así que 3 corridas no
bastan para afirmar que cumple los 10 MB.

Desde ahora `measure.mjs` recoge la basura antes de leer el heap. Con eso, 3
corridas de 6 s dan **5,1 MB** (1423 KB, 59,9 fps): las cifras de heap de arriba,
sin recogida, no son comparables.

### Interfaz de videojuego, capa y efectos (20 dic)

`node bench/measure.mjs http://localhost:4180/ --label=earth-sim-videojuego --runs=5 --seconds=12`
sobre `dist` con gzip, mismas condiciones. Evidencia:
`bench/out/earth-sim-videojuego-2026-12-20T03-52-40-736Z.json`.

| Métrica | Valor | Presupuesto |
|---|---|---|
| Peso descargado (carga inicial) | 1.465 KB codificados (2.392 KB decodificados, 13 peticiones) | techo 24,2 MB; el GLB del héroe no entra aquí |
| Primera vista | canvas 1.209 ms · FCP 1.420 ms · load 248 ms | ≤ 1.500 ms FCP, ≤ 1.800 ms canvas |
| FPS | 59,9 (16,7 ms; p95 16,8) | 60 fps a 1280x760 |
| Heap JS | 5,4 MB | ≤ 10 MB |

El héroe realista (`public/hero/hero.glb`, 2,02 MB: piel 1024 y mapa normal de
tejido) se sigue pidiendo **solo al entrar a Explorar**, junto con la capa
Verlet y la estela de velocidad; la carga inicial de la app no cambia de
peticiones y el bucle orbital no se toca. Los 200 tests, typecheck y lint están
en verde.

Repetida el 20 dic tras la atmósfera estándar (ISA) y los atajos localizados
(`--label=earth-sim-atmosfera`; `bench/out/earth-sim-atmosfera-2026-12-20T04-28-32-509Z.json`):
1.466 KB descargados (13 peticiones), FCP 1.416 ms, heap 5,4 MB, 59,9 fps y
canvas 1.505 ms (la medida de canvas oscila entre ~1,2 y ~1,5 s según la corrida;
sigue por debajo del presupuesto de 1.800 ms).

## 31 dic: tras la interfaz móvil, el mapa y las animaciones

`dist` local con gzip (`node bench/serve.mjs dist --port=4180 --gzip`), Chromium 160
con ventana, RTX 2060 SUPER, caché frío, 5 corridas de 12 s, sobre el estado tras
el pulido del 31 dic (selector de zona sin desfases fijos, aviso de error de
arranque y precache al trabajador activo). Evidencias:
`bench/out/earth-sim-pulido-desktop-2026-12-31T17-49-07-476Z.json` y
`bench/out/earth-sim-pulido-movil-2026-12-31T17-50-43-197Z.json`.

| Vista | Peso descargado | Primera vista | FPS | Heap JS |
|---|---|---|---|---|
| Escritorio 1280×760 | 1.556 KB (2.459 KB decodificados, 15 peticiones) | canvas sin lectura en esta pasada · FCP 1.364 ms · load 279 ms | 59,9 (16,7 ms; p95 16,8) | 5,6 MB |
| Móvil emulado 390×844 | 1.556 KB (2.459 KB decodificados, 15 peticiones) | canvas 1.276 ms · FCP 1.248 ms · load 268 ms | 59,9 (16,7 ms; p95 16,8) | 5,6 MB |

Sigue dentro del presupuesto (FCP ≤ 1.500 ms, canvas ≤ 1.800 ms, heap ≤ 10 MB,
60 fps). La sonda de canvas lee de forma intermitente (en la pasada previa,
mismo build: escritorio 1.100 ms con lectura en 2 de 5 corridas y móvil sin
lectura; ahora al revés, móvil 1.276 ms con lectura en 1 de 5). Siguen sin medir
con este arnés la carta y el paseo.
