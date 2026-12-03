// src/app/api/auth/me/route.js
// Retourne la session courante : user OU admin (selon le cookie présent)
import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import jwt from "jsonwebtoken";

const SECRET = process.env.JWT_SECRET;

function verify(token) {
  try { return jwt.verify(token, SECRET, { algorithms: ["HS256"] }); } catch { return null; }
}

export async function GET() {
  const jar = await cookies();

  // Priorité : admin > user
  const adminToken = jar.get("admin_token")?.value;
  if (adminToken) {
    const payload = verify(adminToken);
    if (payload) {
      return NextResponse.json({ role: "admin", nom: payload.nom, email: payload.email, id: payload.id });
    }
  }

  const userToken = jar.get("__Host-user_token")?.value;
  if (userToken) {
    const payload = verify(userToken);
    if (payload) {
      // Récupérer le téléphone depuis la BDD (non inclus dans le JWT)
      try {
        const { query } = await import("@/lib/db");
        // Remplacez les lignes 32-33 par ceci :
        const res = await query(`SELECT telephone FROM users WHERE id = $1`, [payload.id]);
        let telephone = res.rows[0]?.telephone || "";

        // // Masquage au format "06 ** ** ** 78"
        // if (telephone.length >= 10) {
        //   const telClean = telephone.replace(/\s+/g, '');
        //   telephone = telClean.slice(0, 2) + " ** ** ** " + telClean.slice(-2);
        // }

        // Puis injectez cette variable masquée dans la réponse
        return NextResponse.json({
          permissions: payload.permissions || "",
          role: payload.role,
          id: payload.id,
          nom: payload.nom,
          prenom: payload.prenom,
          email: payload.email,
          telephone,
        });
      } catch {
        return NextResponse.json({ permissions: "",role: "user", id: payload.id, nom: payload.nom, prenom: payload.prenom, email: payload.email, telephone: "" });
      }
    }
  }

  return NextResponse.json({ role: null });
}
