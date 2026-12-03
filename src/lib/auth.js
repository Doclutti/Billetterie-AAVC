// src/lib/auth.js
// Authentification utilisateur et administrateur (JWT)

import jwt from "jsonwebtoken";
import { NextResponse } from "next/server";
import { cookies } from "next/headers";

const SECRET = process.env.JWT_SECRET;
if (!SECRET || SECRET.length < 32) {
  throw new Error('JWT_SECRET doit être défini et faire au moins 32 caractères');
}

// ── Jeton de propriété d'une réservation en cours (panier) ──────────────
// Posé à la création de la réservation provisoire : prouve que l'appelant en est bien l'auteur.
export const RESERVATION_COOKIE = "__Host-resa_token";

export function signReservationToken(reservationId) {
  return jwt.sign({ rid: reservationId }, SECRET, { algorithm: "HS256", expiresIn: "2h" });
}

export function verifyReservationToken(token, reservationId) {
  if (!token || !reservationId) return false;
  try {
    const payload = jwt.verify(token, SECRET, { algorithms: ["HS256"] });
    return payload.rid === reservationId;
  } catch {
    return false;
  }
}

export function signToken(payload, expiresIn = "24h") {
  return jwt.sign(payload, SECRET, { algorithm: "HS256", expiresIn });
}

export function verifyToken(token) {
  try {
    return jwt.verify(token, SECRET, { algorithms: ["HS256"] });
  } catch {
    return null;
  }
}

export async function getUser() {
  const cookieStore = await cookies();
  const token = cookieStore.get("__Host-user_token")?.value;
  
  if (!token) return null;
  
  // On renvoie juste le contenu du token, sans bloquer les simples utilisateurs
  return verifyToken(token); 
}

/**
 * Garde d'autorisation pour les routes API (côté serveur uniquement).
 * Accepte une permission ou une liste : l'accès est accordé si l'utilisateur en possède AU MOINS UNE.
 *
 * Usage dans un handler :
 *   const { user, error } = await checkPermission("manage_roles");
 *   if (error) return error;
 *
 * @returns {Promise<{ user: object } | { error: NextResponse }>}
 */
export async function checkPermission(required) {
  const user = await getUser();
  if (!user) {
    return { error: NextResponse.json({ error: "Non authentifié" }, { status: 401 }) };
  }
  const liste = Array.isArray(required) ? required : [required];
  if (!liste.some((p) => user.permissions?.[p] === true)) {
    return { error: NextResponse.json({ error: "Accès refusé" }, { status: 403 }) };
  }
  return { user };
}