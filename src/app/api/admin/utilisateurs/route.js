import { query } from "@/lib/db";
import { NextResponse } from "next/server";
import { logError } from "@/lib/logger";
import { getUser, checkPermission } from "@/lib/auth";
import bcrypt from "bcryptjs";
import { permissionsDuRole, roleDansLesDroits } from "@/lib/roles";

export async function GET() {
  const { error } = await checkPermission("manage_users");
  if (error) return error;

  try {
    const result = await query(
      `SELECT u.id, u.nom, u.prenom, u.email, u.telephone, u.is_active, r.nom as role, u.created_at, u.admin_updated_at,
       (SELECT email FROM users WHERE id = u.admin_updated_by) as updated_by_name
       FROM users u
       JOIN roles r ON u.role_id = r.id 
       ORDER BY u.created_at DESC`
    );
    return NextResponse.json(result.rows);
  } catch (err) {
    logError("GET /api/admin/utilisateurs", err);
    return NextResponse.json({ error: "Erreur serveur" }, { status: 500 });
  }
}

export async function POST(request) {
  try {
    // 1. Vérification des droits : seul un admin peut créer des utilisateurs ici
    const adminUser = await getUser();
    if (!adminUser || adminUser.permissions?.manage_users !== true) {
      return NextResponse.json({ error: "Non autorisé" }, { status: 403 });
    }

    const body = await request.json();
    const nom = body.nom?.trim();
    const prenom = body.prenom?.trim();
    const email = body.email?.toLowerCase().trim();
    const telephone = body.telephone?.trim();
    const password = body.password;
    const roleId = body.roleId;

    // 2. Validation de base
    if (!nom || !prenom || !email || !telephone || !password || !roleId) {
      return NextResponse.json({ error: "Tous les champs sont obligatoires." }, { status: 400 });
    }
    if (typeof password !== "string" || !Number.isInteger(Number(roleId))) {
      return NextResponse.json({ error: "Données invalides." }, { status: 400 });
    }

    // Anti-élévation : on ne peut attribuer qu'un rôle dont les droits sont inclus dans les siens
    const permissionsRole = await permissionsDuRole(Number(roleId));
    if (!permissionsRole) {
      return NextResponse.json({ error: "Rôle invalide." }, { status: 400 });
    }
    if (!roleDansLesDroits(adminUser.permissions, permissionsRole)) {
      return NextResponse.json({ error: "Vous ne pouvez pas attribuer un rôle plus puissant que le vôtre." }, { status: 403 });
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return NextResponse.json({ error: "Adresse email invalide." }, { status: 400 });
    }

    // 3. Validation de la force du mot de passe
    const strongPasswordRegex = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&#])[A-Za-z\d@$!%*?&#]{8,}$/;
    if (!strongPasswordRegex.test(password)) {
      return NextResponse.json({ 
        error: "Le mot de passe doit contenir au moins 8 caractères, une majuscule, une minuscule, un chiffre et un caractère spécial." 
      }, { status: 400 });
    }

    // 4. Hachage du mot de passe
    const hash = await bcrypt.hash(password, 12);

    // 5. Insertion en base de données
    await query(
      `INSERT INTO users (nom, prenom, email, telephone, password, role_id) 
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [nom, prenom, email, telephone, hash, Number(roleId)]
    );

    return NextResponse.json({ success: true });
  } catch (err) {
    if (err.code === '23505') {
      return NextResponse.json({ error: "Cet email est déjà utilisé." }, { status: 409 });
    }
    logError("POST /api/admin/utilisateurs", err);
    return NextResponse.json({ error: "Erreur serveur" }, { status: 500 });
  }
}