"use client";
import { useEffect, useState, useRef } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";

if (typeof window !== "undefined") {
  const style = document.createElement("style");
  style.innerHTML = `
    @media (max-width: 768px) {
      .spectacle-grid {
        grid-template-columns: 1fr !important;
      }
      .spectacle-modeGrid {
        grid-template-columns: 1fr !important;
        width: 50% !important;
      }
      .responsive-row2 {
        flex-direction: column !important;
        gap: 12px !important;
      }
      .responsive-label {
        width: 50% !important;
        box-sizing: border-box !important;
        max-width: 100% !important;
        wordBreak: break-word;
        overflow-wrap: anywhere;
      }
      div > input, select, textarea {
        width: 50% !important;
        box-sizing: border-box !important;
        max-width: 100% !important;
      }
    }
    .wrap-break {
      box-sizing: border-box !important;
      overflow-wrap: break-word;
    }
    .field {
      width: 100% !important;
      box-sizing: border-box !important;
    }
  `;
  document.head.appendChild(style);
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

// ── Bloc "non connecté" ──────────────────────────────────────
function NotConnectedWall({ currentPath }) {
  return (
    <div style={W.wrap}>
      <div style={W.icon}>🔒</div>
      <h2 style={W.title}>Connexion requise</h2>
      <p style={W.text}>
        Pour finaliser votre réservation, vous devez être connecté à votre compte.
      </p>
      <div style={W.btns}>
        <Link
          href={`/connexion?redirect=${encodeURIComponent(currentPath)}`}
          className="btn btn-primary"
          style={{ flex: 1, justifyContent: "center" }}
        >
          Se connecter
        </Link>
        <Link
          href={`/inscription?redirect=${encodeURIComponent(currentPath)}`}
          className="btn btn-secondary"
          style={{ flex: 1, justifyContent: "center" }}
        >
          Créer un compte
        </Link>
      </div>
    </div>
  );
}

const W = {
  wrap:  { background: "#fff", border: "1px solid #e5e7eb", borderRadius: 12, padding: "40px 32px", textAlign: "center", maxWidth: 440, margin: "0 auto", boxSizing: "border-box" },
  icon:  { fontSize: 48, marginBottom: 16 },
  title: { fontSize: "clamp(24px, 5vw, 20px)", fontWeight: 800, marginBottom: 10 },
  text:  { fontSize: 14, color: "#57606a", lineHeight: 1.7, marginBottom: 24 },
  btns:  { display: "flex", gap: 12 },
};

// ── Formulaire mode de règlement admin ───────────────────────
const MODES_REGLEMENT = [
  { value: "cb",      label: "💳 Carte bancaire (présente)" },
  { value: "especes", label: "💵 Espèces" },
  { value: "cheque",  label: "📝 Chèque" },
];

export default function PanierPage() {
  const router = useRouter();
  const isBlockingRef = useRef(false);

  const [reservation,     setReservation]    = useState(null);
  const [session,         setSession]        = useState(null); // null=chargement
  const [placesBloquees,  setPlacesBloquees] = useState([]);
  const [expireAt,        setExpireAt]       = useState(null);
  const [countdown,       setCountdown]      = useState(null);
  const [errors,          setErrors]         = useState({});
  const [loading,         setLoading]        = useState(false);

  // Formulaire coordonnées (pour utilisateurs connectés : pré-rempli en lecture seule)
  const [form, setForm] = useState({ nom: "", prenom: "", email: "", emailConfirm: "", telephone: "" });
  const [cgv,  setCgv]  = useState(false);

  // Admin : mode de règlement
  const [modeReglement,    setModeReglement]    = useState("cb");
  const [adminConfirm,     setAdminConfirm]     = useState(false);
  const [adminResult,      setAdminResult]      = useState(null); // résultat après validation admin

  // ── Chargement session + réservation ─────────────────────
  useEffect(() => {
    const data = sessionStorage.getItem("reservation");
    if (!data) { router.push("/"); return; }
    setReservation(JSON.parse(data));
  }, [router]);

  useEffect(() => {
    fetch("/api/auth/me")
      .then((r) => r.json())
      .then((s) => {
        setSession(s || { role: null});
        // Pré-remplir le formulaire si user connecté
        if (!s?.permissions || ( s?.permissions?.access_admin === false && s?.permissions?.manage_reservations === false )) {
          setForm({
            nom:          s.nom       || "",
            prenom:       s.prenom    || "",
            email:        s.email     || "",
            emailConfirm: s.email     || "",
            telephone:    s.telephone || "",
          });
        }
      })
      .catch(() => setSession({ role: null }));
  }, []);

  // Bloquer les places dès l'arrivée sur le panier
  // Bloquer les places dès l'arrivée sur le panier
  useEffect(() => {
    if (!reservation?.spectacle_id || session === null) return;
    
    if (isBlockingRef.current) return;
    isBlockingRef.current = true;

    fetch("/api/places/bloquer", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        spectacle_id:   reservation.spectacle_id,
        seance_id:      reservation.seance_id,
        nb_adultes:     reservation.nb_adultes,
        nb_reduits:     reservation.nb_reduits,
        nb_pmr:         reservation.nb_pmr,
        reservation_id: reservation.reservation_id || null,
      }),
    })
      .then((r) => r.json())
      .then((d) => {
        if (d.error) setErrors({ global: d.error });
        if (d.places) setPlacesBloquees(d.places);
        if (d.expire_at) setExpireAt(new Date(d.expire_at));
        // Mettre à jour la réservation avec l'ID créé par la BDD
        if (d.reservation_id) {
          setReservation((prev) => {
            const updated = { ...prev, reservation_id: d.reservation_id };
            sessionStorage.setItem("reservation", JSON.stringify(updated));
            return updated;
          });
        }
      })
      .catch((e) => logError("Erreur bloquer:", e))
      .finally(() => {
        isBlockingRef.current = false;
      });
  }, [reservation?.spectacle_id, session]);

  // Compte à rebours
  useEffect(() => {
    if (!expireAt) return;
    const tick = setInterval(() => {
      const diff = Math.max(0, Math.floor((expireAt - Date.now()) / 1000));
      setCountdown(diff);
      if (diff === 0) clearInterval(tick);
    }, 1000);
    return () => clearInterval(tick);
  }, [expireAt]);

  // ── Validation formulaire client ─────────────────────────
  function validate() {
    const e = {};
    const isAdmin = session?.permissions?.manage_reservations === true;
    if (!isAdmin) {
      if (!form.nom.trim())    e.nom    = "Le nom est requis.";
      if (!form.prenom.trim()) e.prenom = "Le prénom est requis.";
      if (!form.email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email))
        e.email = "Email invalide.";
      if (form.email !== form.emailConfirm)
        e.emailConfirm = "Les emails ne correspondent pas.";
      if (form.telephone && !/^[\d\s\+\-\(\)\.]{6,20}$/.test(form.telephone))
        e.telephone = "Numéro de téléphone invalide.";
      if (!cgv) e.cgv = "Vous devez accepter les CGV.";
    }
    return e;
  }

  // ── Soumission UTILISATEUR → Stripe ──────────────────────
  async function handleStripeSubmit(e) {
    e.preventDefault();
    const errs = validate();
    if (Object.keys(errs).length > 0) { setErrors(errs); return; }
    setErrors({});
    setLoading(true);
    try {
      const payload = {
        reservation_id:   reservation.reservation_id || null,
        spectacle_id:     reservation.spectacle_id,
        seance_id:        reservation.seance_id,
        nb_adultes:       reservation.nb_adultes,
        nb_reduits:       reservation.nb_reduits,
        nb_pmr:           reservation.nb_pmr,
        client_nom:       form.nom,
        client_prenom:    form.prenom,
        client_email:     form.email,
        client_telephone: form.telephone || null,
        cgv_acceptees:    true,
      };
      const res  = await fetch("/api/paiement/create-session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (data.url) {
        window.location.href = data.url;
      } else {
        setErrors({ global: data.error || "Erreur lors de la création du paiement." });
      }
    } catch {
      setErrors({ global: "Erreur réseau." });
    } finally {
      setLoading(false);
    }
  }

  // ── Soumission ADMIN → validation directe ────────────────
  async function handleAdminSubmit(e) {
    e.preventDefault();
    if (!adminConfirm) { setErrors({ adminConfirm: "Veuillez confirmer la réception du paiement." }); return; }
    setErrors({});
    setLoading(true);
    try {
      const res  = await fetch("/api/paiement/guichet", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          reservation_id:   reservation.reservation_id || null,
          client_nom:       form.nom,
          client_prenom:    form.prenom,
          client_email:     form.email,
          client_telephone: form.telephone || null,
          mode_reglement: modeReglement,
          cgv_acceptees:    true,
        }),
      });
      const data = await res.json();
      if (data.success) {
        setAdminResult(data);
        sessionStorage.removeItem("reservation");
      } else {
        setErrors({ global: data.error || "Erreur lors de la validation." });
      }
    } catch {
      setErrors({ global: "Erreur réseau." });
    } finally {
      setLoading(false);
    }
  }

  // ── Rendu ─────────────────────────────────────────────────
  if (!reservation || session === null) return <div style={S.center}>Chargement…</div>;

  const change = (field) => (e) => setForm((f) => ({ ...f, [field]: e.target.value }));
  const isAdmin     = session?.permissions?.manage_reservations === true;
  const isConnected = !!session?.role;

  // Résultat validation admin
  // Résultat validation admin
  if (adminResult) {
    return (
      <div style={{...S.page, overflowX: "hidden", width: "100%", boxSizing: "border-box" }}>
        <div style={S.header}>
          <div style={S.headerInner}><h1 style={S.title}>Réservation validée</h1></div>
        </div>
        <div style={{ ...S.container, maxWidth: 560, textAlign: "center" }}>
          <div style={{ fontSize: 56, marginBottom: 16 }}>✅</div>
          <h2 style={{ fontSize: 22, fontWeight: 800, marginBottom: 10 }}>Paiement enregistré !</h2>
          <p style={{ color: "#57606a", marginBottom: 20 }}>
            {adminResult.nb_billets} billet(s) créé(s) — règlement par{" "}
            <strong>{{ cb: "carte bancaire", especes: "espèces", cheque: "chèque" }[modeReglement]}</strong>.
          </p>

          {adminResult.pdfGlobal && (
            <div style={{ marginBottom: 20 }}>
              {/* Bouton unique qui ouvre une fenêtre d'impression globale avec tous les billets */}
              <button
                className="btn btn-primary"
                style={{ width: "100%", justifyContent: "center", background: "#1f2328", boxSizing: "border-box" }}
                onClick={() => openPDFForPrint(adminResult.pdfGlobal.data, adminResult.pdfGlobal.filename)}
              >
                🖨 Imprimer tous les billets ({adminResult.nb_billets} pages)
              </button>
              <p style={{ fontSize: 11, color: "#9ca3af", marginTop: 6 }}>
                Génère un document unique de {adminResult.nb_billets} page(s) prêt à imprimer
              </p>
            </div>
          )}

          <div style={{ display: "flex", gap: 12, justifyContent: "center" }}>
            <Link href="/admin/reservations" className="btn btn-secondary">Voir les réservations</Link>
            <Link href="/admin/plan-salle"   className="btn btn-primary">Plan de salle</Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div style={{...S.page, overflowX: "hidden", width: "100%", boxSizing: "border-box" }}>
      <div style={S.header}>
        <div style={S.headerInner}>
          <Link href={`/reservation/${reservation.spectacle_id}`} style={S.back}>← Modifier ma réservation</Link>
          <h1 style={S.title}>Mon panier</h1>
          {isAdmin && <span style={S.adminBadge}>🛡 Mode administration</span>}
        </div>
      </div>

      <div style={S.container}>
        {errors.global && <div className="alert alert-error">{errors.global}</div>}

        {/* ── Non connecté ── */}
        {!isConnected ? (
          <NotConnectedWall currentPath="/panier" />
        ) : (
          <div style={S.grid} className="spectacle-grid">

            {/* ── Colonne gauche : coordonnées ou formulaire admin ── */}
            <div style={S.left}>

              {isAdmin ? (
                // ── ADMIN : mode règlement ──────────────────────────
                <form onSubmit={handleAdminSubmit} id="admin-form" style={{ width: "100%", boxSizing: "border-box" }}>
                  <h2 style={S.sectionTitle}>Informations client</h2>
                  <div style={S.row2} className="responsive-row2">
                    <div className="field" style={{ flex: 1 }}>
                      <label>Prénom *</label>
                      <input value={form.prenom} onChange={change("prenom")} required placeholder="Marie" />
                    </div>
                    <div className="field" style={{ flex: 1 }}>
                      <label>Nom *</label>
                      <input value={form.nom} onChange={change("nom")} required placeholder="Dupont" />
                    </div>
                  </div>
                  <div className="field">
                    <label>Email *</label>
                    <input type="email" value={form.email} onChange={change("email")} required placeholder="client@exemple.fr" />
                  </div>
                  <div className="field">
                    <label>Téléphone</label>
                    <input type="tel" value={form.telephone} onChange={change("telephone")} placeholder="+33 6 …" />
                  </div>

                  <h2 style={{ ...S.sectionTitle, marginTop: 28, width: "50%"}}>Mode de règlement</h2>
                  <div style={ADMIN.modeGrid} className="spectacle-modeGrid">
                    {MODES_REGLEMENT.map((m) => (
                      <label key={m.value} style={{ ...ADMIN.modeCard, ...(modeReglement === m.value ? ADMIN.modeCardActive : {}) }}>
                        <input
                          type="radio"
                          name="mode_reglement"
                          value={m.value}
                          checked={modeReglement === m.value}
                          onChange={() => setModeReglement(m.value)}
                          style={{ display: "none" }}
                        />
                        <span style={{ fontSize: 15 }}>{m.label}</span>
                      </label>
                    ))}
                  </div>

                  <label style={ADMIN.confirmLabel} className="responsive-label">
                    <input
                      type="checkbox"
                      checked={adminConfirm}
                      onChange={(e) => setAdminConfirm(e.target.checked)}
                      style={{ width: 16, height: 16, cursor: "pointer", flexShrink: 0, boxSizing: "border-box", wordBreak: "break-word", overflowWrap: "anywhere" }}
                    />
                    <label>
                      Je confirme avoir reçu le paiement de{" "}
                      <strong>{parseFloat(reservation.montant_total).toFixed(2)} €</strong> par{" "}
                      {{ cb: "carte bancaire", especes: "espèces", cheque: "chèque" }[modeReglement]}.
                    </label>
                  </label>
                  {errors.adminConfirm && <div className="alert alert-error" style={{ marginTop: 8 }}>{errors.adminConfirm}</div>}
                </form>

              ) : (
                // ── UTILISATEUR : coordonnées pré-remplies ──────────
                <form onSubmit={handleStripeSubmit} id="user-form" style={{ width: "100%", boxSizing: "border-box" }}>
                  <h2 style={S.sectionTitle}>Vos coordonnées</h2>

                  <div style={S.row2} className="responsive-row2">
                    <div className="field" style={{ flex: 1 }}>
                      <label>Prénom *</label>
                      <input value={form.prenom} onChange={change("prenom")} placeholder="Marie" readOnly={!!session.prenom} style={session.prenom ? S.readOnly : {}} />
                      {errors.prenom && <span className="error">{errors.prenom}</span>}
                    </div>
                    <div className="field" style={{ flex: 1 }}>
                      <label>Nom *</label>
                      <input value={form.nom} onChange={change("nom")} placeholder="Dupont" readOnly={!!session.nom} style={session.nom ? S.readOnly : {}} />
                      {errors.nom && <span className="error">{errors.nom}</span>}
                    </div>
                  </div>

                  <div className="field">
                    <label>Adresse email *</label>
                    <input type="email" value={form.email} onChange={change("email")} placeholder="marie@exemple.fr" readOnly={!!session.email} style={session.email ? S.readOnly : {}} />
                    {errors.email && <span className="error">{errors.email}</span>}
                    <span style={{ fontSize: 12, color: "#57606a" }}>Vos billets seront envoyés à cette adresse.</span>
                  </div>

                  <div className="field">
                    <label>Confirmer l'email *</label>
                    <input type="email" value={form.emailConfirm} onChange={change("emailConfirm")} placeholder="marie@exemple.fr" readOnly={!!session.email} style={session.email ? S.readOnly : {}} />
                    {errors.emailConfirm && <span className="error">{errors.emailConfirm}</span>}
                  </div>

                  <div className="field">
                    <label>Téléphone <span style={{ fontSize: 12, color: "#9ca3af", fontWeight: 400 }}>(facultatif)</span></label>
                    <input type="tel" value={form.telephone} onChange={change("telephone")} placeholder="+33 6 12 34 56 78" />
                    {errors.telephone && <span className="error">{errors.telephone}</span>}
                  </div>

                  <div style={S.cgvWrap}>
                    <input type="checkbox" id="cgv" checked={cgv} onChange={(e) => setCgv(e.target.checked)} style={{ width: 18, height: 18, cursor: "pointer", flexShrink: 0, boxSizing: "border-box"  }} />
                    <label htmlFor="cgv" style={{ fontSize: 14, cursor: "pointer" }}>
                      J'accepte les <Link href="/cgv" style={{ color: "#3b82d4" }} target="_blank">Conditions Générales de Vente</Link> *
                    </label>
                  </div>
                  {errors.cgv && <div className="alert alert-error" style={{ marginTop: 8 }}>{errors.cgv}</div>}
                </form>
              )}
            </div>

            {/* ── Colonne droite : récapitulatif + bouton paiement ── */}
            <div style={S.right}>
              {countdown !== null && (
                <div style={{ ...S.timer, background: countdown < 60 ? "#fef2f2" : "#fffbeb", borderColor: countdown < 60 ? "#fecaca" : "#fde68a", color: countdown < 60 ? "#dc2626" : "#d97706" }}>
                  ⏱ Places réservées encore{" "}
                  <strong>{Math.floor(countdown / 60)}:{String(countdown % 60).padStart(2, "0")}</strong>
                  {countdown === 0 && " — Expirées, veuillez recommencer."}
                </div>
              )}

              <div style={S.recap} className="responsive-label">
                <h3 style={S.recapTitle}>Récapitulatif</h3>
                <div style={{...S.showInfo, overflowX: "hidden", width: "100%", boxSizing: "border-box" }}>
                  <strong className="wrap-break">{reservation.titre}</strong>
                  <span style={{ fontSize: 13, color: "#57606a" }}>{formatDate(reservation.date_heure)}</span>
                  {reservation.lieu && <span style={{ fontSize: 13, color: "#57606a" }}>📍 {reservation.lieu}</span>}
                </div>
                <div style={S.lines}>
                  {reservation.nb_adultes > 0 && <div style={S.line}><span>{reservation.nb_adultes} × Adulte</span><span>{(reservation.nb_adultes * reservation.prix_adulte).toFixed(2)} €</span></div>}
                  {reservation.nb_reduits > 0 && <div style={S.line}><span>{reservation.nb_reduits} × Réduit</span><span>{(reservation.nb_reduits * reservation.prix_reduit).toFixed(2)} €</span></div>}
                  {reservation.nb_pmr    > 0 && <div style={S.line}><span>{reservation.nb_pmr} × PMR</span><span>{(reservation.nb_pmr * reservation.prix_pmr).toFixed(2)} €</span></div>}
                </div>

                {placesBloquees.length > 0 && placesBloquees.every((p) => p.bloc === "libre") && (
                  <div style={S.placesBox}>
                    <div style={S.placesTitle}>Placement libre</div>
                    <div style={S.placeTag}>
                      {placesBloquees.length} place(s) réservée(s) — le numéro de chaque billet vous sera communiqué après validation.
                    </div>
                  </div>
                )}
                {placesBloquees.length > 0 && !placesBloquees.every((p) => p.bloc === "libre") && (
                  <div style={S.placesBox}>
                    <div style={S.placesTitle}>Vos places (attribuées automatiquement)</div>
                    {placesBloquees.map((p) => (
                      <div key={p.id} style={S.placeTag}>
                        Rang <strong>{p.rang}</strong> – Siège <strong>{p.numero}</strong>
                        <span style={{ fontSize: 11, color: "#9ca3af", marginLeft: 6 }}>{p.bloc}</span>
                      </div>
                    ))}
                  </div>
                )}

                <div style={S.total}>
                  <span>Total TTC</span>
                  <strong style={{ fontSize: 24 }}>{parseFloat(reservation.montant_total).toFixed(2)} €</strong>
                </div>

                {isAdmin ? (
                  // ── Bouton validation admin ──────────────────────
                  <button
                    type="submit"
                    form="admin-form"
                    className="btn btn-primary"
                    disabled={loading || countdown === 0}
                    style={{ marginTop: 16, width: "100%", justifyContent: "center", background: "#16a34a", border: "none", padding: "12px 0", fontSize: 15, boxSizing: "border-box"  }}
                  >
                    {loading ? "Traitement…" : "✅ Valider la réservation"}
                  </button>
                ) : (
                  // ── Bouton Stripe ────────────────────────────────
                  <button
                    type="submit"
                    form="user-form"
                    className="btn btn-stripe"
                    disabled={loading || countdown === 0}
                    style={{ marginTop: 16, justifyContent: "center" }}
                  >
                    {loading ? "Redirection…" : "🔒 Payer en ligne"}
                  </button>
                )}

                {!isAdmin && (
                  <p style={{ fontSize: 12, color: "#9ca3af", textAlign: "center", marginTop: 10 }}>
                    Paiement sécurisé par Stripe.
                  </p>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

const ADMIN = {
  modeGrid:       { display: "flex", flexDirection: "column", gap: 10, marginBottom: 20 },
  modeCard:       { display: "flex", alignItems: "center", gap: 12, padding: "13px 16px", border: "2px solid #e5e7eb", borderRadius: 8, cursor: "pointer", background: "#fff", fontWeight: 500, fontSize: 14, transition: "border-color .15s, background .15s", boxSizing: "border-box" },
  modeCardActive: { borderColor: "#16a34a", background: "#f0fdf4" },
  confirmLabel:   { display: "flex", alignItems: "flex-start", gap: 10, fontSize: 14, color: "#374151", cursor: "pointer", padding: "14px 16px", background: "#fffbeb", border: "1px solid #fde68a", borderRadius: 8, lineHeight: 1.5, boxSizing: "border-box", width: "100%", maxWidth: "100%", wordBreak: "break-word", overflowWrap: "anywhere" },
};

const S = {
  page: {},
  center: { display: "flex", alignItems: "center", justifyContent: "center", minHeight: 300 },
  header: { background: "#1f2328", padding: "40px 0 32px", boxSizing: "border-box"  },
  headerInner: { maxWidth: 1100, margin: "0 auto", padding: "0 24px", boxSizing: "border-box"  },
  back: { fontSize: 13, color: "rgba(255,255,255,.6)", textDecoration: "none", display: "inline-block", marginBottom: 14 },
  title: { fontSize: 32, fontWeight: 800, color: "#fff", wordBreak: "break-word", overflowWrap: "break-word"  },
  adminBadge: { display: "inline-block", marginTop: 8, background: "#7c5cd8", color: "#fff", fontSize: 12, fontWeight: 600, padding: "3px 12px", borderRadius: 20 },
  container: { maxWidth: 1100, margin: "0 auto", padding: "48px 24px 72px", boxSizing: "border-box"  },
  grid: { display: "grid", gridTemplateColumns: "1fr 340px", gap: 40, alignItems: "start", boxSizing: "border-box"  },
  left: { width: "100%", boxSizing: "border-box" },
  sectionTitle: { fontSize: "clamp(24px, 5vw, 24px)", fontWeight: 700, marginBottom: 20, wordBreak: "break-word", overflowWrap: "break-word" },
  row2: { display: "flex", gap: 16, width: "100%", boxSizing: "border-box"  },
  readOnly: { background: "#f7f8fa", color: "#57606a", cursor: "default" },
  cgvWrap: { display: "flex", alignItems: "flex-start", gap: 10, marginTop: 20, padding: "14px 0", borderTop: "1px solid #e5e7eb", boxSizing: "border-box" },
  right: { position: "sticky", top: 80, display: "flex", flexDirection: "column", gap: 12, width: "100%", boxSizing: "border-box" },
  timer: { padding: "10px 14px", borderRadius: 6, border: "1px solid", fontSize: 13, fontWeight: 500, boxSizing: "border-box" },
  recap: { background: "#fff", border: "1px solid #e5e7eb", borderRadius: 10, padding: 22, boxSizing: "border-box"  },
  recapTitle: { fontSize: "clamp(24px, 5vw, 16px)", fontWeight: 700, marginBottom: 16, wordBreak: "break-word", overflowWrap: "break-word" },
  showInfo: { display: "flex", flexDirection: "column", gap: 3, padding: "12px 0 16px", borderBottom: "1px solid #e5e7eb", marginBottom: 12, boxSizing: "border-box" },
  lines: { display: "flex", flexDirection: "column", gap: 4 },
  line: { display: "flex", justifyContent: "space-between", fontSize: 14, padding: "6px 0", borderBottom: "1px solid #f9fafb" },
  placesBox: { background: "#f7f8fa", border: "1px solid #e5e7eb", borderRadius: 6, padding: "12px 14px", marginTop: 10, boxSizing: "border-box" },
  placesTitle: { fontSize: 11, fontWeight: 700, textTransform: "uppercase", letterSpacing: ".06em", color: "#57606a", marginBottom: 8, wordBreak: "break-word", overflowWrap: "break-word" },
  placeTag: { fontSize: 13, padding: "4px 0", borderBottom: "1px solid #f3f4f6", display: "flex", alignItems: "center" },
  total: { display: "flex", justifyContent: "space-between", alignItems: "center", padding: "14px 0 0", borderTop: "2px solid #1f2328", marginTop: 10, fontWeight: 700, fontSize: 16 },
};
