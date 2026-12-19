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

### Disposición a pie

```
Móvil vertical        Móvil apaisado             Tablet y escritorio
┌──────────────┐      ┌──────────────────────┐   ┌──────────────────────────┐
│ marca  fecha │      │ marca demos    fecha │   │ marca demos        fecha │
│ Sol ▾        │      │ map    Sol ▾   láser │   │ Horizonte           Sol  │
│ láser tele 👁 │      │               tele   │   │                          │
│ map          │      │ palanca       👁      │   │           héroe   poderes│
│    héroe     │      │ palanca  Horizonte   │   │ map                zoom  │
│ palanca salir│      │               salir  │   │ barra de tiempo          │
│ cámara       │      │ cámara               │   │ dock · cámara            │
└──────────────┘      └──────────────────────┘   └──────────────────────────┘
```

## Aplicado

- Móvil: botones de 44 px con el dedo (▲▼, zoom, poderes, barra de tiempo);
  poderes en fila bajo la ficha; el panel Horizonte no tapa la palanca ni
  «Salir».
- Barra de tiempo: ciclo, reloj, hoy y deslizador de un año; en móvil
  vertical el deslizador va en su propia fila.
- Apaisado: barra superior en una fila; ficha centrada y poderes en columna.
- Tablet: ficha bajo la barra sin tapar las demos; demos centradas.
- Escritorio: foco visible en listas y desplegables; `dvh` y
  `-webkit-backdrop-filter` para Safari y móviles.

## Pendiente

Por orden de provecho:

1. Probar en un móvil y una tablet reales (hasta ahora, solo Chromium emulado).
2. Móvil: la barra de cámara ocupa dos líneas; dejar coordenadas y escala en una
   y el resto al tocarla.
3. Móvil a pie: la ficha, los poderes y el minimapa suman tres franjas arriba;
   juntar los poderes en un botón desplegable.
4. Tablet vertical: dock y barra de tiempo en una sola franja.
5. Escritorio: atajos de teclado para los poderes (`L` láser, `T` telescopio).

Las maquetas de las vistas, con las propuestas 2 a 4 dibujadas, están en
[`design/earth-sim.pen`](design/earth-sim.pen) (JSON) y su dibujo en
[`design/earth-sim.svg`](design/earth-sim.svg). Se editan con `pen-cli`
(Toolbox `design-art/pen-cli`), sin MCP. Si la extensión `.pen` da problemas, se
renombra a `.pen.json`.

## Reglas del CSS

- Una hoja por componente en `ui/styles/`; `index.css` las importa.
- Base = móvil; las consultas, en el orden de la tabla.
- Medidas, radios, capas y colores fijos en `variables.css`; los colores del
  tema, en `ui/tokens.ts`.
