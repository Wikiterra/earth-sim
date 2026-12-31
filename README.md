# earth-sim — Three.js

Simulador de la Tierra en el navegador: globo, domo, disco y rectángulo, con
calendario UTC, capas, demos, primera persona con óptica, carta natal y
gematría. Es el relevo de `../earth-sim-archive/earth-sim-godot`, que a su vez porta la web
`../earth-sim-archive/earth-sim-jsgraph` (legacy, publicada y sin desarrollo nuevo).

Estado: **jugable y publicada** en
<https://wikiterra.github.io/earth-sim/>; cada push a `main` la
despliega con GitHub Actions. Interfaz en español, inglés y alemán.

## Abrir

- **Publicada**: <https://wikiterra.github.io/earth-sim/>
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
| A pie | un solo paisaje curvo (radio efectivo R′) para la tercera persona y los prismáticos; de 0 hasta el techo del domo (de 10 a 40 km el suelo local se funde con el mapa del mundo bajo el héroe); en el mar flota con medio cuerpo dentro; héroe humano realista de Character-Studio (`public/hero/hero.glb`, con esqueleto, animado en la app); vuelo automático (2D en el suelo, 3D en el aire); láser que apunta en cualquier dirección; sombra y gnomon; objetivos y fórmulas del horizonte |
| Interfaz (`ui/`) | reloj UTC, deslizador de un día o un año que se reproduce por día, semana, mes o año; unidades métricas o imperiales; K, °C o °F; temas claro/oscuro con contraste AA |
| Demos | Las seis de Godot (Intro, Eclipses, Equinox, DayNight, Poles, Stars) con su reproductor y textos del CSV |
| Carta natal | Rueda, posiciones, aspectos, elementos y gematría; 48 precargados y perfiles propios; **viaja a la fecha del nacimiento** y restaura al salir; efemérides por partes (solo el año necesario) |

## Sol, Luna y hora

La app enseña el Sol y la Luna **reales** (`core/solar.ts`: series de Meeus, ΔT y
tiempo sidéreo), comprobados contra JPL de 1850 a 2100: el Sol se desvía menos de
0,008° (2 s de reloj) y la Luna menos de 0,06°. Por eso el Sol no pasa por
Greenwich a las 12:00 exactas: la ecuación del tiempo lo adelanta o atrasa hasta
16 min (el 22.9.2028 cruza a las 11:52:32 UTC). El modelo simplificado de
`astro.ts` sigue siendo lo que comparan los golden.

El reloj del botón **UTC** rotula cada meridiano con la hora UTC a la que el Sol pasa por él
(12 en Greenwich, 0 en el antimeridiano, creciendo hacia el oeste: en el disco, en sentido horario, como
el reloj del mapa de Gleason) y la aguja señala la hora UTC actual. El selector de zona junto a la hora (UTC, local del navegador o zonas con horario de verano) cambia la hora de la barra y resalta su indicativo `UTC±N` en la segunda fila del reloj (los números siguen siendo la hora UTC del Sol); los enlaces antiguos con desfases fijos (`UTC+2`) siguen valiendo. El tiempo interno y la URL siguen en UTC. Sin fecha en la URL, la app abre en el
momento actual.

La tarjeta de datos da el mediodía solar en Greenwich, salta al próximo eclipse
de Sol o de Luna y avisa fuera de 1850–2100. El domo personal es dorado y el
grande, plateado.

El disco y el rectángulo tienen 3.500 km de grosor con un corte en capas
(densidades del modelo PREM; las capas someras van ampliadas y las cavidades son
ilustrativas). En un eclipse de Sol se dibuja la trayectoria de la sombra
(aproximada, a unos cientos de km) y en el disco la tarjeta compara el Sol visto
con el que daría la luz en línea recta.

Arriba, la fecha UTC (`AAAA-MM-DD HH:MM`) con reproducir/pausa: cada campo se
escribe o se sube y baja con ▲▼. La barra de tiempo tiene el ciclo que se
reproduce (día en 10 s, semana en 20, mes en 30, año en 60), el reloj de 24
husos, «hoy» (vuelve al momento actual y pausa) y el deslizador: las 24 horas con
el ciclo «Día», el año con los demás. A
pie, cambiar de geometría conserva lugar, rumbo y altura; en disco y rectángulo
el suelo es plano.

En el móvil la pantalla queda en la fecha, el menú ☰, el icono de Explorar
(escudo con «S») y el tiempo; todo lo demás está en el menú.

A pie te acompaña el **Capitán Cénit**, héroe de traje amarillo y capa azul de
tela simulada, con controles de videojuego: se arrastra con el botón izquierdo para
mirar, `WASD` mueve, `Espacio` salta y despega, `Mayús` corre (volando, turbo), un
clic derecho enciende o apaga el láser, `B` los prismáticos (zoom en mm)
`M` silencia el sonido, `G` cambia la geometría y `Esc` sale. En móvil, una palanca y tres botones:
saltar (otra vez en el aire, despega), turbo y láser. Para cambiar de sitio, se toca el minimapa y se elige el punto en el mapa entero. Tabla completa en [`docs/VISTAS.md`](docs/VISTAS.md).
El láser mide el blanco (distancia y altura) en «Info del horizonte». El vuelo tiene inercia, arrastre según la densidad
del aire, gravedad y estampido al pasar Mach 1. Al volar
deprisa salen cono de vapor, anillos de pulso supersónicos y vórtices
laterales. La vista periscópica dibuja solo el horizonte geométrico teselado
(estilo cyberwave), sin línea del ojo ni refractada, y el horizonte óptico se
recorta con la visibilidad del medio. El mapa orbital se dibuja al 62 %, con el
norte fijo sobre el mapa, zoom con botones `+`/`−` y sin atribución de teselas. El héroe
es un **humano realista** del maestro MPFB2 de Character-Studio (AI-Creative),
horneado en `public/hero/hero.glb` con su esqueleto (animado por la app), piel
1024, ojos, pelo y cejas CC0 y micro-relieve de tejido; se descarga solo al
entrar a Explorar (ver [`public/hero/README.md`](public/hero/README.md)). Si no
llega, se queda la figura procedural de reserva. En Explorar se ocultan la línea
de tiempo y la barra inferior, y la leyenda solo se enseña en escritorio, en el
lateral derecho. Los mandos están en [`docs/VISTAS.md`](docs/VISTAS.md). Abajo, la barra de cámara da en vivo altura,
posición, cota del terreno y escala;
en órbita la altura es la «vista desde», equivalente a una cámara de 30°. La esfera usa latitud y longitud, y los planos usan km (x, z):

