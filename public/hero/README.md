# `public/hero/hero.glb` — Capitán Cénit realista

Modelo del héroe de Explorar, hecho a partir del maestro realista de
**Character-Studio** (`David7ce-user\AI-Creative\Character-Studio`, horneado
con Blender + MPFB2; probado en 4.4.3 y 5.3.1). No se carga al abrir la app: se pide al entrar a
Explorar (`world/hero.ts`); mientras llega, o si falla, se ve la figura
procedural de reserva.

## Contenido

Un solo GLB de 2,1 MB con una malla, su esqueleto (163 huesos) y los clips
`idle`, `walk`, `run`, `rise`, `fall`, `land`, `hover`, `fly` y `turbo`. Los clips
se editan en `AI-Creative/Character-Studio/scripts/hero_clips.py` (Blender);
`tools/build-hero.py` los hornea aquí y `world/hero-rig.ts` los mezcla.
El torso se reparte en tres vértebras (la pelvis gira contra los hombros al caminar
y correr), las clavículas siguen el braceo, las muñecas se relajan y el idle respira
y reparte el peso. (Se probó cerrar los dedos y se descartó: los dedos finos de MPFB
parecen garras al doblarse.)

Materiales: `hero-suit` (amarillo), `hero-blue` (guantes, botas y trusa),
`hero-skin` (mapa de piel 1024 en cabeza y cuello), `hero-eye`, `hero-hair`,
`hero-brows` y `hero-lashes`. El traje y los azules llevan un mapa normal de
tejido tileable (`fabric-normal.png`, 256, repetido 14 veces sobre el UV del cuerpo)
que les da un micro-relieve fino, no manchas grandes. La capa
(tela Verlet en `world/cape.ts`), el cinturón, el sol del pecho y la estela de
velocidad (`world/speed-effects.ts`) se añaden en `world/`.

- Género, complexión y cara: estados del editor de Character-Studio
  (`gender=1`, `athletic`, `tall`, `adult`, `defined`, `inverted`).
- Texturas del maestro: piel `toigo_light_skin_male_bronze`, ojos `brown`,
  pelo `short01`, cejas `eyebrow001`, pestañas `eyelashes01`; todas **CC0** de
  MakeHuman / MPFB2 (ver `out/bake/assets/manifest.json` de Character-Studio y
  `docs/appearance-assets.md`).
- Altura normalizada: 1,86 m; pies en el origen; mira hacia −Z en three.js.

## Regenerar

1. En `AI-Creative\Character-Studio`, con Blender 4.4 o 5.3 + MPFB2 y los paquetes de
   MakeHuman instalados:

   ```powershell
   .\venv\Scripts\charstudio.exe bake-base --out out/bake/master.glb --appearance
   ```

2. En `earth-sim`:

   ```powershell
   # Redimensiona las texturas (piel 1024 JPEG, ojos 256, pelo 512 y cejas/pestañas 256 PNG con alfa)
   # y genera el mapa normal de tejido fabric-normal.png (256, tileable)
   D:\Workspaces\David7ce-user\AI-Creative\Character-Studio\venv\Scripts\python.exe tools\prep-hero-textures.py
   # Aplica estados, colores y reposo, y exporta el GLB (Blender 4.4 o 5.3; no necesita add-on)
   & "C:\Program Files\Blender Foundation\Blender 5.3\blender.exe" -b --python tools\build-hero.py
   ```

3. `pnpm test` (comprueba que el GLB trae el esqueleto y no pasa de 2,5 MB)
   y `pnpm bench` (el héroe no entra en la carga inicial de la app).

`world/hero-profile.ts` sigue teniendo la paleta y la complexión de la figura
procedural de reserva, sacadas de `docs/design/hero-genome.json`.

## Pendiente

El borde entre traje y azul (trusa, botas, guantes) sale en dientes de sierra: viene
de la resolución de la malla de MPFB (~3 cm por fila), no de la clasificación. Un
corte limpio pide partir la malla con planos (bisect) antes de repartir materiales.
