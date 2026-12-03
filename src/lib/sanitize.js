// src/lib/sanitize.js
// Nettoyage du HTML saisi dans l'éditeur riche (actualités, texte de l'association).
// Principe : liste blanche stricte de balises, d'attributs et de protocoles.
// Tout le reste (script, iframe, on*=, javascript:, style arbitraire…) est supprimé.

import sanitizeHtml from "sanitize-html";

// Ce que produit l'éditeur Quill (voir src/components/RichTextEditor.jsx)
const OPTIONS = {
  allowedTags: [
    "p", "br", "div", "span", "blockquote",
    "h2", "h3", "h4",
    "strong", "b", "em", "i", "u", "s", "strike",
    "ul", "ol", "li",
    "a", "img",
  ],
  allowedAttributes: {
    a: ["href", "target", "rel"],
    img: ["src", "alt", "width", "height", "style"],
    "*": ["class"],
  },
  // Classes Quill uniquement (alignement, indentation, listes)
  allowedClasses: {
    "*": [/^ql-(align|indent|size|direction)-[a-z0-9-]+$/],
  },
  // Styles autorisés : uniquement ce que produit le redimensionnement d'image
  allowedStyles: {
    img: {
      width: [/^\d{1,4}(px|%)$/],
      height: [/^\d{1,4}(px|%|)$|^auto$/],
      display: [/^(block|inline|inline-block)$/],
      margin: [/^[\d\s.pxautoremem%-]{1,40}$/],
      float: [/^(left|right|none)$/],
    },
  },
  allowedSchemes: ["http", "https", "mailto", "tel"],
  // Les images peuvent être intégrées en data: (téléversement dans l'éditeur)
  allowedSchemesByTag: { img: ["http", "https", "data"] },
  allowProtocolRelative: false,
  transformTags: {
    // Un lien qui s'ouvre dans un nouvel onglet ne doit pas donner accès à window.opener
    a: (tagName, attribs) => ({
      tagName,
      attribs: {
        ...attribs,
        ...(attribs.target === "_blank" ? { rel: "noopener noreferrer" } : {}),
      },
    }),
  },
};

/** HTML sûr à stocker et à afficher avec dangerouslySetInnerHTML. */
export function sanitizeRichHtml(html) {
  if (typeof html !== "string" || html === "") return "";
  const propre = sanitizeHtml(html, OPTIONS);
  // data: autorisé uniquement pour des images raster (le SVG peut embarquer du script)
  return propre.replace(/<img\b[^>]*\ssrc="data:(?!image\/(png|jpe?g|gif|webp);base64,)[^"]*"[^>]*>/gi, "");
}

export const IMAGES_MAX = 10;
const IMAGE_TAILLE_MAX = 4_000_000; // ~3 Mo d'image encodée en base64
const IMAGES_TOTAL_MAX = 4_000_000; // toutes images confondues (Vercel gratuit : requête limitée à 4,5 Mo)

/**
 * Liste d'images (carrousel) : tableau de 0 à IMAGES_MAX URL admises, sans doublon.
 * Sans `images`, on retombe sur l'ancien champ `image_url` (compatibilité).
 * @returns {string[] | undefined}  undefined = valeur invalide
 */
export function listeImagesSure(images, imageUrl) {
  if (images === undefined || images === null) {
    const seule = urlImageSure(imageUrl);
    if (seule === undefined) return undefined;
    return seule ? [seule] : [];
  }
  if (!Array.isArray(images) || images.length > IMAGES_MAX) return undefined;
  const liste = [];
  let total = 0;
  for (const brute of images) {
    const url = urlImageSure(brute);
    if (url === undefined || url === null || url.length > IMAGE_TAILLE_MAX) return undefined;
    if (!liste.includes(url)) {
      total += url.length;
      if (total > IMAGES_TOTAL_MAX) return undefined;
      liste.push(url);
    }
  }
  return liste;
}

/** URL d'image admise : https:// ou data:image raster. Sinon null (donc rejetée). */
export function urlImageSure(valeur) {
  if (valeur === null || valeur === undefined || valeur === "") return null;
  const v = String(valeur).trim();
  if (/^https:\/\/[^\s"'<>]+$/i.test(v)) return v;
  if (/^data:image\/(png|jpe?g|gif|webp);base64,[A-Za-z0-9+/=]+$/.test(v)) return v;
  return undefined; // undefined = valeur fournie mais invalide
}
