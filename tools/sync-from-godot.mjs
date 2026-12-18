#!/usr/bin/env node
// Sincroniza el oráculo y los datos desde ../earth-sim-archive/earth-sim-godot.
//
//   node tools/sync-from-godot.mjs           copia y regenera el manifiesto
//   node tools/sync-from-godot.mjs --check   falla si el origen o un fichero
//                                            no coincide con data/manifest.json
//
// Reglas: el repo de Godot debe estar en ORIGIN_COMMIT (si no, avisa y, en
// --check, falla), y ningún dato se edita aquí a mano. Los golden y los datos
// son de solo lectura para este repo; si hay que regenerarlos, se hace en
// earth-sim-godot con sus herramientas y luego se sincroniza.

import { createHash } from "node:crypto";
import { copyFile, readFile, readdir, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "..");
const GODOT = process.env.GODOT_REPO ?? resolve(ROOT, "..", "earth-sim-archive", "earth-sim-godot");
const ORIGIN_COMMIT = "4bc0677be6aad8891497ef86f0b241b50e077ebd";
const MANIFEST = join(ROOT, "data", "manifest.json");
const CHECK = process.argv.includes("--check");

/** Ficheros copiados, con su destino relativo a la raíz del repo. */
const SOURCES = [
  { from: "data", to: "data", glob: /\.(json|bin)$/ },
  { from: "tests/golden", to: "tests/golden", glob: /\.json$/ },
  { from: "i18n", to: "i18n", glob: /\.csv$/ },
  { from: "demos", to: "data", glob: /^demos\.json$/ },
];

const sha256 = (buffer) => createHash("sha256").update(buffer).digest("hex");

async function listFiles(dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  return entries.filter((e) => e.isFile()).map((e) => e.name).sort();
}

function originCommit() {
  try {
    return execFileSync("git", ["-C", GODOT, "rev-parse", "HEAD"], { encoding: "utf8" }).trim();
  } catch {
    return null;
  }
}

async function main() {
  if (!existsSync(GODOT)) {
    console.error(`No existe el repo de Godot en ${GODOT}. Define GODOT_REPO.`);
    process.exit(2);
  }

  const head = originCommit();
  const oldManifest = existsSync(MANIFEST) ? JSON.parse(await readFile(MANIFEST, "utf8")) : null;

  if (CHECK) {
    if (head !== ORIGIN_COMMIT) {
      console.error(`El origen no está en ${ORIGIN_COMMIT.slice(0, 7)} sino en ${head?.slice(0, 7) ?? "desconocido"}.`);
      process.exit(1);
    }
  } else if (head !== ORIGIN_COMMIT) {
    console.warn(`aviso: el origen está en ${head?.slice(0, 7) ?? "?"}, no en ${ORIGIN_COMMIT.slice(0, 7)}.`);
  }

  const manifest = {
    origin: "../earth-sim-archive/earth-sim-godot",
    origin_commit: head,
    expected_commit: ORIGIN_COMMIT,
    generated_by: "tools/sync-from-godot.mjs",
    files: {},
  };

  let drift = 0;
  for (const source of SOURCES) {
    const sourceDir = join(GODOT, source.from);
    for (const name of await listFiles(sourceDir)) {
      if (!source.glob.test(name)) continue;
      const rel = `${source.to}/${name}`;
      const buffer = await readFile(join(sourceDir, name));
      const digest = sha256(buffer);
      manifest.files[rel] = digest;

      const destination = join(ROOT, rel);
      const known = oldManifest?.files?.[rel];

      if (CHECK) {
        if (!existsSync(destination)) {
          console.error(`falta ${rel}`);
          drift += 1;
          continue;
        }
        const local = sha256(await readFile(destination));
        if (local !== digest) {
          console.error(`difiere del origen: ${rel}`);
          drift += 1;
        }
        if (known && known !== digest) {
          console.error(`el origen cambió desde el manifiesto: ${rel}`);
          drift += 1;
        }
      } else {
        await copyFile(join(sourceDir, name), destination);
        if (known && known !== digest) console.warn(`actualizado: ${rel}`);
      }
    }
  }

  if (CHECK) {
    if (drift > 0) {
      console.error(`${drift} discrepancia(s). Ejecuta \`node tools/sync-from-godot.mjs\` y revisa el diff.`);
      process.exit(1);
    }
    console.log(`oráculo y datos en sync con ${head.slice(0, 7)} (${Object.keys(manifest.files).length} ficheros).`);
    return;
  }

  await writeFile(MANIFEST, `${JSON.stringify(manifest, null, 2)}\n`);
  console.log(`${Object.keys(manifest.files).length} ficheros sincronizados desde ${head.slice(0, 7)}.`);
}

await main();
