import { query } from "@/lib/db";
import { NextResponse } from "next/server";
import jwt from "jsonwebtoken";
import { logError } from "@/lib/logger";

const SECRET = process.env.JWT_SECRET;

export async function POST(request) {
  try {
    const refreshToken = request.cookies.get("__Host-refresh_token")?.value;
    if (!refreshToken) return NextResponse.json({ error: "Aucun refresh token" }, { status: 401 });

    // 1. Vérifier si le token existe et n'est pas expiré en BDD
    const result = await query(
      `SELECT r.user_id, u.email, u.nom, u.prenom, ro.nom as role, ro.permissions 
       FROM refresh_tokens r
       JOIN users u ON r.user_id = u.id
       JOIN roles ro ON u.role_id = ro.id
       WHERE r.token = $1 AND r.expires_at > NOW() AND u.is_active IS NOT FALSE`,
      [refreshToken]
    );

    if (result.rows.length === 0) {
      // Token invalide, révoqué ou expiré : on nettoie les cookies
      const response = NextResponse.json({ error: "Session expirée" }, { status: 401 });
      response.cookies.delete("__Host-user_token");
      response.cookies.delete("__Host-refresh_token");
      return response;
    }

    const user = result.rows[0];

    // 2. Générer un nouvel Access Token de 15 minutes
    const newAccessToken = jwt.sign(
      { 
        id: user.user_id, 
        email: user.email, 
        nom: user.nom,
        prenom: user.prenom,
        role: user.role, 
        permissions: user.permissions 
      },
      SECRET,
      { algorithm: "HS256", expiresIn: "15m" }
    );

    // 3. Renvoyer le nouvel Access Token dans les cookies
    const response = NextResponse.json({ success: true });
    response.cookies.set("__Host-user_token", newAccessToken, {
      httpOnly: true, secure: true, sameSite: "strict", maxAge: 15 * 60, path: "/"
    });

    return response;
  } catch (err) {
    logError("POST /api/auth/refresh", err.message);
    return NextResponse.json({ error: "Erreur serveur" }, { status: 500 });
  }
}