import { query } from "@/lib/db";
import { NextResponse } from "next/server";
import crypto from "crypto";
import bcrypt from "bcryptjs";
import { logError } from "@/lib/logger";

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const token = searchParams.get("token");

    if (!token) {
      return NextResponse.json({ valid: false }, { status: 400 });
    }

    const tokenHash = crypto.createHash("sha256").update(token).digest("hex");

    const result = await query(
      `SELECT id FROM password_reset_tokens
       WHERE token_hash = $1 AND expires_at > CURRENT_TIMESTAMP`,
      [tokenHash]
    );

    if (result.rows.length === 0) {
      return NextResponse.json({ valid: false }, { status: 400 });
    }

    return NextResponse.json({ valid: true });
  } catch (err) {
    logError("GET /api/auth/reset-password", err.message);
    return NextResponse.json({ valid: false }, { status: 500 });
  }
}

export async function POST(request) {
  try {
    const { token, password } = await request.json();
    if (typeof token !== "string" || typeof password !== "string" || !token) {
      return NextResponse.json({ error: "Requête invalide." }, { status: 400 });
    }
    const strongPasswordRegex = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&#])[A-Za-z\d@$!%*?&#]{8,}$/;
    if (!strongPasswordRegex.test(password)) {
      return NextResponse.json(
        { error: "Le mot de passe doit contenir au moins 8 caractères, une majuscule, une minuscule, un chiffre et un caractère spécial." },
        { status: 400 }
      );
    }

    const tokenHash = crypto.createHash("sha256").update(token).digest("hex");

    // Consommation atomique : le jeton ne peut servir qu'une seule fois, même en cas de requêtes simultanées
    const result = await query(
      `DELETE FROM password_reset_tokens
       WHERE token_hash = $1 AND expires_at > CURRENT_TIMESTAMP
       RETURNING user_id`,
      [tokenHash]
    );

    if (result.rows.length === 0) {
      return NextResponse.json(
        { error: "Ce lien est invalide ou a expiré." },
        { status: 400 }
      );
    }

    const { user_id } = result.rows[0];
    const hashedPassword = await bcrypt.hash(password, 12);

    // Mise à jour du mot de passe + suppression du token + révocation des sessions actives
    await query(`UPDATE users SET password = $1 WHERE id = $2`, [hashedPassword, user_id]);
    await query(`DELETE FROM password_reset_tokens WHERE user_id = $1`, [user_id]); // autres jetons du même compte
    await query(`DELETE FROM refresh_tokens WHERE user_id = $1`, [user_id]);

    return NextResponse.json({ success: true });
  } catch (err) {
    logError("POST /api/auth/reset-password", err.message);
    return NextResponse.json({ error: "Erreur serveur." }, { status: 500 });
  }
}