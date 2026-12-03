// scripts/generate-scanner-icons.mjs
// Génère les icônes PNG de l'application scanner (fond sombre, billet rouge). À relancer seulement
// pour changer le visuel : « node scripts/generate-scanner-icons.mjs ». Aucune dépendance (zlib natif).

import { deflateSync } from "node:zlib";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const racine = join(dirname(fileURLToPath(import.meta.url)), "..");

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (buf) => {
  let c = 0xffffffff;
  for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const chunk = (type, data) => {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const corps = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(corps));
  return Buffer.concat([len, corps, crc]);
};

function png(taille) {
  const fond = [10, 14, 23];
  const rouge = [192, 57, 43];
  const blanc = [255, 255, 255];
  const marge = taille * 0.2; // zone sûre pour les icônes « maskable »
  const x0 = marge, x1 = taille - marge;
  const y0 = taille * 0.3, y1 = taille * 0.7;
  const rayon = taille * 0.04;
  const encoche = taille * 0.07;
  const cy = taille / 2;

  const lignes = [];
  for (let y = 0; y < taille; y++) {
    const ligne = Buffer.alloc(1 + taille * 3);
    for (let x = 0; x < taille; x++) {
      let px = fond;
      const dansBillet = x >= x0 && x <= x1 && y >= y0 && y <= y1;
      if (dansBillet) {
        px = rouge;
        // coins arrondis
        const cx = x < x0 + rayon ? x0 + rayon : x > x1 - rayon ? x1 - rayon : x;
        const cyy = y < y0 + rayon ? y0 + rayon : y > y1 - rayon ? y1 - rayon : y;
        if ((x - cx) ** 2 + (y - cyy) ** 2 > rayon ** 2) px = fond;
        // encoches latérales du billet
        if ((x - x0) ** 2 + (y - cy) ** 2 < encoche ** 2 || (x - x1) ** 2 + (y - cy) ** 2 < encoche ** 2) px = fond;
        // pointillés de séparation
        const xs = x0 + (x1 - x0) * 0.68;
        if (Math.abs(x - xs) < taille * 0.006 && Math.floor((y - y0) / (taille * 0.025)) % 2 === 0) px = blanc;
        // petit carré façon QR code
        const qx = x0 + (x1 - x0) * 0.76, qy = cy - taille * 0.07, q = taille * 0.14;
        if (x >= qx && x <= qx + q && y >= qy && y <= qy + q) px = blanc;
        if (x >= qx + q * 0.28 && x <= qx + q * 0.72 && y >= qy + q * 0.28 && y <= qy + q * 0.72) px = rouge;
      }
      ligne[1 + x * 3] = px[0];
      ligne[2 + x * 3] = px[1];
      ligne[3 + x * 3] = px[2];
    }
    lignes.push(ligne);
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(taille, 0);
  ihdr.writeUInt32BE(taille, 4);
  ihdr[8] = 8; // 8 bits par canal
  ihdr[9] = 2; // RVB
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(Buffer.concat(lignes))),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

const dossier = join(racine, "public", "icons");
mkdirSync(dossier, { recursive: true });
for (const taille of [192, 512]) {
  writeFileSync(join(dossier, `scanner-${taille}.png`), png(taille));
  console.log(`public/icons/scanner-${taille}.png`);
}
