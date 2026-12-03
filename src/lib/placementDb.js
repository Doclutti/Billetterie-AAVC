// src/lib/placementDb.js
// Accès base de données pour le placement automatique.
// Utilise uniquement `query` de "@/lib/db" (pas besoin de transaction).

import { query } from "@/lib/db";
import { allouerPlaces, allouerPlacesLibres, affecterTarifs, ErreurPlacement } from "@/lib/placement";
import { numeroterAffectations } from "@/lib/placementLibre";

const MAX_TENTATIVES = 5;

async function lireEtatSalle(spectacleId, seanceId) {
  // Salle du spectacle : ses places et son mode de placement (automatique ou libre)
  const { rows: salles } = await query(
    `SELECT sa.id, sa.placement_automatique
     FROM spectacles sp JOIN salles sa ON sa.id = sp.salle_id
     WHERE sp.id = $1`,
    [spectacleId]
  );
  if (salles.length === 0) throw new ErreurPlacement("Aucune salle n'est associée à ce spectacle.");
  const { rows: places } = await query(
    `SELECT id, rang, bloc, numero, type_place FROM places WHERE salle_id = $1 ORDER BY rang, bloc, numero`,
    [salles[0].id]
  );
  // Même définition qu'une place "occupée" dans le reste du code :
  // statut <> 'libre' et blocage non expiré (reservee / bloquee / temporaire en cours)
  const { rows: prises } = await query(
    `SELECT place_id FROM places_reservees
     WHERE spectacle_id = $1 AND seance_id = $2
       AND statut <> 'libre'
       AND (expire_le IS NULL OR expire_le > NOW())`,
    [spectacleId, seanceId]
  );
  return {
    places,
    indisponibles: new Set(prises.map((r) => r.place_id)),
    placementAutomatique: salles[0].placement_automatique,
  };
}

/**
 * Choisit les places avec l'algorithme et les enregistre dans places_reservees.
 *
 * L'écriture est un seul INSERT ... ON CONFLICT : atomique. Si une place a été prise entre la
 * lecture et l'écriture, on libère ce qu'on avait obtenu et on recommence avec un état à jour.
 *
 * @param statut   'temporaire' (blocage panier) ou 'reservee' (paiement validé)
 * @param minutes  durée du blocage (null pour une place définitivement réservée)
 * @returns places [{ id, rang, bloc, numero, type_place }]
 * @throws ErreurPlacement si plus assez de places
 */
export async function reserverPlacesAuto({
  spectacleId, seanceId, reservationId, quantite, nbPmr = 0, statut = "temporaire", minutes = 10,
}) {
  for (let tentative = 0; tentative < MAX_TENTATIVES; tentative++) {
    const { places, indisponibles, placementAutomatique } = await lireEtatSalle(spectacleId, seanceId);
    // Placement automatique : algorithme de placement. Placement libre : seule la capacité compte.
    const allouer = placementAutomatique ? allouerPlaces : allouerPlacesLibres;
    const choisies = allouer(places, indisponibles, quantite, nbPmr); // peut lever ErreurPlacement
    const ids = choisies.map((p) => p.id).sort((a, b) => a - b); // ordre constant = pas d'interblocage

    let obtenues = [];
    try {
      const { rows } = await query(
        `INSERT INTO places_reservees (place_id, spectacle_id, reservation_id, statut, seance_id, expire_le)
         SELECT unnest($1::int[]), $2::int, $3::uuid, $4::text, $5::int,
                NOW() + make_interval(mins => $6::int)
         ON CONFLICT (place_id, spectacle_id, seance_id)
         DO UPDATE SET statut = EXCLUDED.statut,
                       reservation_id = EXCLUDED.reservation_id,
                       expire_le = EXCLUDED.expire_le
         WHERE places_reservees.statut = 'libre'
            OR places_reservees.expire_le < NOW()
            OR places_reservees.reservation_id = EXCLUDED.reservation_id
         RETURNING place_id`,
        [ids, spectacleId, reservationId, statut, seanceId, minutes]
      );
      obtenues = rows.map((r) => r.place_id);
    } catch (err) {
      if (err.code !== "40P01") throw err; // 40P01 = interblocage : on retente
    }

    if (obtenues.length === ids.length) return choisies;

    // Une place a été prise entre-temps : on rend celles qu'on a obtenues et on recommence
    if (obtenues.length > 0) {
      await query(
        `UPDATE places_reservees SET statut = 'libre', reservation_id = NULL, expire_le = NULL
         WHERE reservation_id = $1 AND spectacle_id = $2 AND seance_id = $3
           AND place_id = ANY($4::int[])`,
        [reservationId, spectacleId, seanceId, obtenues]
      );
    }
  }
  throw new ErreurPlacement("Ces places viennent d'être prises, veuillez réessayer.");
}

/** Places actuellement liées à une réservation (temporaires ou confirmées). */
export async function placesDeReservation(reservationId) {
  const { rows } = await query(
    `SELECT p.id, p.rang, p.bloc, p.numero, p.type_place
     FROM places_reservees pr JOIN places p ON p.id = pr.place_id
     WHERE pr.reservation_id = $1 AND pr.statut IN ('temporaire', 'reservee')
     ORDER BY p.rang, p.numero`,
    [reservationId]
  );
  return rows;
}

/**
 * À appeler au moment du paiement (guichet ET webhook Stripe).
 *  1. confirme les places déjà bloquées au chargement du panier (ce sont celles montrées au client) ;
 *  2. si elles ne sont plus à nous (blocage expiré puis repris) : réattribue avec l'algorithme.
 * @returns [{ place, typeTarif }] prêt pour la création des billets
 * @throws ErreurPlacement si la salle est pleine (côté webhook : prévoir un remboursement)
 */
export async function attribuerPlacesReservation(reservation) {
  const { id, spectacle_id, seance_id } = reservation;
  const nbPmr = reservation.nb_pmr || 0;
  const total = (reservation.nb_adultes || 0) + (reservation.nb_reduits || 0) + nbPmr;

  const { rows: confirmees } = await query(
    `UPDATE places_reservees pr SET statut = 'reservee', expire_le = NULL
     FROM places p
     WHERE p.id = pr.place_id AND pr.reservation_id = $1 AND pr.statut IN ('temporaire', 'reservee')
     RETURNING p.id, p.rang, p.bloc, p.numero, p.type_place`,
    [id]
  );
  // Placement libre : le numéro du billet est attribué ici, à la confirmation de la vente
  const avecNumeros = (places) =>
    numeroterAffectations(spectacle_id, seance_id, affecterTarifs(places, reservation));

  if (confirmees.length === total) return avecNumeros(confirmees);

  if (confirmees.length > 0) {
    await query(
      `UPDATE places_reservees SET statut = 'libre', reservation_id = NULL, expire_le = NULL
       WHERE reservation_id = $1`,
      [id]
    );
  }
  const places = await reserverPlacesAuto({
    spectacleId: spectacle_id, seanceId: seance_id, reservationId: id,
    quantite: total, nbPmr, statut: "reservee", minutes: null,
  });
  return avecNumeros(places);
}
