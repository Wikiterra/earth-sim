# Vistas y mejoras de la interfaz

## Tamaños

| Nombre | Consulta | Ejemplo |
|---|---|---|
| Móvil vertical | base (sin consulta) | 390 × 844 |
| Móvil ancho | `min-width: 381px` y `421px` | marca y «UTC» |
| Móvil apaisado | `min-width: 561px` y `max-height: 500px` | 844 × 390 |
| Tablet | `min-width: 721px` y `min-height: 501px` | 820 × 1180 |
| Escritorio y tablet apaisada | `min-width: 901px` | 1180 × 820, 1440 × 900 |

## Vistas

| Vista | Para qué | Qué se ve |
|---|---|---|
| Órbita | mirar el mundo entero | escena, fecha, demos, barra de tiempo, dock, zoom, miniatura de mapa, barra de cámara, leyenda arriba a la derecha |
| Explorar, tercera persona | andar y volar con el Capitán Cénit | paisaje, héroe, poderes, turbo, salida (puerta), palanca (táctil); en escritorio, leyenda en el lateral derecho y minimapa; sin línea de tiempo ni barra inferior |
| Explorar, sus ojos | medir el horizonte | paisaje, panel Horizonte, poderes, láser desde los ojos al retículo |
| Telescopio | ver lejos | visor redondo con cruz |
| Paneles | carta, parámetros, tutorial, capas | hoja sobre la escena; una a la vez |

### Móvil (vertical y apaisado): interfaz mínima

```
Órbita                      Explorar
┌──────────────────────┐    ┌──────────────────────┐
│ fecha ▾           ☰  │    │ fecha ▾     ▲ 12,4 km│
│        mundo         │    │              ★ Poderes│
│                [🛡]  │    │        paisaje       │
│                      │    │                      │
│ ▶ ──●─────────── Día │    │ (palanca)        [⚡] │
└──────────────────────┘    │                  [→] │
                            └──────────────────────┘
```

- La fecha se toca para abrir sus campos, el reloj y «hoy».
- ☰: demos, capas, geometría (y comparación), parámetros, «Más», vista del
  mapa, datos de Sol y Luna, carta y barra de cámara.
- El botón de entrar a Explorar lleva el **escudo con «S»**; el de salir, una
  **puerta con flecha** (en móvil, solo el icono).
- Sin zoom (se pellizca), minimapa ni prismáticos (están en «★ Poderes»).
- En Explorar no hay menú ☰, ni línea de tiempo, ni barra inferior, ni leyenda
  (la leyenda es solo de escritorio). Quedan la fecha, «★ Poderes», la palanca
  con su indicador 2D/3D, el turbo y la salida.
- `ui/compact.ts` mueve las mismas piezas al menú y las devuelve en tablet y PC.

### Disposición a pie en tablet y escritorio

Escritorio (≥ 901 px): marca y fecha arriba; **leyenda en el lateral derecho**
(estilo Google Earth: Sol, Luna, observador, horizonte, Capitán Cénit, altitud
y objetivo del láser, sin botones de subir ni bajar); poderes a la izquierda;
turbo abajo en el centro; minimapa abajo a la izquierda; salida, brújula y zoom
abajo a la derecha. Sin barra de tiempo, dock, barra de cámara ni miniatura.

Tablet (721–900 px): sin leyenda ni minimapa; poderes a la derecha y los mismos
mandos táctiles que en móvil.

## Mandos a pie

| Acción | Teclado / ratón | Táctil |
|---|---|---|
| Andar en el suelo (4 direcciones) | WASD o flechas; flechas laterales giran | palanca; arrastrar mira |
| Despegar | `Mayús` avanzando, o mirar hacia arriba (≥ 12°) y avanzar | turbo encendido y palanca hacia arriba, o mirar arriba y empujar |
| Volar en 3D | en el aire, avanzar sigue la mirada: el cabeceo (arrastrar) sube o baja; retroceder deshace el camino; quieto flota | igual con la palanca y el arrastre |
| Turbo | `Mayús` | ⚡ se deja puesto |
| Subir / bajar con teclado | `Espacio` / `C` (también `E`/`Q`, RePág/AvPág) | sin botones: lo da el cabeceo |
| Láser que apunta en 3D | `L`; el rayo va del héroe al **puntero** (suelo, objetivos o cielo) | «★ Poderes» → Mirada láser; apunta hacia donde mira el héroe (centro) |
| Prismáticos, telescopio, sus ojos | `B` `T` `V` | «★ Poderes» |
| Ir a un punto | clic en el suelo | toque en el suelo |

