// Arnés de medida. Ver bench/README.md.
//
// Usa Playwright (Chromium) por CDP: peso de red, heap, FPS y primera vista.
// No importa nada del proyecto: mide una URL, sea la web publicada, el export
// de Godot o (en el corte 2) la app de este repo.
//
// El peso sale de Resource Timing (transferSize/encodedBodySize/decodedBodySize),
// que es lo que de verdad viajó; CDP se usa para la lista de peticiones y el
// heap. En esta máquina el shell headless cae a SwiftShader, así que por defecto
// se mide **con ventana** (headful) para usar la GPU de verdad.

import { chromium } from "playwright";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = join(ROOT, "bench", "out");

function arg(nombre, porDefecto) {
  const prefijo = `--${nombre}=`;
  const encontrado = process.argv.find((a) => a.startsWith(prefijo));
  return encontrado ? encontrado.slice(prefijo.length) : porDefecto;
}

const url = process.argv[2];
if (!url || url.startsWith("--")) {
  console.error(
    "uso: node bench/measure.mjs <url> --label=<nombre> [--width=1280] [--height=760] [--runs=5] [--seconds=12] [--headless=0] [--mobile=0]",
  );
  process.exit(2);
}

const label = arg("label", "medida");
const width = Number(arg("width", "1280"));
const height = Number(arg("height", "760"));
const runs = Number(arg("runs", "5"));
const seconds = Number(arg("seconds", "12"));
const mobile = arg("mobile", "0") === "1";
const headless = arg("headless", "0") === "1";

const mediana = (valores) => {
  const limpios = valores.filter((v) => Number.isFinite(v));
  if (limpios.length === 0) return Number.NaN;
  const orden = [...limpios].sort((a, b) => a - b);
  const medio = Math.floor(orden.length / 2);
  return orden.length % 2 ? orden[medio] : (orden[medio - 1] + orden[medio]) / 2;
};

/** Primer fotograma en el que el canvas más grande tiene píxeles no uniformes. */
const PRIMER_FOTOGRAMA = `(() => new Promise((listo) => {
  const canvas = [...document.querySelectorAll('canvas')].sort((a, b) => b.width * b.height - a.width * a.height)[0];
  if (!canvas) { listo(null); return; }
  const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
  const ctx2d = gl ? null : canvas.getContext('2d', { willReadFrequently: true });
  if (!gl && !ctx2d) { listo(null); return; }
  const glBuf = new Uint8Array(4);
  const volcado = document.createElement('canvas');
  volcado.width = 32;
  volcado.height = 32;
  const vctx = volcado.getContext('2d', { willReadFrequently: true });
  const fin = performance.now() + 20000;
  const revisar = () => {
    try {
      if (gl) {
        gl.readPixels(Math.floor(canvas.width / 2), Math.floor(canvas.height / 2), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, glBuf);
        if (glBuf[0] + glBuf[1] + glBuf[2] > 8) { listo(performance.now()); return; }
      } else {
        vctx.drawImage(canvas, 0, 0, 32, 32);
        const datos = vctx.getImageData(0, 0, 32, 32).data;
        const primero = [datos[0], datos[1], datos[2], datos[3]].join();
        for (let i = 4; i < datos.length; i += 4) {
          if ([datos[i], datos[i + 1], datos[i + 2], datos[i + 3]].join() !== primero) {
            listo(performance.now());
            return;
          }
        }
      }
    } catch {}
    if (performance.now() > fin) { listo(null); return; }
    requestAnimationFrame(revisar);
  };
  requestAnimationFrame(revisar);
}))()`;

const MUESTREO_FPS = `(() => new Promise((listo) => {
  const tiempos = [];
  let ultimo = performance.now();
  const fin = ultimo + ${seconds * 1000};
  const paso = (ahora) => {
    tiempos.push(ahora - ultimo);
    ultimo = ahora;
    if (ahora < fin) requestAnimationFrame(paso);
    else listo(tiempos.slice(1));
  };
  requestAnimationFrame(paso);
}))()`;

