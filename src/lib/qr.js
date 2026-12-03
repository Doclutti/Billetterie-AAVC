// src/lib/qr.js
// Chiffrement authentifié (AES-256-GCM) de l'identifiant d'un billet dans le QR code.
// Toute modification du contenu du QR est détectée (tag d'authentification GCM).

import crypto from "crypto";

const IV_LENGTH = 12; // taille recommandée pour GCM

let cleCache = null;
function getCle() {
  if (cleCache) return cleCache;
  // Clé dédiée si définie, sinon dérivée du secret JWT avec un contexte distinct (jamais la même clé)
  const secret = process.env.QR_SECRET || process.env.JWT_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error("QR_SECRET (ou JWT_SECRET) doit être défini et faire au moins 32 caractères");
  }
  cleCache = Buffer.from(crypto.hkdfSync("sha256", secret, "theatre-app", "qr-billet-v1", 32));
  return cleCache;
}

/** Retourne "iv:tag:chiffré" (hex) pour l'identifiant du billet. */
export function chiffrerBilletId(billetId) {
  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv("aes-256-gcm", getCle(), iv);
  const chiffre = Buffer.concat([cipher.update(String(billetId), "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [iv, tag, chiffre].map((b) => b.toString("hex")).join(":");
}

// Message lu par un client qui scanne son billet avec un appareil photo (sans accents : lecture sûre sur tous les téléphones).
const MESSAGE_CLIENT = "Billet validable uniquement dans l'application guichet";

/**
 * Segments à encoder dans le QR : message pour le client, puis identifiant chiffré sur la dernière ligne.
 * La charge (hex + « : ») est encodée en majuscules en mode alphanumérique, bien plus compact que le mode
 * octet : moins de modules, donc un QR plus gros à l'impression et plus facile à lire par une webcam.
 * Le déchiffrement accepte indifféremment majuscules et minuscules.
 */
export function segmentsQrBillet(billetId) {
  return [
    { data: `${MESSAGE_CLIENT}\n`, mode: "byte" },
    { data: chiffrerBilletId(billetId).toUpperCase(), mode: "alphanumeric" },
  ];
}

/** Retourne l'identifiant du billet, ou null si le QR est invalide ou falsifié.
 *  Accepte le format actuel (message + saut de ligne + charge chiffrée) et l'ancien (charge seule). */
export function dechiffrerBilletId(contenu) {
  try {
    if (typeof contenu !== "string" || contenu.length > 400) return null;
    const charge = contenu.slice(contenu.lastIndexOf("\n") + 1).trim();
    if (charge.length > 200) return null;
    const parts = charge.split(":");
    if (parts.length !== 3) return null;
    const [iv, tag, chiffre] = parts.map((p) => Buffer.from(p, "hex"));
    if (iv.length !== IV_LENGTH || tag.length !== 16) return null;
    const decipher = crypto.createDecipheriv("aes-256-gcm", getCle(), iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(chiffre), decipher.final()]).toString("utf8");
  } catch {
    return null;
  }
}
