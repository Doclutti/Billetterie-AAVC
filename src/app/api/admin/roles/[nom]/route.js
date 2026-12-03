import { query } from "@/lib/db";
import { NextResponse } from "next/server";
import { checkPermission } from "@/lib/auth";
import { logError } from "@/lib/logger";
import { permissionsValides, roleDansLesDroits } from "@/lib/roles";

export async function PUT(request, { params }) {
  const { user, error } = await checkPermission("manage_roles");
  if (error) return error;

  try {
    const nom = (await params).nom;
    const body = await request.json();

    // On bloque la modification des permissions pour l'admin et le rôle de base « user »
    if ((nom === "admin" || nom === "user") && body.permissions !== undefined) {
      return NextResponse.json({ error: "Les permissions de ce rôle système ne peuvent pas être modifiées" }, { status: 403 });
    }

    const roleRes = await query(`SELECT permissions FROM roles WHERE nom = $1`, [nom]);
    if (roleRes.rows.length === 0) {
      return NextResponse.json({ error: "Rôle introuvable" }, { status: 404 });
    }

    let label;
    if (body.label !== undefined) {
      if (typeof body.label !== "string" || !body.label.trim() || body.label.trim().length > 100) {
        return NextResponse.json({ error: "Libellé invalide" }, { status: 400 });
      }
      label = body.label.trim();
    }

    let permissions;
    if (body.permissions !== undefined) {
      permissions = permissionsValides(body.permissions);
      if (!permissions) {
        return NextResponse.json({ error: "Permissions invalides" }, { status: 400 });
      }
      // Anti-élévation : on ne peut ni toucher à un rôle plus puissant que le sien, ni accorder un droit qu'on n'a pas
      if (
        !roleDansLesDroits(user.permissions, roleRes.rows[0].permissions) ||
        !roleDansLesDroits(user.permissions, permissions)
      ) {
        return NextResponse.json({ error: "Vous ne pouvez pas accorder des droits que vous ne possédez pas" }, { status: 403 });
      }
    }

    // Mise à jour du label (nom affiché)
    if (label !== undefined) {
      await query(`UPDATE roles SET label = $1 WHERE nom = $2`, [label, nom]);
    }

    // Mise à jour des permissions
    if (permissions) {
      await query(`UPDATE roles SET permissions = $1 WHERE nom = $2`, [permissions, nom]);
    }

    return NextResponse.json({ success: true });
  } catch (err) {
    logError("PUT /api/admin/roles/[nom]", err);
    return NextResponse.json({ error: "Erreur serveur" }, { status: 500 });
  }
}

export async function DELETE(request, { params }) {
  const { error } = await checkPermission("manage_roles");
  if (error) return error;

  try {
    const nom = (await params).nom;

    // Sécurité stricte : interdiction de supprimer les rôles de base
    if (nom === "admin" || nom === "user") {
      return NextResponse.json({ error: "Ce rôle système ne peut pas être supprimé." }, { status: 403 });
    }

    await query(`DELETE FROM roles WHERE nom = $1`, [nom]);
    
    return NextResponse.json({ success: true });
  } catch (err) {
    // Erreur 23503 : Violation de contrainte de clé étrangère (un user a encore ce rôle)
    if (err.code === '23503') {
      return NextResponse.json({ error: "Impossible de supprimer : des utilisateurs possèdent encore ce rôle." }, { status: 409 });
    }
    return NextResponse.json({ error: "Erreur serveur" }, { status: 500 });
  }
}