"use client";
import { useState, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { logError } from "@/lib/logger";
import { useAdminPermissions } from "@/components/AdminPermissionsProvider";
import ImagesEditor from "@/components/ImagesEditor";
import { redirect } from "next/navigation";

if (typeof window !== "undefined") {
  const style = document.createElement("style");
  style.innerHTML = `
    /* S'applique sur TOUS les écrans (PC et Mobile) */
    .responsive-table-wrap {
      overflow-x: auto !important;
      -webkit-overflow-scrolling: touch;
      width: 100%;
    }
    .responsive-td {
      white-space: nowrap !important; /* Empêche les boutons de se superposer ou de se couper */
    }

    /* Changements uniquement pour le Mobile */
    @media (max-width: 767px) {
      .responsive-main {
        padding: 16px 12px !important;
      }
    }
  `;
  document.head.appendChild(style);
}

function defaultForm(defaultTarifs) {
  return {
    titre: "", synopsis: "", lieu: "", salle_id: "", duree_minutes: "", distribution: "",
    images: [], tag: "",
    prix_adulte: defaultTarifs?.prix_adulte || "10",
    prix_reduit: defaultTarifs?.prix_reduit || "8",
    prix_pmr: defaultTarifs?.prix_pmr || "10",
    seances: [""],
  };
}

export default function AdminDashboardPage() {
  const permissions = useAdminPermissions();
  const router = useRouter();
  const [shows, setShows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState(null);
  
  const [defaultTarifs, setDefaultTarifs] = useState({ prix_adulte: "10", prix_reduit: "8", prix_pmr: "10" });
  const [form, setForm] = useState(defaultForm(null));
  
  const [msg, setMsg] = useState(null);
  const [salles, setSalles] = useState([]);
  const [salleErr, setSalleErr] = useState(null);

  if (!permissions?.manage_spectacles) {
    if (permissions?.manage_reservations) redirect("/admin/reservations");
    if (permissions?.scan_tickets) redirect("/admin/plan-salle");
    if (permissions?.manage_users) redirect("/admin/utilisateurs");
    if (permissions?.manage_roles) redirect("/admin/roles");
    if (permissions?.manage_salle) redirect("/admin/salles");
    if (permissions?.manage_contacts) redirect("/admin/contact");
    if (permissions?.manage_settings) redirect("/admin/parametres-site")
      else redirect("/");

    // 2. Fallback si l'utilisateur a "access_admin" mais aucun droit sur les modules
    return (
      <div style={{ textAlign: "center", padding: "100px 20px" }}>
        <h1 style={{ fontSize: 24, fontWeight: 800, marginBottom: 16 }}>
          Bienvenue dans l'administration 👋
        </h1>
        <p style={{ color: "#57606a" }}>
          Vous êtes connecté, mais aucun module ne vous a été assigné.
        </p>
      </div>
    );
  }

  useEffect(() => { 
    loadShows(); 
    loadDefaultTarifs();
    loadSalles();
    // Retour depuis l'onglet « Salle » (ouvert via « Nouvelle salle ») : on recharge la liste
    const onFocus = () => loadSalles();
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, []);

  async function loadDefaultTarifs() {
    try {
      const res = await fetch("/api/admin/tarifs");
      if (res.ok) {
        const data = await res.json();
        setDefaultTarifs(data);
      }
    } catch (e) {
      logError("Erreur chargement tarifs par défaut", e);
    }
  }

  async function loadSalles() {
    try {
      const res = await fetch("/api/admin/salles");
      if (res.ok) setSalles(await res.json());
    } catch (e) {
      logError("Erreur chargement des salles", e);
    }
  }

  // Menu déroulant « Salle » : « Nouvelle salle » ouvre l'onglet Salle si l'utilisateur en a le droit
  function changeSalle(e) {
    const v = e.target.value;
    setSalleErr(null);
    if (v === "__nouvelle__") {
      if (permissions?.manage_salle) {
        window.open("/admin/salles?nouvelle=1", "_blank"); // nouvel onglet : le formulaire en cours est conservé
      } else {
        setSalleErr("Vous ne pouvez pas ajouter de nouvelle salle. Contactez un administrateur.");
      }
      return; // la sélection reste inchangée
    }
    setForm((p) => ({ ...p, salle_id: v }));
  }

  async function loadShows() {
    setLoading(true);
    const res = await fetch("/api/admin/spectacles");
    if (res.status === 401) { router.push("/connexion"); return; }
    const data = await res.json();
    setShows(Array.isArray(data) ? data : []);
    setLoading(false);
  }

  function openNew() {
    setEditing(null);
    setForm(defaultForm(defaultTarifs));
    setShowForm(true);
    setTimeout(() => document.getElementById("form-spectacle")?.scrollIntoView({ behavior: "smooth" }), 50);
  }

  function openEdit(s) {
    setEditing(s.id);
    setForm({
      titre: s.titre || "",
      synopsis: s.synopsis || "",
      lieu: s.lieu || "",
      salle_id: s.salle_id || "",
      duree_minutes: s.duree_minutes || "",
      distribution: s.distribution || "",
      images: Array.isArray(s.images) && s.images.length > 0 ? s.images : (s.image_url ? [s.image_url] : []),
      tag: s.tag || "",
      prix_adulte: s.prix_adulte || defaultTarifs.prix_adulte,
      prix_reduit: s.prix_reduit || defaultTarifs.prix_reduit,
      prix_pmr: s.prix_pmr || defaultTarifs.prix_pmr,
      seances: s.seances?.length > 0
        ? s.seances.map((se) => se.date_heure?.slice(0, 16))
        : [""],
    });
    setShowForm(true);
    setTimeout(() => document.getElementById("form-spectacle")?.scrollIntoView({ behavior: "smooth" }), 50);
  }

  async function handleSave(e) {
    e.preventDefault();
    // Filtrer les séances vides
    const seancesFiltrees = form.seances.filter((d) => d && d.trim() !== "");
    if (seancesFiltrees.length === 0) {
      setMsg({ type: "error", text: "Ajoutez au moins une date de séance." });
      return;
    }
    if (!form.salle_id) {
      setSalleErr("Sélectionnez une salle.");
      return;
    }
    const salleChoisie = salles.find((x) => String(x.id) === String(form.salle_id));
    const payload = { ...form, lieu: salleChoisie?.nom || form.lieu, seances: seancesFiltrees };
    const url    = editing ? `/api/admin/spectacles/${editing}` : "/api/admin/spectacles";
    const method = editing ? "PUT" : "POST";
    const res = await fetch(url, {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (res.ok) {
      setMsg({ type: "success", text: editing ? "Spectacle modifié." : "Spectacle créé." });
      setShowForm(false);
      loadShows();
    } else {
      const data = await res.json().catch(() => ({}));
      setMsg({ type: "error", text: data.error || "Erreur lors de la sauvegarde." });
    }
  }

  async function handleDelete(id) {
    if (!confirm("Supprimer ce spectacle ?")) return;
    await fetch(`/api/admin/spectacles/${id}`, { method: "DELETE" });
    loadShows();
  }

  const change = (f) => (e) => setForm((p) => ({ ...p, [f]: e.target.value }));

  // ── Gestion des séances ──────────────────────────────────
  function addSeance() {
    setForm((p) => ({ ...p, seances: [...p.seances, ""] }));
  }
  function removeSeance(i) {
    setForm((p) => ({ ...p, seances: p.seances.filter((_, idx) => idx !== i) }));
  }
  function changeSeance(i, val) {
    setForm((p) => {
      const s = [...p.seances];
      s[i] = val;
      return { ...p, seances: s };
    });
  }
  // function disableSeance(i) {
  //   setForm((p) => ({ ...p, seances: p.seances.filter((_, idx) => idx !== i) }));
  // }

  // ── Helpers d'affichage ──────────────────────────────────
  function prochainSeance(s) {
    if (!s.seances || s.seances.length === 0) return s.date_heure;
    const future = s.seances
      .map((se) => se.date_heure)
      .filter((d) => new Date(d) > new Date())
      .sort();
    return future.length > 0 ? future[0] : s.seances[s.seances.length - 1]?.date_heure;
  }

  function isAllPast(s) {
    if (!s.seances || s.seances.length === 0) {
      return s.date_heure ? new Date(s.date_heure) < new Date() : false;
    }
    return s.seances.every((se) => new Date(se.date_heure) < new Date());
  }

  function formatDate(iso) {
    if (!iso) return "—";
    return new Date(iso).toLocaleString("fr-FR", {
      day: "2-digit", month: "2-digit", year: "numeric",
      hour: "2-digit", minute: "2-digit",
      timeZone: "Europe/Paris",
    });
  }

  return (
    <div style={S.page}>
      {/* Contenu */}
      <main style={S.main} className="responsive-main">
        <div style={S.topbar}>
          <h1 style={S.pageTitle}>Gestion des spectacles</h1>
              <button className="btn btn-primary" onClick={openNew}>+ Nouveau spectacle</button>
        </div>

        {msg && (
          <div className={`alert alert-${msg.type}`} style={{ marginBottom: 16 }}>
            {msg.text}
            <button onClick={() => setMsg(null)} style={{ background: "none", border: "none", cursor: "pointer", marginLeft: 8, fontWeight: 700 }}>×</button>
          </div>
        )}

        {/* ── Formulaire ─────────────────────────────────────── */}
        {showForm && (
          <div id="form-spectacle" style={S.formWrap}>
            <div style={S.formCard}>
              <h2 style={S.formTitle}>{editing ? "Modifier le spectacle" : "Nouveau spectacle"}</h2>
              <form onSubmit={handleSave}>

                {/* Titre + Tag */}
                <div style={S.row2}>
                  <div className="field" style={{ flex: 2 }}>
                    <label>Titre *</label>
                    <input value={form.titre} onChange={change("titre")} required />
                  </div>
                  <div className="field" style={{ flex: 1 }}>
                    <label>Tag / Genre</label>
                    <input value={form.tag} onChange={change("tag")} placeholder="Comédie, Drame…" />
                  </div>
                </div>

                {/* Synopsis */}
                <div className="field">
                  <label>Synopsis</label>
                  <textarea
                    value={form.synopsis}
                    onChange={change("synopsis")}
                    rows={5}
                    style={{ resize: "vertical" }}
                    placeholder="Décrivez le spectacle…"
                  />
                </div>

                {/* Images (carrousel) */}
                <div className="field">
                  <ImagesEditor
                    label="Images (affichées en carrousel)"
                    images={form.images}
                    onChange={(images) => setForm((p) => ({ ...p, images }))}
                  />
                </div>

                {/* Lieu + Durée */}
                <div style={S.row2}>
                  <div className="field" style={{ flex: 1 }}>
                    <label>Salle (lieu)</label>
                    <select value={form.salle_id} onChange={changeSalle} required>
                      <option value="">Sélectionner une salle…</option>
                      {salles.map((sa) => (
                        <option key={sa.id} value={sa.id}>
                          {sa.nom}{sa.placement_automatique ? "" : " (placement libre)"}
                        </option>
                      ))}
                      <option value="__nouvelle__">➕ Nouvelle salle…</option>
                    </select>
                    {salleErr && <div style={{ color: "#b91c1c", fontSize: 12, marginTop: 6 }}>{salleErr}</div>}
                  </div>
                  <div className="field" style={{ flex: 1 }}>
                    <label>Durée (min)</label>
                    <input type="number" min="0" value={form.duree_minutes} onChange={change("duree_minutes")} />
                  </div>
                </div>

                {/* Tarifs */}
                <div style={S.row3}>
                  <div className="field">
                    <label>Prix adulte (€)</label>
                    <input type="number" step="0.01" min="0" value={form.prix_adulte} onChange={change("prix_adulte")} />
                  </div>
                  <div className="field">
                    <label>Prix réduit (€)</label>
                    <input type="number" step="0.01" min="0" value={form.prix_reduit} onChange={change("prix_reduit")} />
                  </div>
                  <div className="field">
                    <label>Prix PMR (€)</label>
                    <input type="number" step="0.01" min="0" value={form.prix_pmr} onChange={change("prix_pmr")} />
                  </div>
                </div>

                {/* ── Séances ─────────────────────────────── */}
                <div style={S.seancesBlock}>
                  <div style={S.seancesHeader}>
                    <label style={{ fontWeight: 600, fontSize: 14 }}>Dates des séances *</label>
                    <button type="button" className="btn btn-secondary" style={{ padding: "4px 12px", fontSize: 12 }} onClick={addSeance}>
                      + Ajouter une date
                    </button>
                  </div>
                  {form.seances.map((date, i) => (
                    <div key={i} style={S.seanceRow}>
                      <span style={S.seanceLabel}>Séance {i + 1}</span>
                      <input
                        type="datetime-local"
                        value={date}
                        onChange={(e) => changeSeance(i, e.target.value)}
                        style={{ flex: 1 }}
                        required={i === 0}
                      />
                      {form.seances.length > 1 && (
                        <button
                          type="button"
                          style={S.removeBtn}
                          onClick={() => removeSeance(i)}
                          title="Supprimer cette séance"
                        >×</button>
                      )}
                    </div>
                  ))}
                </div>

                <div className="field">
                  <label>Distribution (facultatif)</label>
                  <input value={form.distribution} onChange={change("distribution")} placeholder="Avec Jean Dupont, Marie Martin…" />
                </div>

                <div style={{ display: "flex", gap: 10, justifyContent: "flex-end", marginTop: 16 }}>
                  <button type="button" className="btn btn-secondary" onClick={() => setShowForm(false)}>Annuler</button>
                  <button type="submit" className="btn btn-primary">{editing ? "Enregistrer les modifications" : "Créer le spectacle"}</button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* ── Liste ──────────────────────────────────────────── */}
        {loading ? (
          <p style={{ color: "#57606a" }}>Chargement…</p>
        ) : shows.length === 0 ? (
          <div style={S.empty}>
            Aucun spectacle pour l'instant.<br />
            Créez le premier avec le bouton ci-dessus.
          </div>
        ) : (
          <div style={S.tableWrap} className="responsive-table-wrap">
            <table style={S.table}>
              <thead>
                <tr>
                  <th style={S.th}>Spectacle</th>
                  <th style={S.th}>Prochaine séance</th>
                  <th style={S.th}>Séances</th>
                  <th style={S.th}>Tarifs</th>
                  <th style={S.th}>Statut</th>
                  <th style={S.th}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {shows.map((s) => {
                  const past = isAllPast(s);
                  return (
                    <tr key={s.id} style={{ ...S.tr, opacity: past ? 0.55 : 1 }}>
                      <td style={S.td}>
                        <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
                          {s.image_url && (
                            <img
                              src={s.image_url}
                              alt=""
                              style={S.thumb}
                              onError={(e) => { e.target.style.display = "none"; }}
                            />
                          )}
                          <div style={{ wordBreak: "break-word", overflowWrap: "break-word" }}>
                            <strong>{s.titre}</strong>
                            {s.tag && <span style={S.tag}>{s.tag}</span>}
                            {past && <span style={S.pastBadge}>Terminé</span>}
                          </div>
                        </div>
                      </td>
                      <td style={{ ...S.td, whiteSpace: "nowrap" }} className="responsive-td">
                        {past
                          ? <span style={{ color: "#9ca3af", fontSize: 12 }}>Toutes passées</span>
                          : <span style={{ fontSize: 13 }}>{formatDate(prochainSeance(s))}</span>
                        }
                      </td>
                      <td style={{ ...S.td, whiteSpace: "nowrap" }} className="responsive-td">
                        <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                          {(s.seances || []).slice(0, 3).map((se) => (
                            <span key={se.id} style={{ fontSize: 11, color: new Date(se.date_heure) < new Date() ? "#9ca3af" : "#374151" }}>
                              {formatDate(se.date_heure)}
                            </span>
                          ))}
                          {s.seances?.length > 3 && (
                            <span style={{ fontSize: 11, color: "#7c5cd8" }}>+{s.seances.length - 3} autres</span>
                          )}
                        </div>
                      </td>
                      <td style={{ ...S.td, whiteSpace: "nowrap" }} className="responsive-td">
                        <span style={{ fontSize: 12 }}>
                          {parseFloat(s.prix_adulte).toFixed(2)}€ / {parseFloat(s.prix_reduit).toFixed(2)}€ / {parseFloat(s.prix_pmr).toFixed(2)}€
                        </span>
                      </td>
                      <td style={{ ...S.td, whiteSpace: "nowrap" }} className="responsive-td">
                        <span className={s.actif ? "badge badge-green" : "badge badge-red"}>
                          {s.actif ? "Actif" : "Masqué"}
                        </span>
                      </td>
                      <td style={S.td}>
                        <div style={{
                          display: "grid",
                          gridTemplateColumns: "1fr", // Crée 2 colonnes égales
                          gap: "6px",                     // Espace entre les boutons
                          width: "100%"
                        }}>
                          <Link
                            href={`/spectacles/${s.id}`}
                            className="btn btn-secondary"
                            style={{ padding: "4px 10px", fontSize: 12, textAlign: "center" }}
                            target="_blank"
                          >Voir</Link>
                          <button
                            className="btn btn-secondary"
                            style={{ padding: "4px 10px", fontSize: 12 }}
                            onClick={() => openEdit(s)}
                          >Modifier</button>
                          {s.actif ? (
                          <button
                            className="btn btn-danger"
                            style={{ padding: "4px 10px", fontSize: 12 }}
                            onClick={() => handleDelete(s.id)}
                          >Supprimer</button>
                          ) : ("") }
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
  page: { display: "flex", minHeight: "100vh", background: "#f7f8fa" },
  sidebar: { width: 220, background: "#1f2328", display: "flex", flexDirection: "column", padding: "0 0 24px", flexShrink: 0 },
  sidebarLogo: { fontSize: 16, fontWeight: 800, color: "#fff", padding: "22px 20px 18px", borderBottom: "1px solid #374151" },
  sidenav: { display: "flex", flexDirection: "column", padding: "12px 12px", gap: 4, flex: 1 },
  sidelink: { padding: "9px 12px", borderRadius: 6, fontSize: 14, color: "#d1d5db", textDecoration: "none", fontWeight: 500, transition: "background .15s" },
  main: { flex: 1, padding: "32px 40px", overflow: "auto" },
  topbar: { display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 24 },
  pageTitle: { fontSize: 22, fontWeight: 800 },
  formWrap: { marginBottom: 28 },
  formCard: { background: "#fff", border: "1px solid #e5e7eb", borderRadius: 10, padding: "28px 32px" },
  formTitle: { fontSize: 17, fontWeight: 700, marginBottom: 20 },
  row2: { display: "flex", gap: 16 },
  row3: { display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 16 },
  seancesBlock: { background: "#f7f8fa", border: "1px solid #e5e7eb", borderRadius: 8, padding: "16px 18px", marginBottom: 16 },
  seancesHeader: { display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 },
  seanceRow: { display: "flex", alignItems: "center", gap: 10, marginBottom: 8 },
  seanceLabel: { fontSize: 12, color: "#57606a", minWidth: 64, fontWeight: 500 },
  removeBtn: { width: 28, height: 28, borderRadius: "50%", border: "1px solid #fca5a5", background: "#fee2e2", color: "#dc2626", cursor: "pointer", fontSize: 16, fontWeight: 700, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 },
  tableWrap: { background: "#fff", border: "1px solid #e5e7eb", borderRadius: 10, overflow: "hidden" },
  table: { width: "100%", borderCollapse: "collapse", fontSize: 14, tableLayout: "auto" },
  th: { background: "#f7f8fa", padding: "11px 14px", textAlign: "left", fontWeight: 600, fontSize: 12, letterSpacing: ".04em", textTransform: "uppercase", color: "#57606a", borderBottom: "1px solid #e5e7eb" },
  tr: { borderBottom: "1px solid #f3f4f6" },
  td: { padding: "12px 14px", verticalAlign: "middle" },
  thumb: { width: 48, height: 36, objectFit: "cover", borderRadius: 4, flexShrink: 0 },
  tag: { display: "inline-block", marginLeft: 8, fontSize: 11, color: "#7c5cd8", background: "#f3f0ff", padding: "1px 6px", borderRadius: 3 },
  pastBadge: { display: "inline-block", marginLeft: 6, fontSize: 10, color: "#9ca3af", background: "#f3f4f6", padding: "1px 6px", borderRadius: 3, fontWeight: 600 },
  empty: { background: "#fff", border: "1px solid #e5e7eb", borderRadius: 10, padding: "40px", textAlign: "center", color: "#57606a", lineHeight: 1.8 },
};