async function correr(indice) {
  const browser = await chromium.launch({
    headless,
    args: [
      "--enable-precise-memory-info",
      "--force-device-scale-factor=1",
      "--disable-background-timer-throttling",
      "--disable-renderer-backgrounding",
      "--ignore-gpu-blocklist",
    ],
  });
  const contexto = await browser.newContext({
    viewport: { width, height },
    deviceScaleFactor: 1,
    isMobile: mobile,
    hasTouch: mobile,
    locale: "es-ES",
    timezoneId: "UTC",
    userAgent: mobile
      ? "Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36"
      : undefined,
  });
  const pagina = await contexto.newPage();

  const peticiones = new Map();
  const cdp = await contexto.newCDPSession(pagina);
  await cdp.send("Network.enable");
  await cdp.send("Performance.enable");

  cdp.on("Network.requestWillBeSent", (e) => {
    peticiones.set(e.requestId, { url: e.request.url, tipo: e.type });
  });
  cdp.on("Network.loadingFailed", (e) => {
    const p = peticiones.get(e.requestId);
    if (p) p.fallo = e.errorText;
  });

  const inicio = Date.now();
  await pagina.goto(url, { waitUntil: "load", timeout: 120_000 });
  const msHastaLoad = Date.now() - inicio;

  const marcado = await pagina.evaluate(() => performance.getEntriesByName("earthsim:primer-fotograma")[0]?.startTime ?? null);
  const primerFotograma = marcado ?? (await pagina.evaluate(PRIMER_FOTOGRAMA));
  await pagina.waitForTimeout(5000); // deja reposar: shaders, texturas, cachés
  await pagina.bringToFront();

  const rendimiento = await pagina.evaluate(() => {
    const recursos = performance.getEntriesByType("resource").map((e) => ({
      url: e.name,
      transfer: e.transferSize || 0,
      codificado: e.encodedBodySize || 0,
      decodificado: e.decodedBodySize || 0,
    }));
    const nav = performance.getEntriesByType("navigation")[0];
    return {
      recursos,
      nav: nav
        ? {
            transfer: nav.transferSize || 0,
            codificado: nav.encodedBodySize || 0,
            decodificado: nav.decodedBodySize || 0,
            responseEnd: nav.responseEnd,
            domContentLoaded: nav.domContentLoadedEventEnd,
            load: nav.loadEventEnd,
          }
        : null,
      paint: performance.getEntriesByType("paint").map((e) => ({ name: e.name, start: e.startTime })),
      lcp: performance.getEntriesByType("largest-contentful-paint").at(-1)?.startTime ?? null,
    };
  });

  const heap = await cdp.send("Runtime.getHeapUsage").catch(() => null);
  const metricasCdp = await cdp.send("Performance.getMetrics").catch(() => ({ metrics: [] }));
  const gpu = await pagina.evaluate(() => {
    const canvas = document.createElement("canvas");
    const gl = canvas.getContext("webgl2") || canvas.getContext("webgl");
    if (!gl) return "sin WebGL";
    const info = gl.getExtension("WEBGL_debug_renderer_info");
    const renderer = info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
    const vendor = info ? gl.getParameter(info.UNMASKED_VENDOR_WEBGL) : gl.getParameter(gl.VENDOR);
    return `${vendor} / ${renderer}`;
  });

  const fotogramas = await pagina.evaluate(MUESTREO_FPS);
  const duraciones = fotogramas.filter((d) => d > 0 && d < 1000);
  const ordenadas = [...duraciones].sort((a, b) => a - b);
  const fps = 1000 / mediana(duraciones);

  const valor = (nombre) => metricasCdp.metrics.find((m) => m.name === nombre)?.value ?? null;
  const suma = (clave) =>
    rendimiento.recursos.reduce((s, r) => s + r[clave], 0) + (rendimiento.nav?.[clave] ?? 0);

  return {
    indice,
    url,
    label,
    viewport: { width, height, mobile, headless },
    codificado: suma("codificado"),
    decodificado: suma("decodificado"),
    transferido: suma("transfer"),
    peticiones: rendimiento.recursos.length + 1,
    peticionesGrandes: [...rendimiento.recursos]
      .filter((r) => r.codificado > 100_000)
      .sort((a, b) => b.codificado - a.codificado)
      .slice(0, 10),
    fallidas: [...peticiones.values()].filter((p) => p.fallo).map((p) => ({ url: p.url, error: p.fallo })),
    msHastaLoad,
    primerFotogramaMs: primerFotograma,
    nav: rendimiento.nav,
    paint: rendimiento.paint,
    lcp: rendimiento.lcp,
    heapUsadoMB: heap ? heap.usedSize / 1024 / 1024 : null,
    nodos: valor("Nodes"),
    fotogramasMuestreados: duraciones.length,
    fps,
    msPorFotograma: { mediana: mediana(duraciones), p95: ordenadas[Math.floor(ordenadas.length * 0.95)] ?? null },
    gpu,
  };
}

