"use client";
import { useState, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { logError } from "@/lib/logger";
import { useAdminPermissions } from "@/components/AdminPermissionsProvider";
import { optimiserImagesHtml, TOTAL_MAX } from "@/lib/compressionImage";
import dynamic from "next/dynamic";
const RichTextEditor = dynamic(() => import("@/components/RichTextEditor"), { 
  ssr: false,
  loading: () => <p style={{ padding: 20, color: "#57606a" }}>Chargement de l'éditeur...</p>
});

export default function AdminSettingsPage() {
  const permissions = useAdminPermissions();
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState(null);

  // État initial correspondant à vos "types" dans la base de données
  const [form, setForm] = useState({
    site_titre: "",
    site_onglet: "",
    association_titre: "",
    association_texte: "",
    contact_nom: "",
    contact_numero: "",
    contact_mail: "",
  });

  useEffect(() => {
    if (permissions?.manage_settings) {
    loadSettings();
  } 
  }, [permissions?.manage_settings]);

  if (!permissions?.manage_settings) {
    return (
      <div style={{ textAlign: "center", padding: "100px 20px" }}>
        <h1 style={{ fontSize: 24, fontWeight: 800, marginBottom: 16, color: "#dc2626" }}>
          Accès refusé 🛑
        </h1>
        <p style={{ color: "#57606a", marginBottom: 24 }}>
          Vous n'avez pas la permission de gérer les paramètres du site.
        </p>
        <Link href="/admin" className="btn btn-secondary">
          Retour au tableau de bord
        </Link>
      </div>
    );
  }

  // Chargement des paramètres depuis l'API
  async function loadSettings() {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/settings");
      if (res.status === 401) {
        router.push("/connexion");
        return;
      }
      
      if (res.ok) {
        const data = await res.json();
        // On suppose que l'API renvoie un tableau d'objets: [{ type: "site_titre", valeur: "Mon Site" }, ...]
        const newForm = { ...form };
        if (Array.isArray(data)) {
          data.forEach((item) => {
            if (newForm[item.type] !== undefined) {
              newForm[item.type] = item.valeur || "";
            }
          });
        }
        setForm(newForm);
      }
    } catch (e) {
      logError("Erreur chargement des paramètres", e);
      setMsg({ type: "error", text: "Impossible de charger les paramètres." });
    } finally {
      setLoading(false);
    }
  }

  // Sauvegarde des paramètres
  async function handleSave(e) {
    e.preventDefault();
    setMsg(null);

    // Transformation de l'objet en tableau pour coller à la structure de votre table (type, valeur).
    // Offre gratuite Vercel : requête limitée à 4,5 Mo, on recompresse les images intégrées aux textes.
    const payload = await Promise.all(
      Object.entries(form).map(async ([type, valeur]) => ({
        type,
        valeur: await optimiserImagesHtml(valeur),
      }))
    );
    if (JSON.stringify(payload).length > TOTAL_MAX) {
      setMsg({ type: "error", text: "Contenu trop volumineux : retirez des images ou allégez-les." });
      return;
    }

    try {
      const res = await fetch("/api/admin/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (res.ok) {
        setMsg({ type: "success", text: "Les paramètres ont été mis à jour." });
        window.scrollTo({ top: 0, behavior: "smooth" });
        router.refresh();
      } else {
        setMsg({ type: "error", text: "Erreur lors de la sauvegarde." });
      }
    } catch (e) {
      logError(e);
      setMsg({ type: "error", text: "Erreur réseau." });
    }
  }

  // Fonction utilitaire pour mettre à jour les champs
  const change = (f) => (e) => setForm((p) => ({ ...p, [f]: e.target.value }));

  const quillModules = {
    toolbar: [
      [{ 'header': [2, 3, 4, false] }],
      ['bold', 'italic', 'underline', 'strike'],
      [{ 'list': 'ordered'}, { 'list': 'bullet' }],
      ['link', 'image'],
      ['clean']
    ],
  };

  return (
    <div style={S.page}>
      {/* Contenu */}
      <main style={S.main}>
        <div style={S.topbar}>
          <h1 style={S.pageTitle}>Paramètres du site</h1>
        </div>

        {msg && (
          <div className={`alert alert-${msg.type}`} style={{ marginBottom: 16 }}>
            {msg.text}
            <button
              onClick={() => setMsg(null)}
              style={{ background: "none", border: "none", cursor: "pointer", marginLeft: 8, fontWeight: 700 }}
            >
              ×
            </button>
          </div>
        )}

        {loading ? (
          <p style={{ color: "#57606a" }}>Chargement des paramètres…</p>
        ) : (
          <form onSubmit={handleSave} style={S.formWrap}>
            
            {/* ── Section : Site Global ── */}
            <div style={S.formCard}>
              <h2 style={S.formTitle}>Site global</h2>
              <div style={S.row2}>
                <div className="field" style={{ flex: 1 }}>
                  <label>Titre principal du site</label>
                  <input
                    value={form.site_titre}
                    onChange={change("site_titre")}
                    placeholder="Ex: Le Théâtre de la Ville"
                  />
                </div>
                <div className="field" style={{ flex: 1 }}>
                  <label>Texte de l'onglet (Navigateur)</label>
                  <input
                    value={form.site_onglet}
                    onChange={change("site_onglet")}
                    placeholder="Ex: Accueil | Mon Théâtre"
                  />
                </div>
              </div>
            </div>

            {/* ── Section : L'association ── */}
            <div style={S.formCard}>
              <h2 style={S.formTitle}>L'association</h2>
              <div className="field" style={{ marginBottom: 16 }}>
                <label>Titre de la section Association</label>
                <input
                  value={form.association_titre}
                  onChange={change("association_titre")}
                  placeholder="Ex: Qui sommes-nous ?"
                  style={{ width: "100%", padding: "8px" }}
                />
              </div>
              <div className="field">
                <label style={{ display: "block", marginBottom: 8 }}>Texte de présentation</label>
                <div style={{ background: "#fff", minHeight: "100%", paddingBottom: 42 }}>
                  <RichTextEditor 
                    value={form.association_texte}
                    onChange={(content) => setForm((p) => ({ ...p, association_texte: content }))}
                  />
                </div>
              </div>
            </div>

            {/* ── Section : Contact ── */}
            <div style={S.formCard}>
              <h2 style={S.formTitle}>Contact</h2>
              <div style={S.row3}>
                <div className="field">
                  <label>Nom du contact</label>
                  <input
                    value={form.contact_nom}
                    onChange={change("contact_nom")}
                    placeholder="Ex: Jean Dupont"
                  />
                </div>
                <div className="field">
                  <label>Numéro de téléphone</label>
                  <input
                    value={form.contact_numero}
                    onChange={change("contact_numero")}
                    placeholder="Ex: 01 23 45 67 89"
                  />
                </div>
                <div className="field">
                  <label>Adresse e-mail</label>
                  <input
                    type="email"
                    value={form.contact_mail}
                    onChange={change("contact_mail")}
                    placeholder="Ex: contact@association.fr"
                  />
                </div>
              </div>
            </div>

            {/* Bouton de sauvegarde global */}
            <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 20, paddingBottom: 40 }}>
              <button type="submit" className="btn btn-primary" style={{ padding: "12px 24px", fontSize: 16 }}>
                Enregistrer les modifications
              </button>
            </div>
          </form>
        )}
      </main>
    </div>
  );
}

