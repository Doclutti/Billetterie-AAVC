"use client";
import { useState, useEffect } from "react";
import Link from "next/link";
import { useAdminPermissions } from "@/components/AdminPermissionsProvider";

// Liste des permissions disponibles dans l'application
const PERMISSIONS_LIST = [
  { key: "access_admin", label: "Accéder à l'administration" },
  { key: "manage_spectacles", label: "Gérer les spectacles" },
  { key: "manage_salle", label: "Création de salle (gérer les salles)" },
  { key: "manage_actualites", label: "Gérer les actualités" },
  { key: "manage_reservations", label: "Gérer les réservations et paiements" },
  { key: "scan_tickets", label: "Scanner les billets (Contrôle d'accès)" },
  { key: "manage_users", label: "Gérer les utilisateurs" },
  { key: "manage_roles", label: "Gérer les rôles et permissions" },
  { key: "manage_contacts", label: "Gérer la boite de réception" },
  { key: "manage_settings", label: "Gérer les paramètres du site" }
];

export default function AdminRolesPage() {
  const permissions = useAdminPermissions();
  const [roles, setRoles] = useState([]);
  const [msg, setMsg] = useState(null);
  const [showAddForm, setShowAddForm] = useState(false);
  const [newRoleLabel, setNewRoleLabel] = useState("");
  const [newRoleSalle, setNewRoleSalle] = useState(false); // case « Création de salle » du formulaire de création
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [editingRole, setEditingRole] = useState(null); // Stocke le 'nom' du rôle en cours d'édition
  const [editRoleLabel, setEditRoleLabel] = useState("");

    useEffect(() => {
    if (permissions?.manage_roles) {
      loadRoles();
    }
  }, [permissions?.manage_roles]);

  if (!permissions?.manage_roles) {
    return (
      <div style={{ textAlign: "center", padding: "100px 20px" }}>
        <h1 style={{ fontSize: 24, fontWeight: 800, marginBottom: 16, color: "#dc2626" }}>
          Accès refusé 🛑
        </h1>
        <p style={{ color: "#57606a", marginBottom: 24 }}>
          Vous n'avez pas la permission de gérer les rôles et permissions.
        </p>
        <Link href="/admin" className="btn btn-secondary">
          Retour au tableau de bord
        </Link>
      </div>
    );
  }

  async function loadRoles() {
    const res = await fetch("/api/admin/roles");
    if (res.ok) setRoles(await res.json());
  }

  function showMessage(type, text) {
    setMsg({ type, text });
    setTimeout(() => setMsg(null), 3500);
  }
  
  // --- ACTIONS PERMISSIONS ---
  async function togglePermission(roleNom, permKey, currentValue) {
    if (roleNom === "admin") return; // On bloque la modif UI pour admin et client

    const role = roles.find((r) => r.nom === roleNom);
    const updatedPermissions = { ...role.permissions, [permKey]: !currentValue };

    const res = await fetch(`/api/admin/roles/${roleNom}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ permissions: updatedPermissions }),
    });

    if (res.ok) {
      setRoles(roles.map(r => r.nom === roleNom ? { ...r, permissions: updatedPermissions } : r));
      showMessage("success", "Permissions mises à jour.");
    } else {
      showMessage("error", "Erreur de mise à jour.");
    }
  }

  // --- ACTION CRÉATION ---
  async function handleCreateRole(e) {
    e.preventDefault();
    setIsSubmitting(true);
    
    const res = await fetch("/api/admin/roles", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ label: newRoleLabel }),
    });
    if (res.ok) {
      let newRole = await res.json();
      let permissionSalleOk = true;
      if (newRoleSalle) {
        // Case cochée à la création : le rôle passe directement à manage_salle = true
        const perms = { ...(newRole.permissions || {}), manage_salle: true };
        const r2 = await fetch(`/api/admin/roles/${newRole.nom}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ permissions: perms }),
        });
        if (r2.ok) newRole = { ...newRole, permissions: perms };
        else permissionSalleOk = false;
      }
      setRoles([...roles, newRole]);
      setNewRoleLabel("");
      setNewRoleSalle(false);
      setShowAddForm(false);
      if (permissionSalleOk) showMessage("success", "Nouveau rôle créé avec succès.");
      else showMessage("error", "Rôle créé, mais la permission « Création de salle » n'a pas pu être appliquée.");
    } else {
      const data = await res.json();
      showMessage("error", data.error || "Erreur de création.");
    }
    setIsSubmitting(false);
  }

  // --- ACTIONS ÉDITION LABEL ---
  function startEditing(role) {
    setEditingRole(role.nom);
    setEditRoleLabel(role.label);
  }
  async function handleSaveEdit(roleNom) {
    if (!editRoleLabel.trim()) return;
    const res = await fetch(`/api/admin/roles/${roleNom}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ label: editRoleLabel }),
    });
    if (res.ok) {
      setRoles(roles.map(r => r.nom === roleNom ? { ...r, label: editRoleLabel.trim() } : r));
      setEditingRole(null);
      showMessage("success", "Nom du rôle mis à jour.");
    } else {
      showMessage("error", "Erreur lors de la mise à jour.");
    }
  }
  // --- ACTION SUPPRESSION ---
  async function handleDeleteRole(roleNom) {
    if (!confirm("Attention : Voulez-vous vraiment supprimer ce rôle ?")) return;
    const res = await fetch(`/api/admin/roles/${roleNom}`, {
      method: "DELETE",
    });
    if (res.ok) {
      setRoles(roles.filter(r => r.nom !== roleNom));
      showMessage("success", "Rôle supprimé avec succès.");
    } else {
      const data = await res.json();
      showMessage("error", data.error || "Erreur lors de la suppression.");
    }
  }

  return (
    <div style={{ padding: "32px 40px", background: "#f7f8fa", minHeight: "100vh" }}>
      
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 24 }}>
        <h1 style={{ fontSize: 22, fontWeight: 800 }}>Gestion des Rôles & Permissions</h1>
        <button className="btn btn-primary" onClick={() => setShowAddForm(!showAddForm)}>
          {showAddForm ? "Annuler" : "+ Créer un rôle"}
        </button>
      </div>
      
      {msg && <div className={`alert alert-${msg.type}`} style={{ marginBottom: 16 }}>{msg.text}</div>}

      {showAddForm && (
        <div style={{ background: "#fff", padding: "20px", borderRadius: "10px", border: "1px solid #e5e7eb", marginBottom: 24, maxWidth: 620 }}>
          <h2 style={{ fontSize: 16, marginBottom: 12 }}>Nouveau rôle</h2>
          <form onSubmit={handleCreateRole} style={{ display: "flex", gap: 12, alignItems: "flex-end" }}>
            <div className="field" style={{ flex: 1, marginBottom: 0 }}>
              <label>Nom du rôle (affiché)</label>
              <input type="text" value={newRoleLabel} onChange={(e) => setNewRoleLabel(e.target.value)} placeholder="Ex: Bénévole, Ouvreur..." required />
            </div>
            <button type="submit" className="btn btn-primary" disabled={isSubmitting || !newRoleLabel.trim()}>
              {isSubmitting ? "Création..." : "Enregistrer"}
            </button>
          </form>
        </div>
      )}

      <div style={{ display: "flex", gap: "20px", flexWrap: "wrap" }}>
        {roles.map((role) => {
          const isSystemRole = role.nom === "admin" || role.nom === "user";
          if ( role.nom === "user" ) return null; // On ne montre pas le rôle "user" dans l'UI admin
          else {
            return (
              <div key={role.nom} style={{ background: "#fff", padding: "20px", borderRadius: "10px", border: "1px solid #e5e7eb", flex: "1 1 300px", opacity: role.nom === "admin" ? 0.9 : 1 }}>
                
                {/* HEADER DU RÔLE */}
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 16 }}>
                  {editingRole === role.nom ? (
                    <div style={{ display: "flex", gap: 8, flex: 1, marginRight: 16 }}>
                      <input 
                        type="text" 
                        value={editRoleLabel} 
                        onChange={(e) => setEditRoleLabel(e.target.value)} 
                        style={{ flex: 1, padding: "4px 8px", borderRadius: 4, border: "1px solid #d1d5db" }}
                        autoFocus
                      />
                      <button onClick={() => handleSaveEdit(role.nom)} className="btn btn-primary" style={{ padding: "4px 8px", fontSize: 12 }}>OK</button>
                      <button onClick={() => setEditingRole(null)} className="btn btn-secondary" style={{ padding: "4px 8px", fontSize: 12 }}>Annuler</button>
                    </div>
                  ) : (
                    <div>
                      <h2 style={{ fontSize: 18, marginBottom: 0 }}>{role.label} <span style={{fontSize: 12, color:"#57606a", fontWeight:400}}>({role.nom})</span></h2>
                    </div>
                  )}

                  {/* BOUTONS ACTIONS */}
                  {!isSystemRole && editingRole !== role.nom && (
                    <div style={{ display: "flex", gap: 8 }}>
                      <button onClick={() => startEditing(role)} style={styles.iconBtn} title="Modifier le nom">✏️</button>
                      <button onClick={() => handleDeleteRole(role.nom)} style={styles.iconBtn} title="Supprimer ce rôle">🗑️</button>
                    </div>
                  )}
                </div>
                
                {/* PERMISSIONS */}
                <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                  {PERMISSIONS_LIST.map((perm) => {
                    const isChecked = role.nom === "admin" ? true : role?.permissions ? !!role?.permissions[perm.key] : false;
                    const isDisabled = role.nom === "admin";

                    return (
                      <label key={perm.key} style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 14, cursor: isDisabled ? "not-allowed" : "pointer", opacity: isDisabled ? 0.6 : 1 }}>
                        <input
                          type="checkbox"
                          checked={isChecked}
                          disabled={isDisabled}
                          onChange={() => togglePermission(role.nom, perm.key, isChecked)}
                        />
                        {perm.label}
                      </label>
                    );
                  })}
                </div>
                {(role.nom === "admin") && (
                  <p style={{ fontSize: 11, color: "#9ca3af", marginTop: 12 }}>Les permissions administrateur sont fixes et totales.</p>
                )}
              </div>
            );
          }
        })}
      </div>
    </div>
  );
}

const styles = {
  iconBtn: {
    background: "none",
    border: "1px solid #e5e7eb",
    borderRadius: 4,
    cursor: "pointer",
    padding: "4px 6px",
    fontSize: 14,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
  }
};