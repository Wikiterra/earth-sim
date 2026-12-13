# data — datos heredados de Godot

Todo lo de esta carpeta viene de `../earth-sim-godot` en el commit
`3c330bc` y es de **solo lectura** aquí. `data/manifest.json` guarda el sha256
de cada fichero; `node tools/sync-from-godot.mjs --check` falla si algo se
desvía.

| Fichero | Qué es | Tamaño |
|---|---|---|
| `ephemeris.bin` | float32 LE, por cuerpo y muestra `[lon, lat]` aparentes geocéntricas. **Oráculo de las pruebas; no se sirve al navegador.** | 10,5 MB |
| `ephemeris.json` | cabecera del binario: rango válido, `offset`/`step_days`/`count` por cuerpo | 1,7 KB |
| `delta_t.json` | ΔT = TT − UT en segundos, 1 enero de cada año 1800-2101 | 2,4 KB |
| `cities.json` | ciudades con coordenadas y zona horaria | 1,8 MB |
| `stars.json` | estrellas fijas (BSC5 reducido) | 87 KB |
| `historical.json` | datos históricos de la carta | 82 KB |
| `ciphers.json` | los 17 cifrados de gematría | 8,4 KB |

Generación original: `earth-sim-godot/tools/README-datos.md`
(`gen-ephemeris.py`, `gen-cities.py`, `gen-stars.py`, `gen-ciphers.py`,
`gen-historical.py`). Si hay que regenerar, se hace allí y luego se sincroniza.

## Licencias

- **Efemérides**: JPL DE440 (dominio público, NASA/JPL). Quirón: SPK generado con
  la API de Horizons (JPL). ΔT: modelo de skyfield (Stephenson-Morrison-Hohenkerk
  + tablas IERS).
- **GeoNames**: CC BY 4.0 (ciudades).
- **BSC5** (Yale Bright Star Catalogue): uso libre con atribución.
- **Noto Sans Symbols / Symbols 2**: SIL OFL 1.1 (glifos de la carta, se copiarán
  en `ui/fonts/` al llegar el corte 5).
