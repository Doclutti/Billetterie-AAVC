// src/app/api/auth/login/route.js
// Connexion utilisateur (client)
import { query } from "@/lib/db";
import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import crypto from "crypto";
import { logError } from "@/lib/logger";

const SECRET = process.env.JWT_SECRET;

// Hash factice : permet de dépenser le même temps de calcul quand l'email est inconnu
// (évite de distinguer « email inconnu » de « mot de passe faux » par le temps de réponse)
const HASH_FACTICE = "$2b$12$eyRjcsuecZ7GGIGJbHmzy..SQEkrYQgFjAX3vZ133mrWMpaUL9T..";

export async function POST(request) {
  try {
    const { email, password } = await request.json();
    if (!email || !password || typeof email !== "string" || typeof password !== "string" || password.length > 200) {
      return NextResponse.json({ error: "Email et mot de passe requis." }, { status: 400 });
    }

    const result = await query(
      `SELECT u.id, u.email, u.nom, u.prenom, u.telephone, u.password, u.is_active, r.nom as role, r.permissions 
      FROM users u 
      JOIN roles r ON u.role_id = r.id 
      WHERE u.email = $1`,
      [email.toLowerCase().trim()]
    );
    const user = result.rows[0];
    const valid = await bcrypt.compare(password, user ? user.password : HASH_FACTICE);
    if (!user || !valid) {
      return NextResponse.json({ error: "Identifiants incorrects." }, { status: 401 });
    }
    // Le statut du compte n'est révélé qu'à celui qui connaît le mot de passe
    if (user.is_active === false) {
      return NextResponse.json({ error: "Ce compte a été désactivé par un administrateur." }, { status: 403 });
    }


    // 1. Création de l'Access Token (durée de vie courte : 15 minutes)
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

    // 2. Création du Refresh Token (jeton opaque aléatoire) et calcul de son expiration (7 jours)
    const refreshToken = crypto.randomBytes(40).toString("hex");
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

    // 3. Stockage du Refresh Token en base de données pour pouvoir le révoquer plus tard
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
        role: user.role, 
        permissions: user.permissions 
      },
    });

    // 4. Envoi des DEUX cookies sécurisés
    response.cookies.set("__Host-user_token", accessToken, {
      httpOnly: true,
      secure: true, // Forcé à true pour __Host-
      sameSite: "strict",
      maxAge: 15 * 60, // 15 minutes en secondes
      path: "/",
    });

    response.cookies.set("__Host-refresh_token", refreshToken, {
      httpOnly: true,
      secure: true,
      sameSite: "strict",
      maxAge: 7 * 24 * 3600, // 7 jours en secondes
      path: "/",
    });

    return response;
  } catch (err) {
    logError("POST /api/auth/login", err.message);
    return NextResponse.json({ error: "Erreur serveur." }, { status: 500 });
  }
}
