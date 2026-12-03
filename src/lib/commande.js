// src/lib/commande.js
// Calcul d'une commande CÔTÉ SERVEUR : le client ne fournit que des identifiants et des quantités,
// jamais de prix ni de montant. Tout ce qui est facturé vient de la base de données.

import { query } from "@/lib/db";

export const MAX_PLACES_PAR_COMMANDE = 20;

export class ErreurCommande extends Error {}

// Accepte un entier JS ou une chaîne de chiffres (1 à 6 caractères) ; sinon NaN
const entier = (v) =>
  typeof v === "number" && Number.isInteger(v)
    ? v
    : typeof v === "string" && /^\d{1,6}$/.test(v.trim())
      ? Number(v.trim())
      : NaN;

/** Identifiant numérique strictement positif, ou lève ErreurCommande. */
export function lireId(valeur, nomChamp) {
  const n = entier(valeur);
  if (!Number.isInteger(n) || n <= 0) throw new ErreurCommande(`${nomChamp} invalide.`);
  return n;
}

/** Quantités de places (adultes / réduits / PMR) : entiers >= 0, total entre 1 et MAX_PLACES_PAR_COMMANDE. */
export function lireQuantites(source) {
  const lire = (v) => entier(v ?? 0);
  const nb_adultes = lire(source?.nb_adultes);
  const nb_reduits = lire(source?.nb_reduits);
  const nb_pmr = lire(source?.nb_pmr);
  if ([nb_adultes, nb_reduits, nb_pmr].some((n) => !Number.isInteger(n) || n < 0)) {
    throw new ErreurCommande("Quantités de places invalides.");
  }
  const total = nb_adultes + nb_reduits + nb_pmr;
  if (total < 1) throw new ErreurCommande("Aucune place demandée.");
  if (total > MAX_PLACES_PAR_COMMANDE) {
    throw new ErreurCommande(`Maximum ${MAX_PLACES_PAR_COMMANDE} places par commande.`);
  }
  return { nb_adultes, nb_reduits, nb_pmr, total };
}

const enCentimes = (prix) => Math.round(Number(prix) * 100);

/**
 * Recalcule la commande depuis la base : spectacle actif, séance à venir appartenant à ce spectacle,
 * prix unitaires en vigueur. Les montants sont calculés en centimes (pas d'erreur d'arrondi flottant).
 * @returns { titre, lieu, date_heure, prixCentimes: {adulte, reduit, pmr}, montantCentimes, montantTotal }
 */
export async function calculerCommande(spectacleId, seanceId, quantites) {
  const { rows } = await query(
    `SELECT s.titre, s.lieu, s.prix_adulte, s.prix_reduit, s.prix_pmr, se.date_heure
     FROM spectacles s
     JOIN seances se ON se.spectacle_id = s.id
     WHERE s.id = $1 AND se.id = $2 AND s.actif = TRUE AND se.date_heure > NOW()`,
    [spectacleId, seanceId]
  );
  if (rows.length === 0) throw new ErreurCommande("Spectacle ou séance indisponible.");

  const s = rows[0];
  const prixCentimes = {
    adulte: enCentimes(s.prix_adulte),
    reduit: enCentimes(s.prix_reduit),
    pmr: enCentimes(s.prix_pmr),
  };
  const montantCentimes =
    quantites.nb_adultes * prixCentimes.adulte +
    quantites.nb_reduits * prixCentimes.reduit +
    quantites.nb_pmr * prixCentimes.pmr;

  return {
    titre: s.titre,
    lieu: s.lieu,
    date_heure: s.date_heure,
    prixCentimes,
    montantCentimes,
    montantTotal: (montantCentimes / 100).toFixed(2),
  };
}
