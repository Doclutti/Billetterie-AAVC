// src/lib/scannerAuth.js
// Autorisation de l'application de contrôle des billets (PWA /scanner).
// L'authentification est celle du site (table "users", session /api/auth/login) : seule la permission
// "scan_tickets" du rôle de l'utilisateur donne accès au scan.

import { NextResponse } from "next/server";
import { query } from "@/lib/db";
import { getUser } from "@/lib/auth";

export const MESSAGE_SANS_DROIT = "Vous n'avez pas les droits pour accéder à l'application de scan.";

/**
 * Garde d'autorisation des routes /api/scanner/*.
 * Le compte et son rôle sont relus en base à chaque appel : une désactivation ou un retrait de droit
 * prend effet immédiatement, sans attendre l'expiration du jeton de session (15 min).
 * - 401 : non connecté
 * - 403 : connecté, mais compte désactivé ou rôle sans la permission "scan_tickets"
 * @returns {Promise<{ user: object } | { error: NextResponse }>}
 */
export async function requireScanner() {
  const session = await getUser();
  if (!session || !Number.isInteger(session.id)) {
    return { error: NextResponse.json({ error: "Authentification requise" }, { status: 401 }) };
  }

  const res = await query(
    `SELECT u.id, u.email, u.nom, u.prenom
     FROM users u
     JOIN roles r ON r.id = u.role_id
     WHERE u.id = $1 AND u.is_active IS NOT FALSE AND r.permissions->>'scan_tickets' = 'true'`,
    [session.id]
  );
  if (res.rows.length === 0) {
    return { error: NextResponse.json({ error: MESSAGE_SANS_DROIT }, { status: 403 }) };
  }

  const u = res.rows[0];
  return { user: { id: u.id, email: u.email, nom: u.nom, prenom: u.prenom || "" } };
}
