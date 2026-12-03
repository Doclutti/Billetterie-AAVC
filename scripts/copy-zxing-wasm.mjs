// scripts/copy-zxing-wasm.mjs
// Copie le binaire WebAssembly du lecteur QR (zxing-wasm) dans /public pour qu'il soit servi par le site lui-même
// (la CSP n'autorise aucun CDN et le scanner doit fonctionner même avec un réseau instable).
// Exécuté automatiquement avant "dev" et "build" ; la copie suit toujours la version installée.

import { copyFileSync, mkdirSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const racine = join(dirname(fileURLToPath(import.meta.url)), "..");
const source = join(racine, "node_modules", "zxing-wasm", "dist", "reader", "zxing_reader.wasm");
const destination = join(racine, "public", "zxing", "zxing_reader.wasm");

if (!existsSync(source)) {
  console.error("zxing_reader.wasm introuvable : lancez d'abord « npm install ».");
  process.exit(1);
}
mkdirSync(dirname(destination), { recursive: true });
copyFileSync(source, destination);
console.log("zxing_reader.wasm copié dans public/zxing/");
