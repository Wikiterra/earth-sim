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

Llega en el **corte 1**.
