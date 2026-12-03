// src/lib/compressionImage.js
// Compression d'images côté navigateur (admin). L'offre gratuite de Vercel refuse les requêtes de plus de 4,5 Mo :
// chaque image importée est donc ramenée à ~250 Ko (JPEG), et le poids cumulé est plafonné.

export const IMAGE_CIBLE = 330_000; // caractères base64 (~250 Ko) visés pour une image importée
export const TOTAL_MAX = 3_600_000; // caractères pour l'ensemble d'un formulaire, sous la limite de 4,5 Mo

/** Poids (en caractères) des images importées (data:) d'une liste. */
export const poidsImages = (liste) => liste.reduce((t, v) => t + (v.startsWith("data:") ? v.length : 0), 0);

/** Redimensionne et recompresse une image (data URL) en JPEG jusqu'à passer sous IMAGE_CIBLE. */
export function compresserDataUrl(dataUrl, maxWidth = 1400) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onerror = reject;
    img.onload = () => {
      let largeur = Math.min(img.width, maxWidth);
      let qualite = 0.82;
      for (;;) {
        const hauteur = Math.round((img.height * largeur) / img.width);
        const canvas = document.createElement("canvas");
        canvas.width = largeur;
        canvas.height = hauteur;
        const ctx = canvas.getContext("2d");
        ctx.fillStyle = "#fff"; // les PNG transparents ne doivent pas devenir noirs
        ctx.fillRect(0, 0, largeur, hauteur);
        ctx.drawImage(img, 0, 0, largeur, hauteur);
        const data = canvas.toDataURL("image/jpeg", qualite);
        if (data.length <= IMAGE_CIBLE || largeur <= 400) { resolve(data); return; }
        if (qualite > 0.6) qualite -= 0.1;
        else largeur = Math.round(largeur * 0.8);
      }
    };
    img.src = dataUrl;
  });
}

/** Lit un fichier image et le compresse (data URL JPEG). */
export function compresserImage(file, maxWidth = 1400) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = reject;
    reader.onload = (ev) => compresserDataUrl(ev.target.result, maxWidth).then(resolve, reject);
    reader.readAsDataURL(file);
  });
}

/**
 * Compresse les images intégrées (data:) d'un contenu HTML, quelle que soit leur origine
 * (bouton image, copier-coller, glisser-déposer). Les attributs (taille, alignement) sont conservés.
 */
export async function optimiserImagesHtml(html) {
  if (typeof html !== "string" || !html.includes("data:image")) return html;
  const doc = new DOMParser().parseFromString(html, "text/html");
  for (const img of doc.querySelectorAll('img[src^="data:image"]')) {
    const src = img.getAttribute("src");
    if (src.length <= IMAGE_CIBLE) continue;
    try {
      img.setAttribute("src", await compresserDataUrl(src));
    } catch {
      // image illisible : on la laisse, le contrôle de poids global décidera
    }
  }
  return doc.body.innerHTML;
}
