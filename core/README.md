# core — matemática pura

Port de `earth-sim-godot/core/*.gd` a TypeScript: vectores, unidades, geografía,
física y refracción, fechas UTC, astronomía, efemérides, estrellas fijas, carta
natal (casas Placidus), gematría, perfiles, cronología de demos, óptica, terreno
y walker.

Reglas:

- Sin `three`, sin DOM, sin estado global mutable. Todo función o clase con
  entradas explícitas y salida tipada.
- `float64` y las mismas constantes que el oráculo. ESLint prohíbe importar
  `three`, `sim`, `world` y `ui` desde aquí.
- Cada módulo entra con su prueba contra `tests/golden/` en el mismo corte.

## Estado (corte 1)

Hecho, con oráculo en verde:

- `constants.ts`, `vec3.ts`, `geo.ts`, `physics.ts` — núcleo numérico de la web
  (`earth-sim-jsgraph`), copiado con su permiso de origen y sin el puente a
  `globalThis`. Pasan las 8 familias de `tests/golden/physics.json`.
- `fechas.ts` — fecha de la simulación (días desde el 1.1.2017 UTC, partes,
  edad lunar). Mismos casos que `run.gd::_test_sim_date`.
- `efemerides.ts` — lector del binario con Lagrange de 6 puntos; reproduce las
  732 referencias de `ephemeris_ref.json` con error ≤ 1″.

Pendiente: `astro`, `geometria-mundo`, `diagrama`, `estrellas-fijas`, `carta`,
`gematria`, `perfiles`, `demos`, `optica`, `terreno` y `walker`.
