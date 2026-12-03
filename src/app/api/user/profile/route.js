import { query } from "@/lib/db";
import { NextResponse } from "next/server";
import { getUser } from "@/lib/auth";
import { logError } from "@/lib/logger";
import bcrypt from "bcryptjs";

export async function PUT(request) {
  try {
    const user = await getUser();
    if (!user) return NextResponse.json({ error: "Non authentifié" }, { status: 401 });

    const body = await request.json();
    const { nom, prenom, telephone, password } = body;

    if (
      [nom, prenom, telephone].some((v) => typeof v !== "string" || !v.trim()) ||
      (password !== undefined && password !== null && typeof password !== "string")
    ) {
      return NextResponse.json({ error: "Nom, prénom et téléphone obligatoires." }, { status: 400 });
    }
    if (nom.trim().length > 100 || prenom.trim().length > 100) {
      return NextResponse.json({ error: "Nom ou prénom trop long." }, { status: 400 });
    }
    if (!/^[\d\s\+\-\(\)\.]{6,20}$/.test(telephone.trim())) {
      return NextResponse.json({ error: "Numéro de téléphone invalide." }, { status: 400 });
    }

    let sql = `UPDATE users SET nom = $1, prenom = $2, telephone = $3`;
    let params = [nom.trim(), prenom.trim(), telephone.trim()];

    // Si l'utilisateur a rempli le champ mot de passe, on le modifie
    if (password && password.trim() !== "") {
      const strongPasswordRegex = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&#])[A-Za-z\d@$!%*?&#]{8,}$/;
      if (!strongPasswordRegex.test(password)) {
        return NextResponse.json({ error: "Le mot de passe n'est pas assez sécurisé.\nIl doit contenir 8 caractères min., majuscule, minuscule, chiffre et caractère spécial." }, { status: 400 });
      }
      const hash = await bcrypt.hash(password, 12);
      sql += `, password = $4`;
      params.push(hash);
    }

    sql += ` WHERE id = $${params.length + 1}`;
    params.push(user.id);

    await query(sql, params);
    
    return NextResponse.json({ success: true });
  } catch (err) {
    logError("PUT /api/user/profile", err);
    return NextResponse.json({ error: "Erreur serveur" }, { status: 500 });
  }
}