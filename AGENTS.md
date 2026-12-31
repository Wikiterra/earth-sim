# AGENTS.md — contrato de continuación

Punto de entrada para **cualquier** agente que trabaje en este repo. Es
independiente del arnés (OpenCode, Claude Code, Codex, lo que venga).

> **El repo es la fuente de verdad.** No ves la conversación del agente
> anterior. Si algo no está en `git` ni en el ROADMAP central
> (`AgenticHub/workspaces-dashboard/working/ROADMAP.md`), el siguiente no lo sabe.
>
> **Estado centralizado.** El trabajo abierto y su prioridad viven en
> `ROADMAP.md`; el arranque (puertos, reglas, pendiente) en `HANDOFF.md` y el
> registro en `JOURNAL.md`, los tres en `AgenticHub/workspaces-dashboard/working/`.
> Este repo no tiene handoff ni journal propios.

Se sigue el [estándar de ingeniería](https://github.com/David7ce/AgenticHub/blob/main/STANDARDS.md)
común a los proyectos; donde este fichero diga otra cosa, manda este fichero.

## Al empezar

1. Lee este fichero.
2. Lee `brief --project "Earth Sim"` desde `D:\Workspaces`:
   `node AgenticHub/agent-hub/hubctl/hubctl.mjs brief --project "Earth Sim"`.
3. `git status` y `git log -5`. Si el repo no coincide con lo que dice el
   ROADMAP, manda el repo: corrige el ROADMAP antes de tocar código.
4. `pnpm install` si hace falta, y `pnpm test`.

## Al terminar

1. `pnpm test`, `pnpm typecheck`, `pnpm lint`. Si tocaste algo visual o de
   rendimiento, además `pnpm bench` y mira el resultado (no vale solo el test).
2. Lo abierto va al `ROADMAP.md` central: siguiente paso o bloqueo escrito.
3. Una línea arriba del todo en `JOURNAL.md` central: qué cambió y qué se
   verificó.
4. Commit en `main`. **El push es una acción aparte que aprueba el dueño.**
5. Si te interrumpen, la línea del journal dice qué queda sin commitear y la
   orden exacta para seguir.

## Qué es este repo

Port a **Three.js** de `earth-sim-godot` (Godot 4.7), que a su vez porta la web
`earth-sim-jsgraph`. Sustituye a la versión Godot —no convive con ella— e
integra todo: domo/disco/rectángulo, calendario UTC, demos, primera persona con
óptica, capas, i18n ES/EN/DE, carta natal con perfiles y 48 precargados, casas
Placidus, estrellas fijas y gematría.

```
core/     matemática pura, float64, km, z-up. Sin three, sin DOM, sin estado.
sim/      estado único de la simulación + suscriptores (equivalente a SimState).
world/    única frontera con three y Vector3 (escena, materiales, capas, LOD).
ui/       DOM: HUD, calendario, capas, tarjetas, editor de perfiles, i18n.
data/     datos heredados de Godot tal cual (ver data/PROVENANCE.md).
i18n/     fuentes CSV de textos ES/EN (heredadas de Godot) y DE.
tests/    Vitest contra los golden (tests/golden/) y Playwright de estados fijados.
bench/    arnés de medida (peso, heap, FPS, primera vista).
docs/     línea base, presupuesto y decisiones.
tools/    utilidades de sincronización y generación.
```

## Reglas duras

- **Manda el oráculo.** `tests/golden/*.json` (Godot) y
  `earth-sim-jsgraph/packages/jsgraph-vendor/src/core/physics.ts` son la
  referencia numérica. No se cambian constantes ni se "mejora" una fórmula sin
  regenerar el golden y explicar por qué.
- **Dos cielos** (18 dic): `MODEL_SKY` (heredado, lo comparan los golden) y
  `REAL_SKY` (`core/solar.ts`, lo que enseña la app). Un cambio en el real se
  valida con `tests/solar.test.ts` contra las efemérides JPL.
- **No se inventan cifras.** Peso, memoria, FPS y primera vista salen de
  `bench/`. El presupuesto está en `docs/baseline.md`; si no hay medida, no
  hay afirmación.
- **Arquitectura fijada (12 dic):** `core/` no importa `three`; `sim` es el
  único estado; `world` es la única frontera a `Vector3`; `ui` aparte. Three
  solo en `world` y render. Esfera con LOD, `InstancedMesh` para estrellas y
  puntos, texturas por niveles y sin posproceso por defecto. ESLint lo comprueba
  para `core/`.
- **Efemérides por partes**: `data/ephemeris.bin` (10,5 MB) es el oráculo de las
  pruebas, **no** se sirve al navegador. La app pedirá *shards* por cuerpo y
  ventana de años y los cacheará; nada se descarga hasta abrir la carta.
- **Los datos y sus licencias no se tocan**: GeoNames CC BY 4.0, efemérides
  JPL (dominio público), BSC5, Noto OFL. Ver `data/PROVENANCE.md`.
- **Trampas heredadas de Godot** (no repetirlas):
  - Disco y rectángulo comparten una normal por cara: el día/noche va en el
    shader por punto subsolar, no con una luz real. Luz real solo en esfera y
    Walk.
  - En el globo, "arriba" no es Y: el cielo de caminata toma el cenit del
    observador.
  - Sol, luna y estrellas del cielo son discos pintados en el fragment, no
    esferas.
  - El agua solo ondula en Walk; en órbita el globo va limpio.
  - El gnomon se coloca en km de escena, no en metros geodésicos.
- **Idioma**: el código en inglés (ficheros, identificadores, clases CSS,
  parámetros de URL y claves guardadas); comentarios, documentación y commits
  en español, los commits imperativos con área (`core:`, `world:`, `ui:`, `bench:`, `docs:`, `feat:`, `fix:`).
  LF siempre (`.gitattributes`).

## Verificación

```sh
pnpm test         # Vitest contra los golden
pnpm test:e2e     # humo de Playwright sobre la build (arranque, selector de zona, menú móvil)
pnpm typecheck
pnpm lint
pnpm dev          # abre la app
pnpm bench        # peso, heap, FPS y primera vista (Chromium, frío)
```

- Nada visual se da por bueno con tests: abre la app y míralo.
- Estado fijable por URL (`?state=<json>` y `?demo=<n>`) para que una captura
  sea reproducible. Mismo JSON que "Copiar estado" de Godot.
- Las cifras de rendimiento se miden en Chromium (escritorio 1280×760 y móvil
  emulado 390×844), caché frío, 5 repeticiones y mediana, con el hardware
  anotado en `docs/baseline.md`.
