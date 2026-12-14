# Publicar

La app es un sitio estático: `pnpm build` deja todo en `dist/` y GitHub Pages lo
sirve. `base: "./"` en `vite.config.ts` hace que funcione bajo
`/<repo>/` sin tocar rutas.

## Puesta en marcha (una vez)

1. Crear el repo vacío **`Wikiterra/earth-sim-threejs`** (privado o público; con
   Pages privado hace falta plan de pago).
2. Primer push:

   ```sh
   git remote add origin git@github-c432.com:Wikiterra/earth-sim-threejs.git
   git push -u origin main
   ```

3. En **Settings → Pages**, poner *Source* en **GitHub Actions** (no en
   «Deploy from a branch»).
4. El trabajo `Deploy a GitHub Pages` (`.github/workflows/deploy.yml`) corre en
   cada push a `main`: instala, pasa las pruebas, compila y publica.
5. La URL queda en la pestaña *Actions* del despliegue y en *Settings → Pages*:
   `https://<org>.github.io/earth-sim-threejs/`.

## Qué viaja y qué no

- `data/` (oráculo y datos) y `tests/golden/` están versionados.
- `public/efemerides/` **no** está versionado: lo genera `prebuild` desde
  `data/ephemeris.bin` en cada build (3.612 ficheros, ~12 MB de salida).
- `bench/out/` y `dist/` quedan fuera de git.

## Comprobación previa

```sh
pnpm test && pnpm build
node bench/serve.mjs dist --port=8801 --gzip
# abrir http://127.0.0.1:8801/ y recorrer las tres formas, una demo y una carta
```