// L'objet de styles original avec quelques ajustements marginaux pour s'adapter à la page des paramètres
const S = {
  page: { display: "flex", minHeight: "100vh", background: "#f7f8fa" },
  sidebar: { width: 220, background: "#1f2328", display: "flex", flexDirection: "column", padding: "0 0 24px", flexShrink: 0 },
  sidebarLogo: { fontSize: 16, fontWeight: 800, color: "#fff", padding: "22px 20px 18px", borderBottom: "1px solid #374151" },
  sidenav: { display: "flex", flexDirection: "column", padding: "12px 12px", gap: 4, flex: 1 },
  sidelink: { padding: "9px 12px", borderRadius: 6, fontSize: 14, color: "#d1d5db", textDecoration: "none", fontWeight: 500, transition: "background .15s" },
  main: { flex: 1, padding: "32px 40px", overflow: "auto" },
  topbar: { display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 24 },
  pageTitle: { fontSize: 22, fontWeight: 800 },
  formWrap: { display: "flex", flexDirection: "column", gap: 24 },
  formCard: { background: "#fff", border: "1px solid #e5e7eb", borderRadius: 10, padding: "28px 32px" },
  formTitle: { fontSize: 17, fontWeight: 700, marginBottom: 20, paddingBottom: 10, borderBottom: "1px solid #e5e7eb" },
  row2: { display: "flex", gap: 16 },
  row3: { display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 16 },
};