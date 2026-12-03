import { NextResponse } from "next/server";
import { query } from "@/lib/db";
import { logError } from "@/lib/logger";

export async function POST(request) {
  const deleteCookieOptions = { 
    maxAge: 0, 
    path: "/", 
    secure: true,
    sameSite: "strict"
  };

  try {
    const response = NextResponse.json({ success: true });
    
    // 1. Récupération du Refresh Token
    const refreshToken = request.cookies.get("__Host-refresh_token")?.value;
    
    // 2. Révocation en base de données
    if (refreshToken) {
      await query(`DELETE FROM refresh_tokens WHERE token = $1`, [refreshToken]);
    }

    // 3. Suppression des cookies
    response.cookies.set("__Host-user_token", "", deleteCookieOptions);
    response.cookies.set("__Host-refresh_token", "", deleteCookieOptions);
    
    return response;
  } catch (err) {
    logError("POST /api/auth/logout", err);
    
    const response = NextResponse.json({ error: "Erreur partielle lors de la déconnexion" }, { status: 500 });
    response.cookies.set("__Host-user_token", "", deleteCookieOptions);
    response.cookies.set("__Host-refresh_token", "", deleteCookieOptions);
    
    return response;
  }
}