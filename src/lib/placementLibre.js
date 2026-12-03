// src/lib/placementLibre.js
// Salles en PLACEMENT LIBRE : pas de rang ni de siège. Chaque billet reçoit un numéro qui s'incrémente
// à chaque vente (1, 2, 3, 4 pour une première vente de 4 billets, puis 5, 6... pour la suivante),
// par spectacle et par séance. Les places virtuelles de la salle (bloc 'libre') ne servent qu'à compter la jauge.

import { query } from "@/lib/db";

// Ordre de numérotation au sein d'une vente : plein tarif, tarif réduit, puis PMR
const ORDRE_TARIFS = { adulte: 0, reduit: 1, pmr: 2 };

export const estPlaceLibre = (place) => place?.bloc === "libre";

/** Libellé affiché sur les billets PDF et dans les e-mails. */
export function libellePlace(place) {
  if (!place) return "Placement à confirmer";
  if (estPlaceLibre(place)) {
    return place.numero_libre ? `Placement libre – N° ${place.numero_libre}` : "Placement libre";
  }
  return `Rang ${place.rang} – Siège ${place.numero}`;
}

/** Code court de la place (contenu du QR code, résultat du scan, liste de placement). */
export function codePlace(place) {
  if (estPlaceLibre(place)) return place.numero_libre ? `Libre n°${place.numero_libre}` : "Libre";
  return `${place.rang}${place.numero}`;
}

/** Réserve `quantite` numéros consécutifs (opération atomique) et retourne le premier. */
async function reserverNumerosLibres(spectacleId, seanceId, quantite) {
  const { rows } = await query(
    `INSERT INTO compteurs_placement_libre (spectacle_id, seance_id, dernier)
     VALUES ($1, $2, $3::int)
     ON CONFLICT (spectacle_id, seance_id)
     DO UPDATE SET dernier = compteurs_placement_libre.dernier + $3::int
     RETURNING dernier`,
    [spectacleId, seanceId, quantite]
  );
  return rows[0].dernier - quantite + 1;
}

/**
 * Attribue un numéro de placement libre à chaque affectation dont la place est en placement libre.
 * Les affectations sont alors triées plein tarif -> réduit -> PMR, et reçoivent leurs numéros dans cet ordre.
 * Les salles à placement automatique sont retournées telles quelles.
 * @param affectations [{ place, typeTarif, ... }]
 * @returns les mêmes affectations, avec place.numero_libre renseigné pour les places en placement libre
 */
export async function numeroterAffectations(spectacleId, seanceId, affectations) {
  const nb = affectations.filter((a) => estPlaceLibre(a.place)).length;
  if (nb === 0) return affectations;

  let numero = await reserverNumerosLibres(spectacleId, seanceId, nb);
  return [...affectations]
    .sort((a, b) => (ORDRE_TARIFS[a.typeTarif] ?? 9) - (ORDRE_TARIFS[b.typeTarif] ?? 9))
    .map((a) => (estPlaceLibre(a.place) ? { ...a, place: { ...a.place, numero_libre: numero++ } } : a));
}
