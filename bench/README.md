# bench — arnés de medida

Una sola orden, mismas condiciones siempre:

```sh
node bench/measure.mjs <url> --label=<nombre> [--width=1280] [--height=760] [--runs=5] [--seconds=12]
node bench/measure.mjs https://wikiterra.github.io/jsgraph/app/fed-wabis/ --label=web-baseline
```

Mide, por corrida y con caché frío:

- **Peso descargado**: bytes codificados y decodificados por red (CDP
  `Network.responseReceived` + `loadingFinished`), número de peticiones.
- **Tiempo hasta la primera vista**: `performance` (`responseEnd`, DCL, `load`),
  LCP si existe y primer fotograma con canvas no vacío (muestreo de píxeles del
  canvas visible; sirve igual para el export de Godot).
- **Heap JS** tras 5 s en reposo (`Page.getAppMetrics` / `Runtime.getHeapUsage`).
- **FPS** muestreado 12 s con `requestAnimationFrame` (media, p10 y p95 del
  fotograma), con la ventana en primer plano.
- **GPU** (modelo) y **hardware/software** del navegador, para que la cifra sea
  interpretable.

Cada corrida escribe `bench/out/<label>-<fecha>.json` (ignorado por git) y la
mediana de las 5 va a la tabla de `docs/linea-base.md`. El JSON es la evidencia;
la tabla, el resumen.

Notas:

- `bench/serve.mjs` sirve una carpeta con cabeceras COOP/COEP opcionales, que es
  lo que necesita la exportación web de Godot con hilos.
- No se mide con caché caliente ni con la pestaña en segundo plano: el script
  exige primer plano y avisa si el navegador se va a otro sitio.
- Las cifras no se reutilizan entre máquinas. Si cambia el hardware o el
  navegador, se anota una fila nueva con su fecha.
