// src/lib/roles.js
// Garde-fous contre l'élévation de privilèges (gestion des utilisateurs et des rôles)

import { query } from "@/lib/db";

export const PERMISSIONS_CONNUES = [
  "access_admin",
  "manage_spectacles",
  "manage_actualites",
  "manage_reservations",
  "scan_tickets",
  "manage_users",
  "manage_roles",
  "manage_contacts",
  "manage_settings",
  "manage_salle",
];

/**
 * Vrai si toutes les permissions accordées par `permissionsRole` sont aussi détenues par l'appelant.
 * Un acteur ne peut ainsi ni attribuer, ni modifier un rôle plus puissant que le sien.
 */
export function roleDansLesDroits(actorPermissions, permissionsRole) {
  return Object.entries(permissionsRole || {}).every(
    ([cle, valeur]) => valeur !== true || actorPermissions?.[cle] === true
  );
}

/** Lit les permissions d'un rôle par id. Retourne null si le rôle n'existe pas. */
export async function permissionsDuRole(roleId) {
  const res = await query(`SELECT permissions FROM roles WHERE id = $1`, [roleId]);
  return res.rows.length ? res.rows[0].permissions || {} : null;
}

/** Valide un objet de permissions : clés connues uniquement, valeurs booléennes. */
export function permissionsValides(permissions) {
  if (!permissions || typeof permissions !== "object" || Array.isArray(permissions)) return null;
  const propre = {};
  for (const cle of PERMISSIONS_CONNUES) {
    if (permissions[cle] !== undefined && typeof permissions[cle] !== "boolean") return null;
    propre[cle] = permissions[cle] === true;
  }
  for (const cle of Object.keys(permissions)) {
    if (!PERMISSIONS_CONNUES.includes(cle)) return null;
  }
  return propre;
}
