// src/lib/html.js
// Échappement HTML pour toute donnée utilisateur insérée dans un email ou un gabarit HTML.

const ECHAPPEMENTS = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };

export function esc(valeur) {
  return String(valeur ?? "").replace(/[&<>"']/g, (c) => ECHAPPEMENTS[c]);
}
