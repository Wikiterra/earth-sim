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
| Órbita | mirar el mundo entero | barra superior (menú de demos, dock, carta natal y fecha), escena, barra de tiempo, `−` Explorar `+`, miniatura de mapa, escala y barra de cámara, norte fijo sobre el mapa, tarjeta «Info» arriba a la derecha; sin brújula ni atribución |
| Explorar, tercera persona | andar, saltar y volar | paisaje, héroe, mira, leyenda, «Info del horizonte» y minimapa (escritorio) |
| Explorar, sus ojos | medir el horizonte | paisaje, panel Horizonte, horizonte geométrico, haces que convergen en la mira |
| Prismáticos | ver lejos | marco de dos lentes, horizonte geométrico y zoom en mm (rueda, pellizco o deslizador) |
| Paneles | carta, parámetros, tutorial, capas, atajos, preferencias | hoja sobre la escena; una a la vez |

### Móvil (vertical y apaisado)

```
Órbita                      Explorar
┌──────────────────────┐    ┌──────────────────────┐
│ fecha ▾           ☰  │    │ minimapa          ☰  │
│                  (i) │    │       paisaje        │
│        mundo         │    │         ◎            │
│                [🛡]  │    │        héroe  (láser)│
│ ▶ ──●─────────── Día │    │ (palanca)   (⚡) (↑) │
└──────────────────────┘    └──────────────────────┘
```

- Sin barra superior: la fecha y ☰ flotan sobre la escena.
- En órbita, la fecha se toca para abrir sus campos, el reloj y «hoy»; «i» despliega
  la leyenda; ☰ guarda «Instalar app», demos, capas, geometría, simulación,
  «Preferencias», mapa y carta. Los atajos de teclado no salen con el dedo, y la
  escala y la posición de la cámara son solo de pantallas grandes.
- En Explorar solo quedan el minimapa, ☰ y los mandos. ☰ hace de «Start», en este
  orden: «Salir» en la cabecera, fecha, «Info del horizonte», capas, geometría,
  simulación, «Preferencias» e «Instalar app».
- Con zoom, arriba, entre el minimapa y ☰: el deslizador y una «i» con la «Info
  del horizonte».
- `ui/compact.ts` mueve las mismas piezas al menú y las devuelve en tablet y PC.

### Explorar en escritorio

Marca y fecha arriba, «Info del horizonte» a la izquierda, leyenda a la derecha,
minimapa abajo a la izquierda y la mira en el centro. Ningún botón de mando; un
rótulo dice unos segundos qué hace cada botón del ratón.

## Mandos a pie

| Acción | Teclado y ratón | Táctil |
|---|---|---|
| Entrar / salir | `E` / `Esc` | muñeco / ☰ «Salir» |
| Mirar | arrastrar con el botón izquierdo | arrastrar |
| Moverse | `WASD` o flechas | palanca |
| Saltar y despegar | `Espacio` | botón de la doble flecha; otra vez en el aire, despega |
| Correr / turbo | `Mayús` | botón del rayo (enciende y apaga) |
| Cambiar de sitio | clic en el minimapa y dos en el punto del mapa entero (rueda: ampliar) | tocar el minimapa y dos veces el punto (dos dedos: ampliar) |
| Láser | botón derecho (enciende y apaga) | botón del láser (enciende y apaga) |
| Prismáticos y aumento | `B`, rueda (mm) | pellizco, deslizador en el panel |
| Sus ojos | `V` | pellizco |
| Sonido | `M`, o en «Preferencias» | en «Preferencias» |
| Geometría del mundo | `G` | ☰ |

Sin botones en pantalla con teclado; con el dedo, una palanca y tres botones de icono.
Turbo y láser no se mantienen: así el pulgar queda libre para mirar.

## Vuelo

- El empuje del héroe es ficticio; el resto, no (`core/flight.ts`): arrastre
  proporcional a la densidad del aire (atmósfera estándar) y a v², gravedad al
  subir o picar, inercia, caída libre con velocidad límite de 55 m/s y velocidad
  del sonido según la temperatura. A nivel del mar: unos 65 m/s, 480 m/s con turbo.