await mkdir(OUT, { recursive: true });

const corridas = [];
for (let i = 0; i < runs; i += 1) {
  process.stdout.write(`corrida ${i + 1}/${runs}… `);
  const r = await correr(i);
  corridas.push(r);
  console.log(
    `${(r.codificado / 1024).toFixed(0)} KB · ${r.fps.toFixed(1)} fps · heap ${r.heapUsadoMB?.toFixed(0) ?? "?"} MB · ` +
      `canvas ${r.primerFotogramaMs?.toFixed(0) ?? "?"} ms (load ${r.msHastaLoad} ms)`,
  );
}

const resumen = {
  label,
  url,
  viewport: { width, height, mobile, headless },
  cuando: new Date().toISOString(),
  corridas: runs,
  mediana: {
    codificadoKB: mediana(corridas.map((c) => c.codificado)) / 1024,
    decodificadoKB: mediana(corridas.map((c) => c.decodificado)) / 1024,
    transferidoKB: mediana(corridas.map((c) => c.transferido)) / 1024,
    peticiones: mediana(corridas.map((c) => c.peticiones)),
    msHastaLoad: mediana(corridas.map((c) => c.msHastaLoad)),
    primerFotogramaMs: mediana(corridas.map((c) => c.primerFotogramaMs)),
    primeraPinturaMs: mediana(corridas.map((c) => c.paint.find((p) => p.name === "first-contentful-paint")?.start)),
    heapUsadoMB: mediana(corridas.map((c) => c.heapUsadoMB)),
    fps: mediana(corridas.map((c) => c.fps)),
    msPorFotogramaMediana: mediana(corridas.map((c) => c.msPorFotograma.mediana)),
    msPorFotogramaP95: mediana(corridas.map((c) => c.msPorFotograma.p95)),
  },
  gpu: corridas[0]?.gpu ?? null,
  detalle: corridas,
};

const archivo = join(OUT, `${label}-${new Date().toISOString().replace(/[:.]/g, "-")}.json`);
await writeFile(archivo, `${JSON.stringify(resumen, null, 2)}\n`);

const m = resumen.mediana;
const entorno = `${width}×${height}${mobile ? " móvil emulado" : ""}${headless ? " headless" : " con ventana"}`;
console.log("");
console.log(`── ${label} (${entorno}) ──`);
console.log(
  `peso descargado   ${m.codificadoKB.toFixed(0)} KB codificados · ${m.decodificadoKB.toFixed(0)} KB decodificados · ${m.peticiones} peticiones`,
);
console.log(`primera vista     canvas ${finito(m.primerFotogramaMs, 0)} ms · FCP ${finito(m.primeraPinturaMs, 0)} ms · load ${m.msHastaLoad.toFixed(0)} ms`);
console.log(`heap              ${finito(m.heapUsadoMB, 1)} MB`);
console.log(`fps               ${m.fps.toFixed(1)} (fotograma ${m.msPorFotogramaMediana.toFixed(1)} ms, p95 ${finito(m.msPorFotogramaP95, 1)} ms)`);
console.log(`gpu               ${resumen.gpu}`);
console.log(`json              ${archivo}`);

function finito(valor, decimales) {
  return Number.isFinite(valor) ? valor.toFixed(decimales) : "?";
}
