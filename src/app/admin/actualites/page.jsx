"use client";
import { useState, useEffect } from "react";
import { useAdminPermissions } from "@/components/AdminPermissionsProvider";
import dynamic from "next/dynamic";
import ImagesEditor from "@/components/ImagesEditor";
import { optimiserImagesHtml, TOTAL_MAX } from "@/lib/compressionImage";

const RichTextEditor = dynamic(() => import("@/components/RichTextEditor"), {
  ssr: false,
  loading: () => <p style={{ padding: 20, color: "#57606a" }}>Chargement de l'éditeur...</p>,
});

const EMPTY_FORM = {
  id: null,
  titre: "",
  contenu: "",
  images: [],
  publie_le: new Date().toISOString().slice(0, 16),
  actif: true,
};

export default function AdminActualitesPage() {
  const permissions = useAdminPermissions();
  const [articles, setArticles] = useState([]);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);

  const loadArticles = () => {
    fetch("/api/admin/actualites")
      .then((r) => r.json())
      .then((data) => { if (Array.isArray(data)) setArticles(data); });
  };

  useEffect(() => {
    if (permissions?.manage_actualites) loadArticles();
  }, [permissions]);

  if (!permissions?.manage_actualites) {
    return <p style={{ padding: 40, color: "#b91c1c" }}>Accès refusé : permission manage_actualites requise.</p>;
  }

  const handleSubmit = async (e) => {
    e.preventDefault();

    const texteBrut = (form.contenu || "").replace(/<[^>]*>/g, "").trim();
    const aUneImage = /<img\s/i.test(form.contenu || "");

    if (!texteBrut && !aUneImage) {
      alert("Le contenu ne peut pas être vide.");
      return;
    }

    setSaving(true);
    const isEdit = Boolean(form.id);
    const url = isEdit ? `/api/admin/actualites/${form.id}` : "/api/admin/actualites";
    const method = isEdit ? "PUT" : "POST";

    // Offre gratuite Vercel : requête limitée à 4,5 Mo. Les images du contenu (collées ou insérées dans
    // l'éditeur) sont recompressées, puis le poids total (carrousel + contenu) est vérifié avant l'envoi.
    const contenu = await optimiserImagesHtml(form.contenu);
    const payload = { ...form, contenu };
    if (JSON.stringify(payload).length > TOTAL_MAX) {
      setSaving(false);
      alert("Cette actualité est trop volumineuse (images du carrousel + images du texte). Retirez des images ou utilisez des liens https:// pour certaines.");
      return;
    }

    const res = await fetch(url, {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    setSaving(false);

    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      alert(data.error || "Erreur lors de l'enregistrement.");
      return;
    }

    setForm(EMPTY_FORM);
    loadArticles();
  };

  const handleEdit = (a) => {
    setForm({
      id: a.id,
      titre: a.titre,
      contenu: a.contenu,
      images: Array.isArray(a.images) && a.images.length > 0 ? a.images : (a.image_url ? [a.image_url] : []),
      publie_le: a.publie_le ? new Date(a.publie_le).toISOString().slice(0, 16) : "",
      actif: a.actif,
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleDelete = async (id) => {
    if (!confirm("Supprimer cette actualité ?")) return;
    await fetch(`/api/admin/actualites/${id}`, { method: "DELETE" });
    loadArticles();
  };

  return (
    <div style={{ maxWidth: 960, margin: "0 auto", padding: "32px 24px" }}>
      <h1 style={{ fontSize: 26, fontWeight: 800, marginBottom: 24 }}>Gestion des actualités</h1>

      {/* Formulaire */}
      <form onSubmit={handleSubmit} style={A.form}>
        <h2 style={{ fontSize: 18, fontWeight: 700, marginBottom: 16 }}>
          {form.id ? "Modifier l'actualité" : "Nouvelle actualité"}
        </h2>

        <label style={A.label}>Titre *</label>
        <input
          style={A.input}
          value={form.titre}
          onChange={(e) => setForm({ ...form, titre: e.target.value })}
          required
        />

        <ImagesEditor
          label="Images (optionnel, affichées en carrousel)"
          images={form.images}
          onChange={(images) => setForm((p) => ({ ...p, images }))}
        />

        <label style={A.label}>Date de publication</label>
        <input
          type="datetime-local"
          style={A.input}
          value={form.publie_le}
          onChange={(e) => setForm({ ...form, publie_le: e.target.value })}
        />

        <label style={A.label}>Contenu *</label>
        <div style={{ background: "#fff", minHeight: 260, paddingBottom: 42, marginBottom: 18 }}>
          <RichTextEditor
            value={form.contenu}
            onChange={(content) => setForm((p) => ({ ...p, contenu: content }))}
          />
        </div>

        <label style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 18, fontSize: 14 }}>
          <input
            type="checkbox"
            checked={form.actif}
            onChange={(e) => setForm({ ...form, actif: e.target.checked })}
          />
          Publier (visible sur le site)
        </label>

        <div style={{ display: "flex", gap: 10 }}>
          <button type="submit" className="btn btn-primary" disabled={saving}>
            {saving ? "Enregistrement..." : form.id ? "Mettre à jour" : "Publier"}
          </button>
          {form.id && (
            <button type="button" className="btn btn-secondary" onClick={() => setForm(EMPTY_FORM)}>
              Annuler
            </button>
          )}
        </div>
      </form>

      {/* Liste */}
      <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        {articles.map((a) => (
          <div key={a.id} style={A.row}>
            <div>
              <strong>{a.titre}</strong>
              <span style={{ marginLeft: 10, fontSize: 12, color: a.actif ? "#16a34a" : "#9ca3af" }}>
                {a.actif ? "● Publié" : "○ Brouillon"}
              </span>
              <p style={{ fontSize: 12, color: "#57606a", marginTop: 4 }}>
                {new Date(a.publie_le).toLocaleDateString("fr-FR")}
              </p>
            </div>
            <div style={{ display: "flex", gap: 8 }}>
              <button className="btn btn-secondary" onClick={() => handleEdit(a)}>Modifier</button>
              <button className="btn" style={{ background: "#fee2e2", color: "#b91c1c" }} onClick={() => handleDelete(a.id)}>
                Supprimer
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

const A = {
  form: { background: "#fff", border: "1px solid #e5e7eb", borderRadius: 10, padding: 24, marginBottom: 32 },
  label: { display: "block", fontSize: 13, fontWeight: 600, marginBottom: 6, color: "#1f2328" },
  input: { width: "100%", padding: "10px 12px", borderRadius: 6, border: "1px solid #d1d5db", marginBottom: 14, fontSize: 14 },
  row: { display: "flex", justifyContent: "space-between", alignItems: "center", background: "#fff", border: "1px solid #e5e7eb", borderRadius: 8, padding: "14px 18px", gap: 12 },
};