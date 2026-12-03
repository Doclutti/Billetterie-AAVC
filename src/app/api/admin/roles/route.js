import { query } from "@/lib/db";
import { NextResponse } from "next/server";
import { checkPermission } from "@/lib/auth";

export async function GET() {
  // La liste des rôles sert aussi au formulaire de création d'utilisateur
  const { error } = await checkPermission(["manage_roles", "manage_users"]);
  if (error) return error;

  try {
    const result = await query(`SELECT id, nom, label, permissions FROM roles ORDER BY nom ASC`);
    return NextResponse.json(result.rows);
  } catch (err) {
    return NextResponse.json({ error: "Erreur serveur" }, { status: 500 });
  }
}

export async function POST(request) {
  const { error } = await checkPermission("manage_roles");
  if (error) return error;

  try {
    const { label } = await request.json();
    
    if (!label || !label.trim()) {
      return NextResponse.json({ error: "Le nom du rôle est requis" }, { status: 400 });
    }

    // Création d'un identifiant technique propre (ex: "Super Guichet" -> "super_guichet")
    const nom = label.trim().toLowerCase().replace(/[^a-z0-9]/g, '_');

    // On insère avec des permissions vides par défaut (le front les lira comme 'false')
    const result = await query(
      `INSERT INTO roles (nom, label) VALUES ($1, $2) RETURNING id, nom, label`,
      [nom, label.trim()]
    );

    return NextResponse.json(result.rows[0]);
  } catch (err) {
    if (err.code === '23505') { // Code d'erreur PostgreSQL pour violation de contrainte unique
      return NextResponse.json({ error: "Un rôle avec ce nom existe déjà" }, { status: 409 });
    }
    return NextResponse.json({ error: "Erreur serveur" }, { status: 500 });
  }
}