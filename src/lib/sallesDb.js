// src/lib/sallesDb.js
// Accès base de données pour les salles (créées / modifiées depuis l'onglet admin "Salle").

import { query } from "@/lib/db";
import { genererPlaces } from "@/lib/salleConfig";

const RECORDSET = `jsonb_to_recordset($2::jsonb)
  AS x(rang text, bloc text, numero int, type_place text, coord_x int, coord_y int)`;

/** Une salle est "verrouillée" dès qu'une place a été réservée ou bloquée : son plan ne peut plus changer. */
export async function salleVerrouillee(salleId) {
  const { rows } = await query(
    `SELECT EXISTS (
       SELECT 1 FROM places_reservees pr JOIN places p ON p.id = pr.place_id WHERE p.salle_id = $1
     ) AS verrouillee`,
    [salleId]
  );
  return rows[0].verrouillee;
}

/** Crée la salle ET ses places en une seule requête (tout ou rien). */
export async function creerSalle(donnees) {
  const { rows } = await query(
    `WITH s AS (
       INSERT INTO salles (nom, placement_automatique, nb_places_standard, nb_places_pmr, plan)
       VALUES ($1, $2, $3, $4, $5::jsonb)
       RETURNING *
     ), p AS (
       INSERT INTO places (salle_id, rang, bloc, numero, type_place, coord_x, coord_y)
       SELECT s.id, x.rang, x.bloc, x.numero, x.type_place, x.coord_x, x.coord_y
       FROM s, jsonb_to_recordset($6::jsonb)
         AS x(rang text, bloc text, numero int, type_place text, coord_x int, coord_y int)
       RETURNING 1
     )
     SELECT s.* FROM s`,
    [
      donnees.nom,
      donnees.placement_automatique,
      donnees.nb_places_standard,
      donnees.nb_places_pmr,
      donnees.plan ? JSON.stringify(donnees.plan) : null,
      JSON.stringify(genererPlaces(donnees)),
    ]
  );
  return rows[0];
}

/** Remplace les places d'une salle (insertion/mise à jour, puis suppression des places en trop). */
export async function remplacerPlaces(salleId, donnees) {
  const json = JSON.stringify(genererPlaces(donnees));
  await query(
    `INSERT INTO places (salle_id, rang, bloc, numero, type_place, coord_x, coord_y)
     SELECT $1::int, x.rang, x.bloc, x.numero, x.type_place, x.coord_x, x.coord_y FROM ${RECORDSET}
     ON CONFLICT (salle_id, rang, numero)
     DO UPDATE SET bloc = EXCLUDED.bloc, type_place = EXCLUDED.type_place,
                   coord_x = EXCLUDED.coord_x, coord_y = EXCLUDED.coord_y`,
    [salleId, json]
  );
  await query(
    `DELETE FROM places
     WHERE salle_id = $1
       AND (rang, numero) NOT IN (SELECT x.rang::char(1), x.numero FROM ${RECORDSET})`,
    [salleId, json]
  );
}