- Rectángulo: origen en 0°, 0°; x al este, z al norte.
- Disco: origen en 0°, 0°; x al este y z al norte por Greenwich (el polo norte
  queda en 0, 10 008). Las distancias solo son exactas desde el polo.

El horizonte depende de la geometría: en la esfera lo pone la curvatura (con
refracción); en disco y rectángulo el suelo es plano, nada queda oculto y el
horizonte es el borde del mundo en la dirección en que se mira. La refracción
sale de la atmósfera estándar (ISA) a la altura del ojo y el horizonte óptico se
recorta con la visibilidad del medio (`core/atmosphere.ts`).

Las vistas, sus tamaños y las mejoras pendientes están en
[`docs/VISTAS.md`](docs/VISTAS.md). La recomendación para Android e iOS, en
[`docs/MOVIL.md`](docs/MOVIL.md). El CSS vive en `ui/styles/`, móvil primero.

## Carta natal

El botón **Carta** abre el panel, que comparte sitio con Parámetros y Tutorial. Al elegir un precargado o calcular un perfil, la
simulación se va al día y la hora del nacimiento y el observador al lugar; **Salir
y volver** restaura la fecha y el lugar anteriores. Cualquier cambio de fecha
(reproducir, deslizador, flechas, calendario) sale del modo Carta y manda la fecha nueva,
igual que en Godot.

Las efemérides no se descargan enteras: `tools/shard-ephemeris.mjs` trocea
`data/ephemeris.bin` en `public/efemerides/<cuerpo>/<año>.bin` (3-14 KB por
fichero) y el navegador pide solo el año de la carta. El binario completo sigue
siendo el oráculo de las pruebas.

## Textos

`i18n/ui.csv` y `demo.csv` vienen de Godot (español e inglés), `web.csv` es de
esta app y `de.csv` añade el alemán para todos. Los lugares y las fechas de los
precargados son datos heredados y no se traducen.

## Qué se mantiene del oráculo

`tests/golden/` y `data/` vienen de `earth-sim-godot` tal cual, con sus hashes en
`data/manifest.json`. No se editan a mano: se sincronizan con

```sh
node tools/sync-from-godot.mjs          # copia y regenera el manifiesto
node tools/sync-from-godot.mjs --check  # falla si algo se desvía
```

## Documentación

- [`AGENTS.md`](AGENTS.md) — contrato para agentes: arquitectura y reglas.
- [`docs/baseline.md`](docs/baseline.md) — medidas de la web publicada y de
  la exportación web de Godot, y el presupuesto que sale de ellas.
- [`data/PROVENANCE.md`](data/PROVENANCE.md) — origen, commit y licencia de cada
  dato.

El relieve del mapa en volumen se ajusta en «Parámetros» → «Relieve del mapa» (0 lo deja liso).

La miniatura de abajo a la izquierda cambia entre la vista realista y la
cartografía.

Al acercarse al mapa (y a pie) se baja elevación detallada de
[Terrain Tiles](https://registry.opendata.aws/terrain-tiles/) (Mapzen en AWS;
[atribución](https://github.com/tilezen/joerd/blob/master/docs/attribution.md)); sin red se
queda con los datos del repo.

Se puede instalar como app (menú «Preferencias» → «Instalar app»; en iPhone, «Añadir a
pantalla de inicio») y abre sin conexión con lo ya visitado.

La URL lleva fecha, lugar, forma y, a pie, rumbo y altura (`?shape=sphere&date=2027-02-06T15:56&at=-35,-60&walk=90,1200`); «Preferencias › Copiar enlace» la copia. Cámara, capas y atmósfera se guardan en el navegador. Los enlaces largos de antes se siguen leyendo.

## Controles

| Dónde | Cómo |
|---|---|
| Mapa | arrastrar gira la vista; Ctrl/Cmd desplaza la superficie; Mayús inclina; dos dedos desplazan; clic mueve el observador y su domo; `N` norte arriba; `R` inicio; flechas mueven; rueda, `+`/`−` o `RePág`/`AvPág` acercan y alejan (botones `+`/`−`; norte fijo en el mapa) |
| A pie | `E` entra y `Esc` sale; arrastrar con el botón izquierdo mira, el derecho enciende y apaga el láser; `WASD` mueve, `Espacio` salta y despega, `Mayús` corre o turbo, `B` prismáticos, `V` sus ojos; móvil: palanca y botones de salto, turbo y láser |
| Tiempo | espacio reproduce; `,` `.` ±1 día (Mayús ±1 hora) |

El relieve del mapa y del suelo sale de `public/terrain/` (ver su `README.md`).

## Licencia

Código bajo [GNU AGPL v3 o posterior](LICENSE): quien lo modifique y lo distribuya
o lo ofrezca por red debe publicar su código con la misma licencia. Los datos y
dependencias de terceros conservan las suyas ([`data/PROVENANCE.md`](data/PROVENANCE.md);
`three` es MIT).
