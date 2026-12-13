# sim — estado único

El equivalente a `sim/sim_state.gd` (`SimState`) de Godot: un único objeto de
estado (fecha, observador, cámara, zoom, capas, demo, carta) del que se derivan
todas las vistas, con `changed` para los suscriptores.

Reglas:

- `sim` no importa `three` ni `world`; es datos + notificación.
- `world` y `ui` leen de `sim`; nadie guarda copias del estado.
- La serialización es la de "Copiar estado" de Godot, para reciclar los estados
  fijados de las capturas y de los golden.

Llega en el **corte 1** (serialización) y se usa en el **corte 2**.
