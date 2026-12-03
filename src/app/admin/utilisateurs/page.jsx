"use client";
import { useState, useEffect } from "react";
import { logError } from "@/lib/logger";
import Link from "next/link";
import { useAdminPermissions } from "@/components/AdminPermissionsProvider";

export default function AdminUsersPage() {
  const permissions = useAdminPermissions();
  const [users, setUsers] = useState([]);
  const [searchTerm, setSearchTerm] = useState("");
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState(null);
  const [rolesList, setRolesList] = useState([]);
  const [currentAdminId, setCurrentAdminId] = useState(null);
  
  const [showModal, setShowModal] = useState(false);
  const [editingUserId, setEditingUserId] = useState(null);
  const [formData, setFormData] = useState({});
  const [isSubmitting, setIsSubmitting] = useState(false);



  useEffect(() => {
    if (permissions?.manage_users) {
       loadUsers();
       loadRolesList();
       fetchCurrentUser();
    }
  }, [permissions?.manage_users]);

  if (!permissions?.manage_users) {
    return (
      <div style={{ textAlign: "center", padding: "100px 20px" }}>
        <h1 style={{ fontSize: 24, fontWeight: 800, marginBottom: 16, color: "#dc2626" }}>
          Accès refusé 🛑
        </h1>
        <p style={{ color: "#57606a", marginBottom: 24 }}>
          Vous n'avez pas la permission de gérer les utilisateurs.
        </p>
        <Link href="/admin" className="btn btn-secondary">
          Retour au tableau de bord
        </Link>
      </div>
    );
  }

  async function fetchCurrentUser() {
    const res = await fetch("/api/auth/me");
    if (res.ok) setCurrentAdminId((await res.json()).id);
  }

  async function loadRolesList() {
    const res = await fetch("/api/admin/roles");
    if (res.ok) setRolesList(await res.json());
  }

  async function loadUsers() {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/utilisateurs");
      if (res.ok) {
        const data = await res.json();
        setUsers(Array.isArray(data) ? data : []);
      }
    } catch (e) {
      logError(e);
    } finally {
      setLoading(false);
    }
  }

  function showMessage(type, text) {
    setMsg({ type, text });
    setTimeout(() => setMsg(null), 4000);
  }

  function openCreateModal() {
    setEditingUserId(null);
    setFormData({
      nom: "", prenom: "", email: "", telephone: "", password: "",
      roleId: rolesList.find(r => r.nom === "user")?.id || "",
      is_active: true
    });
    setShowModal(true);
  }

  function openEditModal(user) {
    setEditingUserId(user.id);
    setFormData({
      nom: user.nom, prenom: user.prenom, email: user.email, telephone: user.telephone,
      password: "",
      roleId: rolesList.find(r => r.nom === user.role)?.id || "",
      is_active: user.is_active
    });
    setShowModal(true);
  }

  function closeModal() {
    setShowModal(false);
    setEditingUserId(null);
    setFormData({});
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setIsSubmitting(true);
    const isCreating = editingUserId === null;
    const url = isCreating ? `/api/admin/utilisateurs` : `/api/admin/utilisateurs/${editingUserId}`;
    const method = isCreating ? "POST" : "PUT";

    try {
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(formData),
      });
      if (res.ok) {
        showMessage("success", isCreating ? "Utilisateur créé avec succès." : "Utilisateur mis à jour.");
        closeModal();
        loadUsers(); 
      } else {
        const data = await res.json();
        showMessage("error", data.error || "Erreur lors de l'opération.");
      }
    } catch (e) {
      showMessage("error", "Erreur réseau.");
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleDelete(id, nom, prenom) {
    if (!confirm(`Attention : Êtes-vous sûr de vouloir supprimer définitivement ${prenom} ${nom} ?\n\nSi cet utilisateur a des réservations, la suppression sera bloquée. Pensez plutôt à le désactiver.`)) return;
    
    try {
      const res = await fetch(`/api/admin/utilisateurs/${id}`, { method: "DELETE" });
      if (res.ok) {
        showMessage("success", "Utilisateur supprimé avec succès.");
        loadUsers();
      } else {
        const data = await res.json();
        showMessage("error", data.error || "Erreur de suppression.");
      }
    } catch (e) {
      showMessage("error", "Erreur réseau.");
    }
  }

// Normalisation du texte pour ignorer les accents et les majuscules
const normalizeText = (text) =>
  (text || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();

// Filtrage des utilisateurs par nom
const filteredUsers = users.filter((u) => {
  const search = normalizeText(searchTerm);

  return (
    normalizeText(`${u.prenom} ${u.nom}`).includes(search) ||
    normalizeText(`${u.nom} ${u.prenom}`).includes(search) ||
    normalizeText(u.email).includes(search) ||
    normalizeText(u.telephone).includes(search)
  );
  });

  return (
    <div style={S.page}>
      <main style={S.main}>
        <div style={S.topbar}>
          <h1 style={S.pageTitle}>Gestion des utilisateurs</h1>
          <button className="btn btn-primary" onClick={openCreateModal}>+ Ajouter un utilisateur</button>
        </div>

        {msg && <div className={`alert alert-${msg.type}`} style={{ marginBottom: 16 }}>{msg.text}</div>}

        {/* BARRE DE RECHERCHE */}
<div style={S.searchBar}>
  <div style={S.searchInputWrap}>
    <span style={S.searchIcon}>🔍</span>

    <input
      type="text"
      placeholder="Rechercher par nom, prénom email ou telephone..."
      aria-label="Rechercher un utilisateur par nom"
      value={searchTerm}
      onChange={(e) => setSearchTerm(e.target.value)}
      style={S.searchInput}
    />

    {searchTerm && (
      <button
        type="button"
        onClick={() => setSearchTerm("")}
        style={S.searchClear}
        title="Effacer la recherche"
        aria-label="Effacer la recherche"
      >
        ✕
      </button>
    )}
  </div>

  {!loading && (
    <span style={S.searchCount}>
      {filteredUsers.length} utilisateur
      {filteredUsers.length > 1 ? "s" : ""}
      {" sur "}
      {users.length}
    </span>
  )}
</div>
         
        {showModal && (
          <div style={S.modalOverlay}>
            <div style={S.modalContent}>
              <h2 style={{ fontSize: 18, marginBottom: 20 }}>
                {editingUserId ? `Modifier ${formData.prenom} ${formData.nom}` : "Créer un nouvel utilisateur"}
              </h2>
              <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: 16 }}>
                
                <div style={{ display: "flex", gap: 16 }}>
                  <div className="field" style={{ flex: 1 }}>
                    <label>Prénom</label>
                    <input type="text" value={formData.prenom} onChange={e => setFormData({...formData, prenom: e.target.value})} required autoFocus={!editingUserId}/>
                  </div>
                  <div className="field" style={{ flex: 1 }}>
                    <label>Nom</label>
                    <input type="text" value={formData.nom} onChange={e => setFormData({...formData, nom: e.target.value})} required />
                  </div>
                </div>

                <div className="field">
                  <label>Email</label>
                  <input type="email" value={formData.email} onChange={e => setFormData({...formData, email: e.target.value})} required />
                </div>

                <div className="field">
                  <label>Téléphone</label>
                  <input type="text" value={formData.telephone} onChange={e => setFormData({...formData, telephone: e.target.value})} required />
                </div>

                <div className="field">
                  <label>Rôle</label>
                  <select value={formData.roleId} onChange={e => setFormData({...formData, roleId: e.target.value})} style={{...S.roleSelect, width: "100%"}} required>
                    {rolesList.map(r => <option key={r.id} value={r.id}>{r.label}</option>)}
                  </select>
                </div>

                {/* TOGGLE ACTIF/INACTIF */}
                {editingUserId && (
                  <label style={{ display: "flex", alignItems: "center", gap: 10, cursor: "pointer", background: formData.is_active ? "#f0fdf4" : "#fef2f2", padding: "10px 14px", borderRadius: 6, border: `1px solid ${formData.is_active ? "#bbf7d0" : "#fecaca"}` }}>
                    <input type="checkbox" checked={formData.is_active} onChange={e => setFormData({...formData, is_active: e.target.checked})} style={{ width: 18, height: 18 }} />
                    <div>
                      <div style={{ fontWeight: 600, color: formData.is_active ? "#166534" : "#991b1b" }}>{formData.is_active ? "Compte Actif" : "Compte Désactivé"}</div>
                      <div style={{ fontSize: 12, color: formData.is_active ? "#15803d" : "#b91c1c" }}>{formData.is_active ? "L'utilisateur peut se connecter." : "L'accès est bloqué."}</div>
                    </div>
                  </label>
                )}

                <div className="field" style={editingUserId ? { borderTop: "1px solid #e5e7eb", paddingTop: 16, marginTop: 8 } : {}}>
                  <label>
                    {editingUserId ? "Nouveau mot de passe " : "Mot de passe initial *"}
                    {editingUserId && <span style={{fontWeight: 400, color: "#9ca3af"}}>(Laisser vide pour ne pas modifier)</span>}
                  </label>
                  <input type="password" value={formData.password} onChange={e => setFormData({...formData, password: e.target.value})} placeholder="••••••••" required={!editingUserId} />
                  {!editingUserId && <span style={{fontSize: 11, color: "#9ca3af"}}>Doit contenir 8 caractères min., majuscule, minuscule, chiffre et caractère spécial.</span>}
                </div>

                <div style={{ display: "flex", gap: 12, justifyContent: "flex-end", marginTop: 8 }}>
                  <button type="button" className="btn btn-secondary" onClick={closeModal}>Annuler</button>
                  <button type="submit" className="btn btn-primary" disabled={isSubmitting}>{isSubmitting ? "Traitement..." : "Enregistrer"}</button>
                </div>
              </form>
            </div>
          </div>
        )}

        {loading ? (
          <p style={{ color: "#57606a" }}>Chargement des utilisateurs…</p>
        ) : filteredUsers.length === 0 ? (
           <div style={S.empty}>
                {searchTerm.trim()
                ? "Aucun utilisateur ne correspond à votre recherche."
                : "Aucun utilisateur trouvé."}
          </div>
) : (
          <div style={S.tableWrap} className="responsive-table-wrap">
            <table style={S.table}>
              <thead>
                <tr>
                  <th style={S.th}>Nom complet</th>
                  <th style={S.th}>Contact</th>
                  <th style={S.th}>Rôle / Statut</th>
                  <th style={S.th}>Activité</th>
                  <th style={{...S.th, textAlign: "right"}}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredUsers.map((u) => {
                  const isMe = u.id === currentAdminId;
                  return (
                    <tr key={u.id} style={{ ...S.tr, opacity: !u.is_active ? 0.6 : isMe ? 0.8 : 1, background: isMe ? "#f9fafb" : "transparent" }}>
                      <td style={S.td}>
                        <strong>{u.prenom} {u.nom}</strong>
                        {isMe && <span style={{ marginLeft: 8, fontSize: 10, background: "#e5e7eb", padding: "2px 6px", borderRadius: 4 }}>VOUS</span>}
                      </td>
                      <td style={S.td}>
                        <div>{u.email}</div>
                        <div style={{ fontSize: 12, color: "#57606a" }}>{u.telephone}</div>
                      </td>
                      <td style={S.td}>
                        <div style={{ fontSize: 13, fontWeight: 600, color: "#374151" }}>{rolesList.find(r => r.nom === u.role)?.label || u.role}</div>
                        <div style={{ fontSize: 11, fontWeight: 700, color: u.is_active ? "#16a34a" : "#dc2626", marginTop: 2 }}>{u.is_active ? "Actif" : "Désactivé"}</div>
                      </td>
                      <td style={{ ...S.td, fontSize: 11, color: "#57606a" }}>
                        Inscrit le {new Date(u.created_at).toLocaleDateString("fr-FR")}<br/>
                        {u.admin_updated_at ? <>Modifié par <strong>{u.updated_by_name || "Inconnu"}</strong></> : "Jamais modifié"}
                      </td>
                      <td style={{ ...S.td, textAlign: "right" }}>
                        <div style={{ display: "flex", gap: 6, justifyContent: "flex-end" }}>
                          <button className="btn btn-secondary" style={{ padding: "4px 10px", fontSize: 12 }} disabled={isMe} onClick={() => openEditModal(u)}>
                            ✏️
                          </button>
                          <button className="btn btn-secondary" style={{ padding: "4px 10px", fontSize: 12, color: "#dc2626", borderColor: "#fca5a5", background: "#fef2f2" }} disabled={isMe} onClick={() => handleDelete(u.id, u.nom, u.prenom)} title="Supprimer définitivement">
                            🗑️
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </main>
    </div>
  );
}

const S = {
  page: { display: "flex", minHeight: "100vh", background: "#f7f8fa", width: "100%" },
  main: { flex: 1, padding: "32px 40px", overflow: "auto" },
  topbar: { display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 24 },
  pageTitle: { fontSize: 22, fontWeight: 800 },
  tableWrap: { background: "#fff", border: "1px solid #e5e7eb", borderRadius: 10, overflow: "hidden" },
  table: { width: "100%", borderCollapse: "collapse", fontSize: 14, tableLayout: "auto" },
  th: { background: "#f7f8fa", padding: "11px 14px", textAlign: "left", fontWeight: 600, fontSize: 12, letterSpacing: ".04em", textTransform: "uppercase", color: "#57606a", borderBottom: "1px solid #e5e7eb" },
  tr: { borderBottom: "1px solid #f3f4f6" },
  td: { padding: "12px 14px", verticalAlign: "middle" },
  empty: { background: "#fff", border: "1px solid #e5e7eb", borderRadius: 10, padding: "40px", textAlign: "center", color: "#57606a", lineHeight: 1.8 },
  roleSelect: { padding: "8px 12px", borderRadius: "6px", border: "1px solid #d1d5db", background: "#f9fafb", fontSize: "14px", cursor: "pointer", outline: "none" },
  modalOverlay: { position: "fixed", top: 0, left: 0, right: 0, bottom: 0, background: "rgba(0,0,0,0.5)", zIndex: 1000, display: "flex", alignItems: "center", justifyContent: "center" },
  modalContent: { background: "#fff", padding: "32px", borderRadius: "12px", width: "100%", maxWidth: "500px", boxShadow: "0 20px 25px -5px rgba(0, 0, 0, 0.1)" },
  searchBar: { display: "flex", alignItems: "center", justifyContent: "space-between",  gap: 16,  marginBottom: 20,  flexWrap: "wrap" },
  searchInputWrap: { display: "flex", alignItems: "center", background: "#fff", border: "1px solid #d1d5db", borderRadius: 8, padding: "0 12px", width: "100%", maxWidth: 400, boxSizing: "border-box" },
  searchIcon: { fontSize: 14, marginRight: 10, color: "#57606a"},
  searchInput: { border: "none", background: "transparent", padding: "12px 0", fontSize: 14, flex: 1, minWidth: 0, width: "100%" },
  searchClear: { border: "none", background: "transparent", cursor: "pointer", color: "#57606a", fontSize: 16, padding: "4px 8px" },
  searchCount: { fontSize: 13, color: "#57606a", fontWeight: 500 },
};