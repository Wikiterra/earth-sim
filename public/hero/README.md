# `public/hero/hero.glb` — Capitán Cénit realista

Modelo del héroe de Explorar, hecho a partir del maestro realista de
**Character-Studio** (`David7ce-user\AI-Creative\Character-Studio`, horneado
con Blender 4.4 + MPFB2). No se carga al abrir la app: se pide al entrar a
Explorar (`world/hero.ts`); mientras llega, o si falla, se ve la figura
procedural de reserva.

## Contenido

Un solo GLB de 1,8 MB con dos mallas estáticas que comparten materiales y
texturas (sin esqueleto, sin morph targets):

- `stand`: de pie, brazos a los lados (suelo y flotar).
- `fly`: volando, brazos por delante, piernas juntas y punteras estiradas
  (se tumba con la figura al avanzar por el aire).

Materiales: `hero-suit` (amarillo), `hero-blue` (guantes, botas y trusa),
`hero-skin` (mapa de piel en cabeza y cuello), `hero-eye`, `hero-hair`,
`hero-brows` y `hero-lashes`. La capa, el cinturón y el sol del pecho se añaden
en `world/hero.ts`.

- Género, complexión y cara: estados del editor de Character-Studio
  (`gender=1`, `athletic`, `tall`, `adult`, `defined`, `inverted`).
- Texturas del maestro: piel `toigo_light_skin_male_bronze`, ojos `brown`,
  pelo `short01`, cejas `eyebrow001`, pestañas `eyelashes01`; todas **CC0** de
  MakeHuman / MPFB2 (ver `out/bake/assets/manifest.json` de Character-Studio y
  `docs/appearance-assets.md`).
- Altura normalizada: 1,86 m; pies en el origen; mira hacia −Z en three.js.

## Regenerar

1. En `AI-Creative\Character-Studio`, con Blender 4.4 + MPFB2 y los paquetes de
   MakeHuman instalados:

   ```powershell
   .\venv\Scripts\charstudio.exe bake-base --out out/bake/master.glb --appearance
   ```

2. En `earth-sim`:

   ```powershell
   # Redimensiona las texturas (512/256, JPEG para piel y ojos, PNG con alfa para pelo/cejas/pestañas)
   D:\Workspaces\David7ce-user\AI-Creative\Character-Studio\venv\Scripts\python.exe tools\prep-hero-textures.py
   # Aplica estados, colores, poses y exporta el GLB (Blender 4.4; no necesita add-on)
   & "C:\Program Files\Blender Foundation\Blender 4.4\blender.exe" -b --python tools\build-hero.py
   ```

3. `pnpm test` (comprueba que el GLB trae `stand` y `fly` y no pasa de 2,5 MB)
   y `pnpm bench` (el héroe no entra en la carga inicial de la app).

`world/hero-profile.ts` sigue teniendo la paleta y la complexión de la figura
procedural de reserva, sacadas de `docs/design/hero-genome.json`.
