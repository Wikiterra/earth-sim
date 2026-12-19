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
| Órbita | mirar el mundo entero | escena, fecha, demos, barra de tiempo, dock, zoom, miniatura de mapa, barra de cámara |
| Explorar, tercera persona | andar con el Capitán Cénit | paisaje, héroe, poderes, palanca (táctil), minimapa, barra de cámara |
| Explorar, sus ojos | medir el horizonte | paisaje, panel Horizonte, poderes |
| Telescopio | ver lejos | visor redondo con cruz |
| Paneles | carta, parámetros, tutorial, capas | hoja sobre la escena; una a la vez |

### Móvil (vertical y apaisado): interfaz mínima

```
Órbita                      A pie
┌──────────────────────┐    ┌──────────────────────┐
│ fecha ▾           ☰  │    │ fecha ▾           ☰  │
│        mundo         │    │       paisaje     ★  │
│                [🚶]  │    │                      │
│ ▶ ──●─────────── Día │    │ (palanca)     [Salir]│
└──────────────────────┘    └──────────────────────┘
```

- La fecha se toca para abrir sus campos, el reloj y «hoy».
- ☰: demos, capas, geometría (y comparación), parámetros, «Más», vista del
  mapa, datos de Sol y Luna, carta y barra de cámara.
- Sin zoom (se pellizca), minimapa ni prismáticos (están en «★ Poderes»).
- `ui/compact.ts` mueve las mismas piezas al menú y las devuelve en tablet y PC.

### Disposición a pie en tablet y escritorio

Marca y demos arriba, ficha a la derecha, poderes a media altura, minimapa,
zoom, barra de tiempo, dock y barra de cámara abajo.

## Mandos a pie

| Acción | Teclado | Táctil |
|---|---|---|
| Andar y girar | WASD o flechas | palanca y arrastrar |
| Volar hacia donde miras | `F` | ✈ mantenido |
| Subir / bajar | `Espacio` / `C` (también `E`/`Q`, RePág/AvPág) | ▲ / ▼ mantenidos |
| Turbo | `Mayús` (avanzando, vuela) | ⚡ se deja puesto |
| Láser, prismáticos, telescopio, sus ojos | `L` `B` `T` `V` | «★ Poderes» |
| Ir a un punto | clic en el suelo | toque en el suelo |

Con teclado, cada botón enseña su tecla y se enciende al pulsarla. A más de 60 m
se va volando en arco. A pie, `Espacio` sube y no reproduce el tiempo.

## Aplicado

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
2. Escritorio: atajos de teclado para los poderes (`L` láser, `T` telescopio).

Las maquetas de las vistas están en
[`design/earth-sim.pen`](design/earth-sim.pen) (JSON) y su dibujo en
[`design/earth-sim.svg`](design/earth-sim.svg). Se editan con `pen-cli`
(Toolbox `design-art/pen-cli`), sin MCP. Si la extensión `.pen` da problemas, se
renombra a `.pen.json`.

## Reglas del CSS

- Una hoja por componente en `ui/styles/`; `index.css` las importa.
- Base = móvil; las consultas, en el orden de la tabla. Excepción:
  `compact.css`, con la consulta que junta móvil vertical y apaisado.
- Medidas, radios, capas y colores fijos en `variables.css`; los colores del
  tema, en `ui/tokens.ts`.
