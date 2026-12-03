// src/app/api/places/bloquer/route.js
// Bloque temporairement les places optimales pour une commande
// pendant 10 minutes (pendant que l'utilisateur remplit ses coordonnées)
// Appelé depuis la page panier au chargement.
//
// Sécurité : le client ne fournit que des identifiants et des quantités. Les prix et le montant
// sont recalculés en base, l'utilisateur vient de la session (JWT), et une réservation existante
// n'est modifiable que par l'appelant qui l'a créée (cookie signé httpOnly).

import { query } from "@/lib/db";
import { NextResponse } from "next/server";
import { logError } from "@/lib/logger";
import { ErreurPlacement } from "@/lib/placement";
import { reserverPlacesAuto, placesDeReservation } from "@/lib/placementDb";
import { getUser, RESERVATION_COOKIE, signReservationToken, verifyReservationToken } from "@/lib/auth";
import { calculerCommande, lireId, lireQuantites, ErreurCommande } from "@/lib/commande";

const TEMP_MINUTES = 10;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(request) {
  try {
    const body = await request.json();
    const spectacle_id = lireId(body?.spectacle_id, "spectacle_id");
    const seance_id = lireId(body?.seance_id, "seance_id");
    const reservation_id = body?.reservation_id || null;
    if (reservation_id && !UUID.test(String(reservation_id))) {
      return NextResponse.json({ error: "Réservation invalide" }, { status: 400 });
    }

    // Un compte « client » est rattaché à la réservation ; un compte guichet/admin ne l'est pas
    const user = await getUser();
    const estPersonnel = user?.permissions?.access_admin === true || user?.permissions?.manage_reservations === true;
    const userId = user && !estPersonnel ? user.id : null;

    // Mode de placement de la salle : en placement libre, il n'y a pas de numéros de places à montrer au client
    const salleRes = await query(
      `SELECT sa.placement_automatique FROM spectacles sp JOIN salles sa ON sa.id = sp.salle_id WHERE sp.id = $1`,
      [spectacle_id]
    );
    const placementLibre = salleRes.rows[0]?.placement_automatique === false;

    let currentReservationId = null;
    let nouveauToken = null;
    let quantites = null;

    // ── Reprise d'une réservation existante : seulement si l'appelant en est le propriétaire ──
    // (cookie signé posé à la création). Sinon on repart d'une nouvelle réservation : rien n'est jamais
    // modifié sur la réservation d'un tiers.
    if (reservation_id) {
      const jeton = request.cookies.get(RESERVATION_COOKIE)?.value;
      if (verifyReservationToken(jeton, reservation_id)) {
        const existante = await query(
          `SELECT spectacle_id, seance_id, nb_adultes, nb_reduits, nb_pmr, statut FROM reservations WHERE id = $1`,
          [reservation_id]
        );
        const r = existante.rows[0];
        if (r && r.statut === "en_attente" && r.spectacle_id === spectacle_id && r.seance_id === seance_id) {
          currentReservationId = reservation_id;
          // Les quantités sont celles enregistrées en base, pas celles envoyées par le navigateur
          quantites = lireQuantites(r);
        }
      }
    }

    // ── Nouvelle réservation : quantités validées, montant recalculé en base ──
    if (!currentReservationId) {
      quantites = lireQuantites(body);
      const commande = await calculerCommande(spectacle_id, seance_id, quantites);

      const insertRes = await query(
        `INSERT INTO reservations (spectacle_id, seance_id, user_id, nb_adultes, nb_reduits, nb_pmr, montant_total, statut, client_nom, client_prenom, client_email)
         VALUES ($1, $2, $3, $4, $5, $6, $7, 'en_attente', 'Provisoire', 'Provisoire', 'provisoire@temp.com')
         RETURNING id`,
        [spectacle_id, seance_id, userId, quantites.nb_adultes, quantites.nb_reduits, quantites.nb_pmr, commande.montantTotal]
      );
      currentReservationId = insertRes.rows[0].id;
      nouveauToken = signReservationToken(currentReservationId);
    }

    const nbTotal = quantites.total;
    const nbPmr = quantites.nb_pmr;

    // Nettoyer d'abord les places temporaires expirées pour cette séance
    await query(
      `UPDATE places_reservees
       SET statut = 'libre', reservation_id = NULL, expire_le = NULL
       WHERE spectacle_id = $1 AND seance_id = $2 AND statut = 'temporaire' AND expire_le < NOW()`,
      [spectacle_id, seance_id]
    );

    const reponse = (corps) => {
      const res = NextResponse.json(corps);
      if (nouveauToken) {
        res.cookies.set(RESERVATION_COOKIE, nouveauToken, {
          httpOnly: true,
          secure: true,
          sameSite: "strict",
          maxAge: 2 * 60 * 60,
          path: "/",
        });
      }
      return res;
    };

    // Vérifier si des places sont déjà bloquées pour cette réservation
    const existing = await query(
      `SELECT COUNT(*) AS nb FROM places_reservees WHERE reservation_id = $1`,
      [currentReservationId]
    );
    if (parseInt(existing.rows[0].nb) > 0) {
      // Déjà bloqué — prolonger l'expiration
      await query(
        `UPDATE places_reservees SET expire_le = NOW() + INTERVAL '${TEMP_MINUTES} minutes'
         WHERE reservation_id = $1 AND statut = 'temporaire'`,
        [currentReservationId]
      );
      const places = await placesDeReservation(currentReservationId);
      return reponse({
        success: true,
        extended: true,
        placement_libre: placementLibre,
        reservation_id: currentReservationId,
        places: places.map((p) => ({ id: p.id, rang: p.rang, bloc: p.bloc, numero: p.numero })),
        expire_at: new Date(Date.now() + TEMP_MINUTES * 60 * 1000).toISOString(),
      });
    }

    // ── Placement automatique (PMR + standard) et blocage temporaire ──
    const placesBloquees = await reserverPlacesAuto({
      spectacleId: spectacle_id,
      seanceId: seance_id,
      reservationId: currentReservationId,
      quantite: nbTotal,
      nbPmr,
      statut: "temporaire",
      minutes: TEMP_MINUTES,
    });

    return reponse({
      success: true,
      placement_libre: placementLibre,
      reservation_id: currentReservationId,
      places: placesBloquees.map((p) => ({
        id: p.id,
        rang: p.rang,
        bloc: p.bloc,
        numero: p.numero,
      })),
      expire_at: new Date(Date.now() + TEMP_MINUTES * 60 * 1000).toISOString(),
    });
  } catch (err) {
    if (err instanceof ErreurCommande) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    if (err instanceof ErreurPlacement) {
      return NextResponse.json({ error: err.message }, { status: 409 });
    }
    logError("POST /api/places/bloquer", err.message);
    return NextResponse.json({ error: "Erreur serveur" }, { status: 500 });
  }
}
