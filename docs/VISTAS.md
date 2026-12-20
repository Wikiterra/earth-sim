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
| Órbita | mirar el mundo entero | escena, fecha, demos, barra de tiempo, dock, zoom en mm, miniatura de mapa, barra de cámara, norte fijo sobre el mapa, leyenda arriba a la derecha; sin brújula ni atribución |
| Explorar, tercera persona | andar, saltar y volar con el Capitán Cénit | paisaje, héroe realista, capa de tela, leyenda (solo escritorio, lateral derecho), «Info del horizonte» (escritorio), atajos de poderes; en escritorio, minimapa |
| Explorar, sus ojos | medir el horizonte | paisaje, panel Horizonte, horizonte geométrico teselado cyberwave, haces desde los ojos al centro |
| Telescopio / prismáticos | ver lejos | visor redondo con cruz; mismo horizonte cyberwave, zoom con rueda o botones |
| Paneles | carta, parámetros, tutorial, capas, más | hoja sobre la escena; una a la vez |

### Móvil (vertical y apaisado): solo iconos, sin textos

```
Órbita                      Explorar
┌──────────────────────┐    ┌──────────────────────┐
│ fecha ▾           ☰  │    │ fecha ▾              │
│        mundo         │    │ [→]       ⚡ ✋      │
│                [🛡]  │    │           💡 👁      │
│                      │    │           ⚡ ⤒      │
│ ▶ ──●─────────── Día │    │ (mover)       (cámara)│
└──────────────────────┘    └──────────────────────┘
```

- En órbita, la fecha se toca para abrir sus campos, el reloj y «hoy»; ☰ guarda
  demos, capas, geometría (y comparación), parámetros, «Más» (con **Atajos de
  teclado**), vista del mapa, datos de Sol y Luna, carta y barra de cámara.
- El botón de entrar a Explorar lleva el icono de superhéroe (escudo con «S»);
  el de salir, una puerta con flecha. En escritorio son un atajo `E`, no un
  botón estándar; en móvil, botones de solo icono.
- En Explorar no hay menú ☰, ni línea de tiempo, ni barra inferior, ni leyenda,
  ni «Info del horizonte» (son de escritorio). Arriba a la izquierda está la
  salida (puerta); arriba a la derecha, seis iconos: láser, prismáticos,
  telescopio, sus ojos, turbo y saltar/volar. Abajo, dos palancas: izquierda
  mueve (2D en el suelo, 3D volando) y derecha gira la cámara (360° y cabeceo).
- En tablet (721–900 px) se añade el zoom (mm) junto a la salida; el panel
  Horizonte aparece en la vista periscópica, plegado por defecto.
- `ui/compact.ts` mueve las mismas piezas al menú y las devuelve en tablet y PC.

### Disposición en Explorar (escritorio ≥ 901 px)

Arriba, marca y fecha. A la izquierda, **Info del horizonte** (alturas, distancia
al horizonte óptico, visibilidad del medio, línea de visión y blanco del láser;
«Ajustes y fórmulas» plegado). A la derecha, la leyenda. Abajo en el centro, los
atajos de poderes (icono + tecla) y, encima, turbo y saltar/volar. Abajo a la
izquierda, el minimapa; abajo a la derecha, la salida (`E`), el zoom (− mm +) y
el retículo del láser siempre en el centro de la cámara. Sin línea de tiempo,
dock, barra de cámara ni miniatura.

## Mandos a pie

| Acción | Escritorio | Móvil |
|---|---|---|
| Entrar / salir de Explorar | `E` | icono de superhéroe / puerta |
| Moverse | `WASD` o flechas (respecto a la cámara) | palanca izquierda |
| Cámara 360° y cabeceo | ratón: arrastrar | palanca derecha (o arrastrar) |
| Saltar | `Espacio` | botón ⤒ |
| Despegar y volar | `Espacio` en el aire, o `Mayús` avanzando | ⤒ otra vez en el aire, o turbo + palanca |
| Turbo | `Mayús` | botón ⚡ (se deja puesto) |
| Láser recto al centro | `L` | icono de ojo láser |
| Prismáticos, telescopio, sus ojos | `B`, `T`, `V` | iconos |
| Aumento (mm) | rueda del ratón | botones −/+ y pellizco |
| Consultar atajos | «Más → Atajos de teclado» | — |

