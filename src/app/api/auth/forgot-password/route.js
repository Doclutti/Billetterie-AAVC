import { query } from "@/lib/db";
import { NextResponse } from "next/server";
import crypto from "crypto";
import { sendPasswordResetEmail } from "@/lib/email";
import { logError } from "@/lib/logger";

export async function POST(request) {
  try {
    const { email } = await request.json();
    if (!email) {
      return NextResponse.json({ error: "Email requis." }, { status: 400 });
    }

    const result = await query(
      `SELECT id, email, prenom, is_active FROM users WHERE email = $1`,
      [email.toLowerCase().trim()]
    );

    // On renvoie toujours "success: true" pour ne pas révéler si un email existe en BDD
    if (result.rows.length > 0 && result.rows[0].is_active !== false) {
      const user = result.rows[0];
      const rawToken = crypto.randomBytes(32).toString("hex");
      const tokenHash = crypto.createHash("sha256").update(rawToken).digest("hex");
      const expiresAt = new Date(Date.now() + 60 * 60 * 1000); // 1 heure

      // Supprime les anciens tokens de cet utilisateur
      await query(`DELETE FROM password_reset_tokens WHERE user_id = $1`, [user.id]);
      await query(
        `INSERT INTO password_reset_tokens (user_id, token_hash, expires_at) VALUES ($1, $2, $3)`,
        [user.id, tokenHash, expiresAt]
      );

      // URL de base issue UNIQUEMENT de la configuration serveur : l'en-tête Origin/Host est contrôlé par l'appelant
      const baseUrl = process.env.NEXT_PUBLIC_SITE_URL;
      if (!baseUrl) {
        throw new Error("NEXT_PUBLIC_SITE_URL non défini");
      }
      const resetUrl = `${baseUrl.replace(/\/+$/, "")}/reset-password?token=${rawToken}`;

      await sendPasswordResetEmail(user, resetUrl);
    }

    return NextResponse.json({ success: true });
  } catch (err) {
    logError("POST /api/auth/forgot-password", err.message);
    return NextResponse.json({ error: "Erreur serveur." }, { status: 500 });
  }
}