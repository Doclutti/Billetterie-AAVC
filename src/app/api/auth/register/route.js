// src/app/api/auth/register/route.js
// Créer un compte utilisateur (client)
import { query } from "@/lib/db";
import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import crypto from "crypto";
import { logError } from "@/lib/logger";

const SECRET = process.env.JWT_SECRET;

export async function POST(request) {
  try {
    const { nom, prenom, email, telephone, password } = await request.json();

    // Validation
    if ([nom, prenom, email, telephone, password].some((v) => typeof v !== "string")) {
      return NextResponse.json({ error: "Tous les champs sont obligatoires." }, { status: 400 });
    }
    if (!nom.trim() || !prenom.trim() || !email.trim() || !telephone.trim() || !password) {
      return NextResponse.json({ error: "Tous les champs sont obligatoires." }, { status: 400 });
    }
    if (nom.trim().length > 100 || prenom.trim().length > 100 || email.trim().length > 255 || password.length > 200) {
      return NextResponse.json({ error: "Un des champs est trop long." }, { status: 400 });
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      return NextResponse.json({ error: "Adresse email invalide." }, { status: 400 });
    }
    if (!/^[\d\s\+\-\(\)\.]{6,20}$/.test(telephone)) {
      return NextResponse.json({ error: "Numéro de téléphone invalide." }, { status: 400 });
    }
    const strongPasswordRegex = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&#])[A-Za-z\d@$!%*?&#]{8,}$/;
    
    if (!strongPasswordRegex.test(password)) {
      return NextResponse.json({ 
        error: "Le mot de passe doit contenir au moins 8 caractères, une majuscule, une minuscule, un chiffre et un caractère spécial." 
      }, { status: 400 });
    }

    // Message générique : ne doit pas permettre de déterminer si un email est déjà inscrit
    const genericError = () =>
      NextResponse.json(
        { error: "Impossible de créer le compte avec ces informations." },
        { status: 400 }
      );

    // Le hash est calculé avant la vérification d'unicité pour que le temps de réponse
    // soit identique que l'email existe ou non
    const hash = await bcrypt.hash(password, 12);

    const existing = await query(`SELECT id FROM users WHERE email = $1`, [email.toLowerCase().trim()]);
    if (existing.rows.length > 0) {
      return genericError();
    }

    let result;
    try {
      result = await query(
        `WITH new_user AS (
           INSERT INTO users (nom, prenom, email, telephone, password, role_id)
           VALUES ($1, $2, $3, $4, $5, (SELECT id FROM roles WHERE nom = 'user'))
           RETURNING id, nom, prenom, email, telephone, role_id
         )
         SELECT u.id, u.nom, u.prenom, u.email, u.telephone, r.nom AS role, r.permissions
         FROM new_user u
         JOIN roles r ON u.role_id = r.id`,
        [nom.trim(), prenom.trim(), email.toLowerCase().trim(), telephone.trim(), hash]
      );
    } catch (insertErr) {
      // Violation de contrainte UNIQUE (inscriptions concurrentes avec le même email)
      if (insertErr.code === "23505") return genericError();
      throw insertErr;
    }

    const user = result.rows[0];

    // Connecter immédiatement après inscription avec toutes les données RBAC
    // 1. Création de l'Access Token (15 minutes)
    const accessToken = jwt.sign(
      { 
        id: user.id, 
        email: user.email, 
        nom: user.nom, 
        prenom: user.prenom, 
        role: user.role,
        permissions: user.permissions
      },
      SECRET,
      { algorithm: "HS256", expiresIn: "15m" }
    );

    // 2. Création et stockage du Refresh Token (7 jours)
    const refreshToken = crypto.randomBytes(40).toString("hex");
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

    await query(
      `INSERT INTO refresh_tokens (user_id, token, expires_at) VALUES ($1, $2, $3)`,
      [user.id, refreshToken, expiresAt]
    );

    const response = NextResponse.json({ 
      success: true, 
      user: { 
        id: user.id, 
        nom: user.nom, 
        prenom: user.prenom, 
        email: user.email, 
        telephone: user.telephone,
        role: user.role 
      } 
    });
    
    // 3. Envoi des deux cookies
    response.cookies.set("__Host-user_token", accessToken, {
      httpOnly: true,
      secure: true,
      sameSite: "strict",
      maxAge: 15 * 60,
      path: "/",
    });

    response.cookies.set("__Host-refresh_token", refreshToken, {
      httpOnly: true,
      secure: true,
      sameSite: "strict",
      maxAge: 7 * 24 * 3600,
      path: "/",
    });

    return response;
  } catch (err) {
    logError("POST /api/auth/register", err.message);
    return NextResponse.json({ error: "Erreur serveur." }, { status: 500 });
  }
}
