// src/lib/spectacleValidation.js
// Validation serveur des champs d'un spectacle (création et modification).

import { listeImagesSure, IMAGES_MAX } from "@/lib/sanitize";

const PRIX_MAX = 1000;
const DUREE_MAX = 1440; // 24 h

function texte(valeur, max, { requis = false } = {}) {
  if (valeur === undefined || valeur === null || valeur === "") return requis ? undefined : "";
  if (typeof valeur !== "string" || valeur.length > max) return undefined;
  const v = valeur.trim();
  return requis && !v ? undefined : v;
}

function prix(valeur) {
  if (valeur === undefined || valeur === null || valeur === "") return null; // non fourni
  const n = Number(valeur);
  return Number.isFinite(n) && n >= 0 && n <= PRIX_MAX ? Math.round(n * 100) / 100 : undefined;
}

/**
 * Valide le corps d'une requête spectacle.
 * @returns {{ erreur: string } | { valeurs: object }}  (prix à null = non fournis : valeur par défaut ou inchangée)
 */
export function validerSpectacle(body) {
  if (!body || typeof body !== "object") return { erreur: "Données invalides." };

  const titre = texte(body.titre, 255, { requis: true });
  if (titre === undefined) return { erreur: "Le titre est obligatoire (255 caractères maximum)." };

  const lieu = texte(body.lieu, 255);
  const tag = texte(body.tag, 100);
  const synopsis = texte(body.synopsis, 20000);
  const distribution = texte(body.distribution, 5000);
  if ([lieu, tag, synopsis, distribution].includes(undefined)) {
    return { erreur: "Un des champs texte est invalide ou trop long." };
  }

  let duree = 0;
  if (body.duree_minutes !== undefined && body.duree_minutes !== null && body.duree_minutes !== "") {
    duree = Number(body.duree_minutes);
    if (!Number.isInteger(duree) || duree < 0 || duree > DUREE_MAX) {
      return { erreur: "La durée est invalide." };
    }
  }

  const images = listeImagesSure(body.images, body.image_url);
  if (images === undefined) {
    return { erreur: `Images : ${IMAGES_MAX} maximum, chacune une URL https:// ou une image PNG/JPEG/GIF/WebP de moins de 3 Mo.` };
  }

  const prix_adulte = prix(body.prix_adulte);
  const prix_reduit = prix(body.prix_reduit);
  const prix_pmr = prix(body.prix_pmr);
  if ([prix_adulte, prix_reduit, prix_pmr].includes(undefined)) {
    return { erreur: `Les prix doivent être compris entre 0 et ${PRIX_MAX} €.` };
  }

  return {
    valeurs: {
      titre, lieu, tag, synopsis, distribution,
      duree_minutes: duree,
      images,
      image_url: images[0] || null, // couverture des listes
      prix_adulte, prix_reduit, prix_pmr,
    },
  };
}

/** Dates de séances : chaînes de date valides, dédoublonnées. @returns {{ erreur } | { dates }} */
export function validerDatesSeances(brutes) {
  if (brutes !== undefined && !Array.isArray(brutes)) return { erreur: "Dates de séances invalides." };
  const dates = [];
  for (const dh of brutes || []) {
    if (!dh) continue;
    if (typeof dh !== "string" || dh.length > 40 || Number.isNaN(new Date(dh).getTime())) {
      return { erreur: "Date de séance invalide." };
    }
    if (!dates.includes(dh)) dates.push(dh);
  }
  return { dates };
}