- En el suelo se anda en 2D (4 direcciones respecto a la cámara) y el héroe gira
  hacia donde avanza; al saltar, parábola con estirón al subir y recogida al
  caer; al despegar, impulso y postura de vuelo. Tras aterrizar hay que soltar
  el avance para volver a despegar con turbo.
- El láser va **siempre recto** desde los ojos del héroe hasta el centro de la
  cámara; en «sus ojos» los haces salen de los ojos y convergen en el retículo.
  Si toca un objetivo o el suelo, «Info del horizonte» da su distancia y altura;
  si no, es cielo. El techo de vuelo son **100 km**.
- Al volar deprisa aparecen cono de vapor, anillos de pulso supersónicos (Mach 1
  o turbo) y vórtices laterales en hélice. La capa es una tela Verlet (10×13
  nodos) que cuelga al andar, ondea al saltar y flota al volar tumbado.
- La vista periscópica (sus ojos, prismáticos, telescopio) dibuja **solo** el
  horizonte geométrico, teselado cian/magenta estilo cyberwave; en tercera
  persona no se dibuja ninguna línea de horizonte.

## Info del horizonte y horizonte óptico

- Por defecto: altura de la cámara y del héroe (en tercera persona) o del ojo
  (vista periscópica), distancia al horizonte, visibilidad del medio, línea de
  visión y blanco del láser (distancia, altura y parte oculta). En disco y
  rectángulo, además, borde del mundo en este rumbo y caída del horizonte.
- El **horizonte óptico** es el geométrico/refractado recortado por la
  visibilidad meteorológica del medio (`opticalHorizon` en `core/horizon-view.ts`):
  en los planos siempre manda la visibilidad, y a gran altura también.
- La refracción sale de la **atmósfera estándar (ISA)** a la altura del ojo
  (`core/atmosphere.ts`): a nivel del mar coincide con el oráculo y al subir el
  aire se enrarece y k baja solo (0,17 → 0,12 a 5 km → 0,005 a 50 km). En
  «Ajustes y fórmulas» se ve el aire estándar a esa altura (presión y T).
- Se quitaron Objetivos 1/2, el aumento (deslizador) y el botón «Mirar al
  horizonte»; las fórmulas y la refracción viven plegadas en «Ajustes y fórmulas».

## Aplicado

- Explorar (20 dic): héroe realista con piel 1024 y micro-relieve de tejido,
  capa Verlet, animaciones de trote/salto/despegue, estela supersónica y
  vórtices; cámara en órbita 360° con ratón o palanca derecha; WASD relativo a
  la cámara; salto y despegue; láser recto al centro con medida del blanco.
- Interfaz de videojuego: atajos de teclado en escritorio (poderes, turbo,
  saltar/volar y salida `E`, sin botones estándar ni rótulos; consulta en «Más →
  Atajos de teclado»), botones de solo icono en móvil, dos palancas táctiles.
- Horizonte: fuera la línea artificial en tercera persona; en la vista
  periscópica solo el horizonte geométrico teselado cyberwave. «Info del
  horizonte» nueva, sin objetivos, aumento ni botón de horizonte; horizonte
  óptico según la visibilidad del medio.
- Mapa: escala orbital al 62 % (`MAP_SCALE`), norte fijo sobre el mapa (sin
  botón de centrar al norte), solo zoom con indicador en mm, sin atribución
  «Terrain Tiles · Mapzen / AWS».
- Se mantiene: leyenda nueva solo en escritorio a la derecha, timeline y barra
  inferior ocultas en Explorar, iconos propios de Explorar/Salir.

## Pendiente

Por orden de provecho:

1. Probar en un móvil y una tableta reales (hasta ahora, solo Chromium emulado).
2. Probar en el Pixel real (estaba bloqueado); orientar los objetivos al rumbo
   y contar el relieve en la parte oculta.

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