- Sin avance, frena hasta quedar flotando.
- En pantalla: km/h y Mach. La cámara se retrasa al acelerar, alabea en los
  giros, abre el campo de visión con la velocidad y se sacude al pasar Mach 1 y
  al aterrizar fuerte.
- La estela crece poco a poco con la velocidad: cintas de vapor, aros y líneas de
  aire. Al meter el turbo hay un destello y un tirón de cámara; al pasar Mach 1,
  una onda.
- Al caer: polvo y terrones según la fuerza y, desde unos 30 m/s, destello y suelo
  agrietado donde cayó. En el agua, gotas y un anillo de espuma.
- Con «reducir movimiento» en el sistema no hay sacudidas, tirones ni destellos.
- Hay nubes a unos 2 km que se pueden atravesar.

## Sonido

Todo se genera con Web Audio (`world/sound.ts`), sin ficheros: viento según la
velocidad y la densidad del aire, agua a ras de mar, láser, pisadas, golpe al
aterrizar y estampido. Empieza tras el primer clic o tecla y se puede silenciar.

## Cámara, giros y nubes

- La cámara orbita 360° alrededor del héroe, que se queda quieto; se vuelve al
  avanzar o disparar (`core/hero-turn.ts`). En el aire vira con arco e inclina.
- Las animaciones son clips de `Character-Studio/scripts/hero_clips.py`.
- Las nubes van por latitud y longitud (`core/clouds.ts`): las mismas en el
  globo, el minimapa y Explorar. Capa «Nubes». Son ilustrativas.

## Agua y aire

- Olas con reflejo del cielo según Fresnel y destello del sol; volando a ras,
  salpicaduras y una estela en V con el ángulo de Kelvin (19,47°).
- Bruma de Koschmieder según la visibilidad del medio (`core/water.ts`).
- Las olas imitan el comportamiento; no es una simulación de fluidos.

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

- Explorar como juego (20 dic): cursor capturado, `Esc` para salir, teletransporte (quitado después)
  con doble clic, una palanca y dos botones en móvil, solo prismáticos, láser que
  converge en la mira, mapa circular menor y paréntesis de las fórmulas dibujados
  por CSS (no dependen de la fuente).

- Explorar (20 dic): héroe realista con piel 1024 y micro-relieve de tejido,
  capa Verlet, animaciones de trote/salto/despegue, estela supersónica y
  vórtices; cámara en órbita 360° con ratón o palanca derecha; WASD relativo a
  la cámara; salto y despegue; láser recto al centro con medida del blanco.
- Interfaz de videojuego: atajos de teclado en escritorio (poderes, turbo,
  saltar/volar y salida `E`, sin botones estándar ni rótulos; consulta en «Más →
  Atajos de teclado»), botones de solo icono en móvil.
- Horizonte: fuera la línea artificial en tercera persona; en la vista
  periscópica solo el horizonte geométrico teselado cyberwave. «Info del
  horizonte» nueva, sin objetivos, aumento ni botón de horizonte; horizonte
  óptico según la visibilidad del medio.
- Mapa: escala orbital al 62 % (`MAP_SCALE`), norte fijo sobre el mapa (sin
  botón de centrar al norte), solo zoom con indicador en mm, atribución de Terrain Tiles
  en «Preferencias».
- Se mantiene: leyenda nueva solo en escritorio a la derecha, timeline y barra
  inferior ocultas en Explorar, iconos propios de Explorar/Salir.

## Pendiente

Por orden de provecho:

1. Probar en una tableta real y en el Pixel 9 la instalación, el modo sin conexión
   y el giro vertical/horizontal (la app ya se probó en el Pixel 9 el 30 dic).
2. Repasar solapes y áreas táctiles en móvil vertical y apaisado, y revisar los
   textos ES/EN/DE que quedaron de controles retirados.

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
