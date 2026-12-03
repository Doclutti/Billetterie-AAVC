import { query } from "@/lib/db";
import { NextResponse } from "next/server";
import { getUser } from "@/lib/auth";
import bcrypt from "bcryptjs";
import { logError } from "@/lib/logger";
import { permissionsDuRole, roleDansLesDroits } from "@/lib/roles";

// MODIFICATION
export async function PUT(request, { params }) {
  try {
    const id = parseInt((await params).id);
    const body = await request.json();
    
    const adminUser = await getUser();
    if (!adminUser || adminUser.permissions?.manage_users !== true) {
      return NextResponse.json({ error: "Non autorisé" }, { status: 403 });
    }
    if (adminUser.id === id) {
      return NextResponse.json({ error: "Vous ne pouvez pas modifier votre propre profil ici." }, { status: 403 });
    }

    const existingUser = await query(`SELECT * FROM users WHERE id = $1`, [id]);
    if (existingUser.rows.length === 0) return NextResponse.json({ error: "Introuvable" }, { status: 404 });
    const current = existingUser.rows[0];

    // Anti-élévation : on ne modifie pas un compte plus puissant que le sien, ni vers un rôle plus puissant
    const permissionsActuelles = await permissionsDuRole(current.role_id);
    if (!roleDansLesDroits(adminUser.permissions, permissionsActuelles)) {
      return NextResponse.json({ error: "Vous ne pouvez pas modifier un compte plus privilégié que le vôtre." }, { status: 403 });
    }
    if (body.roleId && String(body.roleId) !== String(current.role_id)) {
      const roleCible = Number(body.roleId);
      const permissionsCible = Number.isInteger(roleCible) ? await permissionsDuRole(roleCible) : null;
      if (!permissionsCible) {
        return NextResponse.json({ error: "Rôle invalide." }, { status: 400 });
      }
      if (!roleDansLesDroits(adminUser.permissions, permissionsCible)) {
        return NextResponse.json({ error: "Vous ne pouvez pas attribuer un rôle plus puissant que le vôtre." }, { status: 403 });
      }
    }
    if (body.is_active !== undefined && typeof body.is_active !== "boolean") {
      return NextResponse.json({ error: "Données invalides." }, { status: 400 });
    }
    for (const champ of ["nom", "prenom", "email", "telephone"]) {
      if (body[champ] !== undefined && (typeof body[champ] !== "string" || !body[champ].trim())) {
        return NextResponse.json({ error: "Données invalides." }, { status: 400 });
      }
    }
    if (body.password !== undefined && typeof body.password !== "string") {
      return NextResponse.json({ error: "Données invalides." }, { status: 400 });
    }

    const nom = body.nom !== undefined ? body.nom.trim() : current.nom;
    const prenom = body.prenom !== undefined ? body.prenom.trim() : current.prenom;
    const email = body.email !== undefined ? body.email.toLowerCase().trim() : current.email;
    const telephone = body.telephone !== undefined ? body.telephone.trim() : current.telephone;
    const is_active = body.is_active !== undefined ? body.is_active : current.is_active; // NOUVEAU
    const role_id = body.roleId ? Number(body.roleId) : current.role_id;

    let finalPassword = current.password;
    if (body.password && body.password.trim() !== "") {
      const strongPasswordRegex = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&#])[A-Za-z\d@$!%*?&#]{8,}$/;
      if (!strongPasswordRegex.test(body.password)) {
        return NextResponse.json({ error: "Le mot de passe doit contenir au moins 8 caractères, une majuscule, une minuscule, un chiffre et un caractère spécial."}, { status: 400 });
      }
      finalPassword = await bcrypt.hash(body.password, 12);
    }

    await query(
      `UPDATE users 
       SET nom = $1, prenom = $2, email = $3, telephone = $4, role_id = $5, password = $6, is_active = $7, admin_updated_at = NOW(), admin_updated_by = $8 
       WHERE id = $9`,
      [nom, prenom, email, telephone, role_id, finalPassword, is_active, adminUser.id, id]
    );

    // Changement de rôle, désactivation ou nouveau mot de passe : les sessions ouvertes sont révoquées
    // (sinon l'ancien refresh token redonnerait les anciennes permissions)
    if (
      String(role_id) !== String(current.role_id) ||
      is_active === false ||
      finalPassword !== current.password
    ) {
      await query(`DELETE FROM refresh_tokens WHERE user_id = $1`, [id]);
    }

    return NextResponse.json({ success: true });
  } catch (err) {
    if (err.code === '23505') return NextResponse.json({ error: "Cet email est déjà utilisé." }, { status: 409 });
    logError("PUT /api/admin/utilisateurs/[id]", err);
    return NextResponse.json({ error: "Erreur serveur" }, { status: 500 });
  }
}

// SUPPRESSION
export async function DELETE(request, { params }) {
  try {
    const id = parseInt((await params).id);
    const adminUser = await getUser();
    
    if (!adminUser || adminUser.permissions?.manage_users !== true) {
      return NextResponse.json({ error: "Non autorisé" }, { status: 403 });
    }
    if (adminUser.id === id) {
      return NextResponse.json({ error: "Vous ne pouvez pas supprimer votre propre compte." }, { status: 403 });
    }

    const cible = await query(`SELECT role_id FROM users WHERE id = $1`, [id]);
    if (cible.rows.length > 0) {
      const permissionsCible = await permissionsDuRole(cible.rows[0].role_id);
      if (!roleDansLesDroits(adminUser.permissions, permissionsCible)) {
        return NextResponse.json({ error: "Vous ne pouvez pas supprimer un compte plus privilégié que le vôtre." }, { status: 403 });
      }
    }

    // Vérifier s'il a des réservations payées pour des spectacles à venir
    const reservationsResult = await query(
      `SELECT r.id 
       FROM reservations r
       JOIN seances s ON r.seance_id = s.id
       WHERE r.user_id = $1 
         AND r.statut = 'payee' 
         AND r.rembourse_le IS NULL 
         AND s.date_heure > NOW() 
       LIMIT 1`,
      [id]
    );

    if (reservationsResult.rows.length > 0) {
      return NextResponse.json({ 
        error: "Impossible de supprimer ce compte car il possède des billets valides pour des spectacles à venir. Veuillez le désactiver." 
      }, { status: 409 });
    }

    await query(`DELETE FROM users WHERE id = $1`, [id]);
    
    return NextResponse.json({ success: true });
  } catch (err) {
    // Code 23503 : Foreign Key Violation (Ex: L'utilisateur a des réservations liées)
    if (err.code === '23503') {
      return NextResponse.json({ 
        error: "Impossible de supprimer ce compte car il est lié à des réservations existantes. Veuillez plutôt le désactiver." 
      }, { status: 409 });
    }
    logError("DELETE /api/admin/utilisateurs/[id]", err);
    return NextResponse.json({ error: "Erreur serveur, vérifiez si l'utilisateur n'a pas des réservations en cours" }, { status: 500 });
  }
}