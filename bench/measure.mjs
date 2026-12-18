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

function arg(label, fallbackValue) {
  const prefix = `--${label}=`;
  const found = process.argv.find((a) => a.startsWith(prefix));
  return found ? found.slice(prefix.length) : fallbackValue;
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

const median = (values) => {
  const clean = values.filter((v) => Number.isFinite(v));
  if (clean.length === 0) return Number.NaN;
  const order = [...clean].sort((a, b) => a - b);
  const mid = Math.floor(order.length / 2);
  return order.length % 2 ? order[mid] : (order[mid - 1] + order[mid]) / 2;
};

/** Primer fotograma en el que el canvas más grande tiene píxeles no uniformes. */
const FIRST_FRAME = `(() => new Promise((done) => {
  const canvas = [...document.querySelectorAll('canvas')].sort((a, b) => b.width * b.height - a.width * a.height)[0];
  if (!canvas) { done(null); return; }
  const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
  const ctx2d = gl ? null : canvas.getContext('2d', { willReadFrequently: true });
  if (!gl && !ctx2d) { done(null); return; }
  const glBuf = new Uint8Array(4);
  const dump = document.createElement('canvas');
  dump.width = 32;
  dump.height = 32;
  const vctx = dump.getContext('2d', { willReadFrequently: true });
  const deadline = performance.now() + 20000;
  const check = () => {
    try {
      if (gl) {
        gl.readPixels(Math.floor(canvas.width / 2), Math.floor(canvas.height / 2), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, glBuf);
        if (glBuf[0] + glBuf[1] + glBuf[2] > 8) { done(performance.now()); return; }
      } else {
        vctx.drawImage(canvas, 0, 0, 32, 32);
        const datos = vctx.getImageData(0, 0, 32, 32).data;
        const primero = [datos[0], datos[1], datos[2], datos[3]].join();
        for (let i = 4; i < datos.length; i += 4) {
          if ([datos[i], datos[i + 1], datos[i + 2], datos[i + 3]].join() !== primero) {
            done(performance.now());
            return;
          }
        }
      }
    } catch {}
    if (performance.now() > deadline) { done(null); return; }
    requestAnimationFrame(check);
  };
  requestAnimationFrame(check);
}))()`;

const FPS_SAMPLING = `(() => new Promise((done) => {
  const tiempos = [];
  let ultimo = performance.now();
  const deadline = ultimo + ${seconds * 1000};
  const paso = (ahora) => {
    tiempos.push(ahora - ultimo);
    ultimo = ahora;
    if (ahora < deadline) requestAnimationFrame(paso);
    else done(tiempos.slice(1));
  };
  requestAnimationFrame(paso);
}))()`;

async function run(index) {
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

  const requests = new Map();
  const cdp = await contexto.newCDPSession(pagina);
  await cdp.send("Network.enable");
  await cdp.send("Performance.enable");

  cdp.on("Network.requestWillBeSent", (e) => {
    requests.set(e.requestId, { url: e.request.url, kindOf: e.type });
  });
  cdp.on("Network.loadingFailed", (e) => {
    const p = requests.get(e.requestId);
    if (p) p.failure = e.errorText;
  });

  const start = Date.now();
  await pagina.goto(url, { waitUntil: "load", timeout: 120_000 });
  const msToLoad = Date.now() - start;

  const marked = await pagina.evaluate(() => performance.getEntriesByName("earthsim:first-frame")[0]?.startTime ?? null);
  const firstFrame = marked ?? (await pagina.evaluate(FIRST_FRAME));
  await pagina.waitForTimeout(5000); // deja reposar: shaders, texturas, cachés
  await pagina.bringToFront();

  const performanceData = await pagina.evaluate(() => {
    const resources = performance.getEntriesByType("resource").map((e) => ({
      url: e.name,
      transfer: e.transferSize || 0,
      encoded: e.encodedBodySize || 0,
      decoded: e.decodedBodySize || 0,
    }));
    const nav = performance.getEntriesByType("navigation")[0];
    return {
      resources,
      nav: nav
        ? {
            transfer: nav.transferSize || 0,
            encoded: nav.encodedBodySize || 0,
            decoded: nav.decodedBodySize || 0,
            responseEnd: nav.responseEnd,
            domContentLoaded: nav.domContentLoadedEventEnd,
            load: nav.loadEventEnd,
          }
        : null,
      paint: performance.getEntriesByType("paint").map((e) => ({ name: e.name, start: e.startTime })),
      lcp: performance.getEntriesByType("largest-contentful-paint").at(-1)?.startTime ?? null,
    };
  });

  // Sin recoger la basura antes, la cifra depende de cuándo pase el recolector.
  await cdp.send("HeapProfiler.collectGarbage");
  const heap = await cdp.send("Runtime.getHeapUsage").catch(() => null);
  const cdpMetrics = await cdp.send("Performance.getMetrics").catch(() => ({ metrics: [] }));
  const gpu = await pagina.evaluate(() => {
    const canvas = document.createElement("canvas");
    const gl = canvas.getContext("webgl2") || canvas.getContext("webgl");
    if (!gl) return "sin WebGL";
    const info = gl.getExtension("WEBGL_debug_renderer_info");
    const renderer = info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
    const vendor = info ? gl.getParameter(info.UNMASKED_VENDOR_WEBGL) : gl.getParameter(gl.VENDOR);
    return `${vendor} / ${renderer}`;
  });

  const frames = await pagina.evaluate(FPS_SAMPLING);
  const durations = frames.filter((d) => d > 0 && d < 1000);
  const sorted = [...durations].sort((a, b) => a - b);
  const fps = 1000 / median(durations);

  const value = (label) => cdpMetrics.metrics.find((m) => m.name === label)?.value ?? null;
  const total = (key) =>
    performanceData.resources.reduce((s, r) => s + r[key], 0) + (performanceData.nav?.[key] ?? 0);

  await browser.close();

  return {
    index: index,
    url,
    label,
    viewport: { width, height, mobile, headless },
    encoded: total("encoded"),
    decoded: total("decoded"),
    transferred: total("transfer"),
    requests: performanceData.resources.length + 1,
    largeRequests: [...performanceData.resources]
      .filter((r) => r.encoded > 100_000)
      .sort((a, b) => b.encoded - a.encoded)
      .slice(0, 10),
    failed: [...requests.values()].filter((p) => p.failure).map((p) => ({ url: p.url, error: p.failure })),
    msToLoad,
    firstFrameMs: firstFrame,
    nav: performanceData.nav,
    paint: performanceData.paint,
    lcp: performanceData.lcp,
    heapUsedMB: heap ? heap.usedSize / 1024 / 1024 : null,
    nodeCount: value("Nodes"),
    sampledFrames: durations.length,
    fps,
    msPerFrame: { median: median(durations), p95: sorted[Math.floor(sorted.length * 0.95)] ?? null },
    gpu,
  };
}

await mkdir(OUT, { recursive: true });

const runResults = [];
for (let i = 0; i < runs; i += 1) {
  process.stdout.write(`corrida ${i + 1}/${runs}… `);
  const r = await run(i);
  runResults.push(r);
  console.log(
    `${(r.encoded / 1024).toFixed(0)} KB · ${r.fps.toFixed(1)} fps · heap ${r.heapUsedMB?.toFixed(0) ?? "?"} MB · ` +
      `canvas ${r.firstFrameMs?.toFixed(0) ?? "?"} ms (load ${r.msToLoad} ms)`,
  );
}

const summaryNode = {
  label,
  url,
  viewport: { width, height, mobile, headless },
  when: new Date().toISOString(),
  runResults: runs,
  median: {
    encodedKB: median(runResults.map((c) => c.encoded)) / 1024,
    decodedKB: median(runResults.map((c) => c.decoded)) / 1024,
    transferredKB: median(runResults.map((c) => c.transferred)) / 1024,
    requests: median(runResults.map((c) => c.requests)),
    msToLoad: median(runResults.map((c) => c.msToLoad)),
    firstFrameMs: median(runResults.map((c) => c.firstFrameMs)),
    firstPaintMs: median(runResults.map((c) => c.paint.find((p) => p.name === "first-contentful-paint")?.start)),
    heapUsedMB: median(runResults.map((c) => c.heapUsedMB)),
    fps: median(runResults.map((c) => c.fps)),
    msPerFrameMedian: median(runResults.map((c) => c.msPerFrame.median)),
    msPerFrameP95: median(runResults.map((c) => c.msPerFrame.p95)),
  },
  gpu: runResults[0]?.gpu ?? null,
  details: runResults,
};

const fileName = join(OUT, `${label}-${new Date().toISOString().replace(/[:.]/g, "-")}.json`);
await writeFile(fileName, `${JSON.stringify(summaryNode, null, 2)}\n`);

const m = summaryNode.median;
const environment = `${width}×${height}${mobile ? " móvil emulado" : ""}${headless ? " headless" : " con ventana"}`;
console.log("");
console.log(`── ${label} (${environment}) ──`);
console.log(
  `peso descargado   ${m.encodedKB.toFixed(0)} KB codificados · ${m.decodedKB.toFixed(0)} KB decodificados · ${m.requests} peticiones`,
);
console.log(`primera vista     canvas ${finite(m.firstFrameMs, 0)} ms · FCP ${finite(m.firstPaintMs, 0)} ms · load ${m.msToLoad.toFixed(0)} ms`);
console.log(`heap              ${finite(m.heapUsedMB, 1)} MB`);
console.log(`fps               ${m.fps.toFixed(1)} (fotograma ${m.msPerFrameMedian.toFixed(1)} ms, p95 ${finite(m.msPerFrameP95, 1)} ms)`);
console.log(`gpu               ${summaryNode.gpu}`);
console.log(`json              ${fileName}`);

function finite(value, decimals) {
  return Number.isFinite(value) ? value.toFixed(decimals) : "?";
}
