# world — three y nada más

Única frontera con `three` y `Vector3`: escena, cámara, materiales, shaders,
LOD, `InstancedMesh` de estrellas y puntos, capas, y los cuatro escenarios
(domo, disco, rectángulo, esfera).

Reglas:

- `three` se importa **solo** aquí (y en el arranque de render que viva aquí).
- Nada de estado propio: lo que se dibuja sale de `sim` + `core`.
- Sin posproceso por defecto; texturas por niveles; el agua solo ondula en Walk.

Llega en el **corte 2**.
