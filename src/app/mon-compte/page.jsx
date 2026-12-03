"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

// ── Utilitaire impression PDF ────────────────────────────────
function openPDFForPrint(base64, filename) {
  const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
  const blob  = new Blob([bytes], { type: "application/pdf" });
  const url   = URL.createObjectURL(blob);
  const win   = window.open(url, "_blank");
  if (win) { win.addEventListener("load", () => { try { win.print(); } catch (_) {} }); }
  else { const a = document.createElement("a"); a.href = url; a.download = filename; a.click(); }
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

function formatDate(iso) {
  return new Date(iso).toLocaleDateString("fr-FR", {
      weekday: "long", 
      day: "numeric", 
      month: "long", 
      year: "numeric",
      hour: "2-digit", 
      minute: "2-digit",
      timeZone: "Europe/Paris", // Force l'heure française
    });
}

export default function MonComptePage() {
  const router = useRouter();
  const [session, setSession] = useState(null);
  const [activeTab, setActiveTab] = useState("profil"); // 'profil' ou 'reservations'
  
  // États Profil
  const [form, setForm] = useState({ nom: "", prenom: "", email: "", telephone: "", password: "" });
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [msg, setMsg] = useState(null);

  // États Réservations
  const [reservations, setReservations] = useState([]);
  const [loadingRes, setLoadingRes] = useState(true);
  const [printingId, setPrintingId] = useState(null);

  useEffect(() => {
    fetch("/api/auth/me")
      .then(r => r.json())
      .then(s => {
        if (!s) { router.push("/connexion"); return; }
        setSession(s);
        setForm({ nom: s.nom || "", prenom: s.prenom || "", email: s.email || "", telephone: s.telephone || "", password: "" });
      })
      .catch(() => router.push("/connexion"));
  }, [router]);

  useEffect(() => {
    if (activeTab === "reservations" && session) {
      setLoadingRes(true);
      fetch("/api/user/reservations")
        .then(r => r.json())
        .then(data => setReservations(Array.isArray(data) ? data : []))
        .finally(() => setLoadingRes(false));
    }
  }, [activeTab, session]);

  const showMessage = (type, text) => {
    setMsg({ type, text });
    if (type === "success") {
      setTimeout(() => setMsg(null), 4000);
    }
  };

  const handleProfileSubmit = async (e) => {
    e.preventDefault();
    setIsSubmitting(true);
    try {
      const res = await fetch("/api/user/profile", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form)
      });
      const data = await res.json();
      if (res.ok) {
        showMessage("success", "Profil mis à jour avec succès.");
        setForm(f => ({ ...f, password: "" })); // On vide le champ mot de passe
      } else {
        showMessage("error", data.error || "Erreur de mise à jour.");
      }
    } catch {
      showMessage("error", "Erreur réseau.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handlePrintTickets = async (resId) => {
    setPrintingId(resId);
    try {
      const res = await fetch(`/api/billets/${resId}`);
      if (!res.ok) throw new Error("Erreur de récupération");
      const { pdfs } = await res.json();
      if (pdfs && pdfs.length > 0) {
        openPDFForPrint(pdfs[0].data, pdfs[0].filename);
      }
    } catch (err) {
      alert("Impossible de récupérer les billets. Veuillez réessayer.");
    } finally {
      setPrintingId(null);
    }
  };

  if (!session) return <div style={S.center}>Chargement…</div>;

  return (
    <div style={S.page}>
      <div style={S.header}>
        <div style={S.headerInner}>
          <h1 style={S.title}>Bonjour, {session.prenom} !</h1>
        </div>
      </div>

      <div style={S.container}>
        <div style={S.tabs}>
          <button style={activeTab === "profil" ? S.tabActive : S.tab} onClick={() => setActiveTab("profil")}>
            👤 Mes informations
          </button>
          <button style={activeTab === "reservations" ? S.tabActive : S.tab} onClick={() => setActiveTab("reservations")}>
            🎟 Mes réservations
          </button>
        </div>

        <div style={S.content}>
          {msg && <div className={`alert alert-${msg.type}`} style={{ marginBottom: 20, whiteSpace: "pre-line" }}>{msg.text}</div>}

          {/* ── ONGLET PROFIL ── */}
          {activeTab === "profil" && (
            <form onSubmit={handleProfileSubmit} style={S.formCard}>
              <h2 style={S.sectionTitle}>Modifier mon profil</h2>
              
              <div style={S.row}>
                <div className="field" style={{ flex: 1 }}>
                  <label>Prénom *</label>
                  <input required value={form.prenom} onChange={e => setForm({...form, prenom: e.target.value})} />
                </div>
                <div className="field" style={{ flex: 1 }}>
                  <label>Nom *</label>
                  <input required value={form.nom} onChange={e => setForm({...form, nom: e.target.value})} />
                </div>
              </div>

              <div className="field">
                <label>Email <span style={{fontSize: 12, fontWeight: 400, color: "#9ca3af"}}>(Lecture seule)</span></label>
                <input value={form.email} readOnly style={S.readOnly} />
                <p style={{fontSize: 12, color: "#6b7280", marginTop: 4}}>Pour modifier votre adresse email, veuillez nous contacter.</p>
              </div>

              <div className="field">
                <label>Téléphone *</label>
                <input required type="tel" value={form.telephone} onChange={e => setForm({...form, telephone: e.target.value})} />
              </div>

              <div className="field" style={{ borderTop: "1px solid #e5e7eb", paddingTop: 20, marginTop: 10 }}>
                <label>Nouveau mot de passe <span style={{fontSize: 12, fontWeight: 400, color: "#9ca3af"}}>(Laisser vide pour conserver l'actuel)</span></label>
                <input type="password" placeholder="••••••••" value={form.password} onChange={e => setForm({...form, password: e.target.value})} />
              </div>

              <button type="submit" className="btn btn-primary" disabled={isSubmitting} style={{ marginTop: 10 }}>
                {isSubmitting ? "Enregistrement…" : "Enregistrer les modifications"}
              </button>
            </form>
          )}

          {/* ── ONGLET RÉSERVATIONS ── */}
          {activeTab === "reservations" && (
            <div>
              {loadingRes ? (
                <p style={{ color: "#57606a" }}>Chargement de votre historique…</p>
              ) : reservations.length === 0 ? (
                <div style={S.emptyBox}>Vous n'avez aucune réservation pour le moment.</div>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
                  {reservations.map(res => {
                    const isPassed = new Date(res.date_heure) < new Date();
                    const totalPlaces = res.nb_adultes + res.nb_reduits + res.nb_pmr;
                    const statutColor = { payee: "badge-green", en_attente: "badge-orange", annulee: "badge-red", expiree: "badge-gray" };
                    
                    return (
                      <div key={res.id} style={{ ...S.resCard, opacity: isPassed ? 0.75 : 1 }}>
                        <div style={S.resHeader}>
                          <h3 style={S.resTitle}>{res.titre}</h3>
                          <span style={{ fontSize: 12, fontWeight: 700, padding: "4px 10px", borderRadius: 20 }} className={`badge ${statutColor[res.statut] || "badge-blue"}`}>
                            {res.statut === "payee" ? "✅ Payée" : res.statut === "en_attente" ? "En attente" : res.statut === "annulee" ? "Annulée" : res.statut === "expiree" ? "Expirée" : res.statut}
                          </span>
                        </div>
                        <div style={{ fontSize: 14, color: "#4b5563", marginBottom: 16 }}>
                          <div>📅 {formatDate(res.date_heure)} {isPassed && <span style={{color: "#dc2626", fontWeight: 600}}>(Passé)</span>}</div>
                          {res.lieu && <div>📍 {res.lieu}</div>}
                          <div style={{ marginTop: 8 }}>🎟 {totalPlaces} billet(s) — Total : <strong>{res.montant_total} €</strong></div>
                        </div>

                        {res.statut === "payee" && (
                          <button
                            className="btn btn-secondary"
                            onClick={() => handlePrintTickets(res.id)}
                            disabled={printingId === res.id}
                            style={{ width: "100%", justifyContent: "center", background: "#f8fafc" }}
                          >
                            {printingId === res.id ? "⏳ Génération PDF..." : `🖨 Imprimer mes ${totalPlaces} billet(s)`}
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

        </div>
      </div>
    </div>
  );
}

const S = {
  center: { display: "flex", alignItems: "center", justifyContent: "center", minHeight: "60vh" },
  page: { background: "#f7f8fa", minHeight: "100vh", paddingBottom: 60 },
  header: { background: "#1f2328", padding: "40px 0 32px" },
  headerInner: { maxWidth: 800, margin: "0 auto", padding: "0 24px" },
  title: { fontSize: 32, fontWeight: 800, color: "#fff" },
  container: { maxWidth: 800, margin: "-20px auto 0", padding: "0 24px", position: "relative", zIndex: 10 },
  tabs: { display: "flex", gap: 10, marginBottom: 20 },
  tab: { background: "#e5e7eb", color: "#4b5563", border: "none", padding: "12px 20px", borderRadius: 8, fontWeight: 600, cursor: "pointer", transition: "0.2s" },
  tabActive: { background: "#3b82d4", color: "#fff", border: "none", padding: "12px 20px", borderRadius: 8, fontWeight: 600, cursor: "pointer", boxShadow: "0 4px 6px -1px rgba(0,0,0,0.1)" },
  content: { background: "#fff", borderRadius: 12, padding: "32px", border: "1px solid #e5e7eb", boxShadow: "0 4px 6px -1px rgba(0,0,0,0.05)" },
  formCard: { display: "flex", flexDirection: "column", gap: 16 },
  sectionTitle: { fontSize: 20, fontWeight: 700, marginBottom: 8 },
  row: { display: "flex", gap: 16, flexWrap: "wrap" },
  readOnly: { background: "#f3f4f6", color: "#6b7280", cursor: "not-allowed" },
  emptyBox: { textAlign: "center", padding: "40px", border: "2px dashed #e5e7eb", borderRadius: 8, color: "#6b7280" },
  resCard: { border: "1px solid #e5e7eb", borderRadius: 10, padding: 20, background: "#fff" },
  resHeader: { display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 12 },
  resTitle: { fontSize: 18, fontWeight: 800, margin: 0, paddingRight: 10 },
};