- No hay botón ni tecla para volar (`F` ya no hace nada) ni botones de subir y
  bajar. Tras aterrizar hay que soltar el avance para volver a despegar.
- El láser (y los haces de «sus ojos») termina en un fogonazo sobre el punto
  alcanzado; el héroe se vuelve hacia el objetivo y la leyenda dice qué es
  («Suelo · 2,21 m», «Objetivo 1 · 12,00 km» o «Cielo»). El techo de vuelo son
  **100 km**.
- Con teclado, cada botón enseña su tecla y se enciende al pulsarla. A más de
  60 m, un clic en el suelo va volando en arco. A pie, `Espacio` sube y no
  reproduce el tiempo.

## Aplicado

- Explorar (19 dic): vuelo automático 2D → 3D sin botón de volar, techo de
  100 km, láser con apuntado 3D (ratón, táctil y primera persona), héroe
  **humano realista** de Character-Studio (maestro MPFB2 en
  `public/hero/hero.glb`: de pie y volando, con capa, cinturón, sol en el pecho
  y ojos que se encienden con el láser; la figura procedural queda de reserva
  mientras carga), iconos de escudo («Explorar») y puerta («Salir»).
- Leyenda rediseñada: filas con icono, rótulo y valor; estado del héroe
  (2D/3D), altitud y objetivo del láser; sin botones de subir ni bajar.
- En Explorar se ocultan línea de tiempo y barra inferior en todos los tamaños;
  la leyenda solo se muestra en escritorio (lateral derecho) y el minimapa se
  oculta por debajo de 901 px. El mapa orbital se dibuja al 92 % (`MAP_SCALE`).
- Móvil: botones de 44 px con el dedo y la interfaz mínima de arriba; el panel
  Horizonte no tapa la palanca ni «Salir».
- Barra de tiempo: ciclo y deslizador (24 h con «Día», un año con los demás).
- Tablet vertical y ventana media: tiempo y dock en una franja, dock en iconos.
- Comparar globo y disco: hoja con los dos cortes y sus cifras.
- Tablet: ficha bajo la barra sin tapar las demos; demos centradas.
- Escritorio: foco visible en listas y desplegables; `dvh` y
  `-webkit-backdrop-filter` para Safari y móviles.

## Pendiente

Por orden de provecho:

1. Probar en un móvil y una tablet reales (hasta ahora, solo Chromium emulado).
2. Orientar los objetivos del horizonte al rumbo (hoy están fijos en 0° y 3°).

Las maquetas de las vistas están en
[`design/earth-sim.pen`](design/earth-sim.pen) (JSON) y su dibujo en
[`design/earth-sim.svg`](design/earth-sim.svg). La página **«Explorar ·
Superman»** (PC, móvil, tableta e iconografía) se hizo con el MCP
`my-pen-mcp` de `AI-Creative\pen-mcp`, que escribe el `.pen` y saca su dibujo a
[`design/earth-sim-explorar.svg`](design/earth-sim-explorar.svg); para retoques
sin MCP sigue estando `pen-cli` (Toolbox `design-art/pen-cli`). Si la extensión
`.pen` da problemas, se renombra a `.pen.json`.

## Reglas del CSS

- Una hoja por componente en `ui/styles/`; `index.css` las importa.
- Base = móvil; las consultas, en el orden de la tabla. Excepción:
  `compact.css`, con la consulta que junta móvil vertical y apaisado.
- Medidas, radios, capas y colores fijos en `variables.css`; los colores del
  tema, en `ui/tokens.ts`.
