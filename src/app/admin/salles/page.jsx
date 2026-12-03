"use client";
import { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import { useAdminPermissions } from "@/components/AdminPermissionsProvider";

const LETTRES = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
const MAX_RANGS = 25;
const MAX_BLOCS = 6;
const MAX_PAR_BLOC = 40;
const MAX_RANG_PMR = 30;
const MAX_LIBRE = 5000;

const FORM_VIDE = {
  id: null,
  nom: "",
  placement_automatique: true,
  nb_places_standard: 50,
  nb_places_pmr: 2,
  rangs: 6,
  blocs: [{ places: 5 }, { places: 6 }, { places: 5 }],
  rang_pmr: 0,
  pmr: [],
};

const clamp = (v, min, max) => Math.min(max, Math.max(min, Number.parseInt(v, 10) || 0));

function formDepuisSalle(s) {
  const plan = s.plan || {};
  return {
    id: s.id,
    nom: s.nom,
    placement_automatique: s.placement_automatique,
    nb_places_standard: s.nb_places_standard,
    nb_places_pmr: s.nb_places_pmr,
    rangs: plan.rangs ?? FORM_VIDE.rangs,
    blocs: plan.blocs ?? FORM_VIDE.blocs,
    rang_pmr: plan.rang_pmr ?? 0,
    pmr: plan.pmr ?? [],
  };
}

export default function AdminSallePage() {
  const permissions = useAdminPermissions();
  const [salles, setSalles] = useState([]);
  const [form, setForm] = useState(FORM_VIDE);
  const [msg, setMsg] = useState(null);
  const [saving, setSaving] = useState(false);

  const salleCourante = salles.find((s) => s.id === form.id);
  const verrouillee = Boolean(salleCourante?.verrouillee);

  async function charger() {
    const res = await fetch("/api/admin/salles");
    if (res.ok) setSalles(await res.json());
    return res.ok;
  }

  // Chargement initial ; /admin/salles?nouvelle=1 (depuis l'onglet Spectacles) ouvre le formulaire de création
  useEffect(() => {
    charger();
    if (new URLSearchParams(window.location.search).get("nouvelle")) nouvelle();
  }, []);

  // Numéro de la première place de chaque bloc (numérotation continue sur le rang : 1-5, 6-11, 12-16…)
  const debutsBlocs = useMemo(() => {
    let n = 1;
    return form.blocs.map((b) => {
      const debut = n;
      n += b.places;
      return debut;
    });
  }, [form.blocs]);
  const placesParRang = form.blocs.reduce((t, b) => t + b.places, 0);

  if (!permissions?.manage_salle) {
    return (
      <div style={{ textAlign: "center", padding: "100px 20px" }}>
        <h1 style={{ fontSize: 24, fontWeight: 800, marginBottom: 16, color: "#dc2626" }}>Accès refusé 🛑</h1>
        <p style={{ color: "#57606a", marginBottom: 24 }}>Vous n'avez pas la permission de gérer les salles.</p>
        <Link href="/admin" className="btn btn-secondary">Retour au tableau de bord</Link>
      </div>
    );
  }

  // ── Actions ──────────────────────────────────────────────
  function nouvelle() {
    setForm(FORM_VIDE);
    setMsg(null);
  }

  function ouvrir(salle) {
    setForm(formDepuisSalle(salle));
    setMsg(null);
  }

  const set = (champ, valeur) => setForm((f) => ({ ...f, [champ]: valeur }));

  function setNbBlocs(n) {
    const nb = clamp(n, 1, MAX_BLOCS);
    setForm((f) => ({ ...f, blocs: Array.from({ length: nb }, (_, i) => f.blocs[i] || { places: 5 }) }));
  }

  function setPlacesBloc(i, v) {
    setForm((f) => ({ ...f, blocs: f.blocs.map((b, idx) => (idx === i ? { places: clamp(v, 1, MAX_PAR_BLOC) } : b)) }));
  }

  function basculerPmr(id) {
    if (verrouillee) return;
    setForm((f) => ({ ...f, pmr: f.pmr.includes(id) ? f.pmr.filter((x) => x !== id) : [...f.pmr, id] }));
  }

  async function enregistrer(e) {
    e.preventDefault();
    setSaving(true);
    setMsg(null);

    // On ne garde que les places PMR qui existent encore dans la grille
    const pmrValides = form.pmr.filter((id) => LETTRES.indexOf(id[0]) < form.rangs && Number(id.slice(1)) <= placesParRang);
    const payload = form.placement_automatique
      ? {
          nom: form.nom,
          placement_automatique: true,
          plan: { rangs: form.rangs, blocs: form.blocs, rang_pmr: form.rang_pmr, pmr: pmrValides },
        }
      : {
          nom: form.nom,
          placement_automatique: false,
          nb_places_standard: form.nb_places_standard,
          nb_places_pmr: form.nb_places_pmr,
        };

    try {
      const res = await fetch(form.id ? `/api/admin/salles/${form.id}` : "/api/admin/salles", {
        method: form.id ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        await charger();
        setForm((f) => ({ ...f, id: data.id }));
        setMsg({
          type: "success",
          text: form.id ? "Salle mise à jour." : "Salle créée. Elle est maintenant disponible dans l'onglet Spectacles.",
        });
      } else {
        setMsg({ type: "error", text: data.error || "Erreur lors de l'enregistrement." });
      }
    } catch {
      setMsg({ type: "error", text: "Erreur réseau." });
    } finally {
      setSaving(false);
    }
  }

  async function supprimer() {
    if (!form.id || !confirm(`Supprimer définitivement la salle « ${form.nom} » ?`)) return;
    const res = await fetch(`/api/admin/salles/${form.id}`, { method: "DELETE" });
    const data = await res.json().catch(() => ({}));
    if (res.ok) {
      await charger();
      nouvelle();
      setMsg({ type: "success", text: "Salle supprimée." });
    } else {
      setMsg({ type: "error", text: data.error || "Suppression impossible." });
    }
  }

  // ── Totaux ───────────────────────────────────────────────
  const auto = form.placement_automatique;
  const pmrGrille = form.pmr.filter((id) => LETTRES.indexOf(id[0]) < form.rangs && Number(id.slice(1)) <= placesParRang).length;
  const totalPmr = auto ? pmrGrille + form.rang_pmr : form.nb_places_pmr;
  const totalStandard = auto ? form.rangs * placesParRang - pmrGrille : form.nb_places_standard;

  return (
    <div style={S.page}>
      <div style={S.topbar}>
        <h1 style={S.title}>Salles</h1>
        <button className="btn btn-primary" onClick={nouvelle}>+ Nouvelle salle</button>
      </div>

      {msg && (
        <div className={`alert alert-${msg.type}`} style={{ marginBottom: 16 }}>
          {msg.text}
          <button onClick={() => setMsg(null)} style={S.close}>×</button>
        </div>
      )}

      <div style={S.layout}>
        {/* ── Liste des salles ── */}
        <aside style={S.liste}>
          {salles.length === 0 && <p style={{ color: "#57606a", fontSize: 14 }}>Aucune salle.</p>}
          {salles.map((s) => (
            <button
              key={s.id}
              onClick={() => ouvrir(s)}
              style={{ ...S.salleBtn, ...(s.id === form.id ? S.salleBtnActif : {}) }}
            >
              <strong>{s.nom}</strong>
              <span style={S.salleMeta}>
                {s.placement_automatique ? "Placement automatique" : "Placement libre"} · {s.nb_places_standard + s.nb_places_pmr} places
              </span>
              <span style={S.salleMeta}>{s.nb_spectacles} spectacle(s)</span>
            </button>
          ))}
        </aside>

        {/* ── Formulaire ── */}
        <form onSubmit={enregistrer} style={S.form}>
          <h2 style={S.formTitle}>{form.id ? `Modifier « ${salleCourante?.nom ?? form.nom} »` : "Nouvelle salle"}</h2>

          <div className="field">
            <label>Nom de la salle *</label>
            <input value={form.nom} onChange={(e) => set("nom", e.target.value)} placeholder="Ex : Grange Dimière" required maxLength={150} />
          </div>

          {verrouillee && (
            <div className="alert alert-error" style={{ marginBottom: 16 }}>
              Cette salle a déjà des places réservées ou bloquées : seul son nom peut être modifié.
            </div>
          )}

          <div style={S.modes}>
            <label style={S.mode}>
              <input
                type="radio"
                name="mode"
                checked={auto}
                disabled={verrouillee}
                onChange={() => set("placement_automatique", true)}
              />
              <span><strong>Placement automatique</strong><br /><small>Plan de salle, places attribuées selon les règles de placement</small></span>
            </label>
            <label style={S.mode}>
              <input
                type="radio"
                name="mode"
                checked={!auto}
                disabled={verrouillee}
                onChange={() => set("placement_automatique", false)}
              />
              <span><strong>Placement libre</strong><br /><small>Pas de numérotation : seule la capacité de la salle compte</small></span>
            </label>
          </div>

          {!auto ? (
            <div style={S.row2}>
              <div className="field" style={{ flex: 1 }}>
                <label>Nombre de places standard :</label>
                <input
                  type="number" min="0" max={MAX_LIBRE} disabled={verrouillee}
                  value={form.nb_places_standard}
                  onChange={(e) => set("nb_places_standard", clamp(e.target.value, 0, MAX_LIBRE))}
                />
              </div>
              <div className="field" style={{ flex: 1 }}>
                <label>Nombre de places PMR :</label>
                <input
                  type="number" min="0" max={MAX_LIBRE} disabled={verrouillee}
                  value={form.nb_places_pmr}
                  onChange={(e) => set("nb_places_pmr", clamp(e.target.value, 0, MAX_LIBRE))}
                />
              </div>
            </div>
          ) : (
            <>
              {/* Paramètres du plan */}
              <div style={S.row3}>
                <div className="field">
                  <label>Nombre de rangs</label>
                  <input type="number" min="1" max={MAX_RANGS} disabled={verrouillee} value={form.rangs} onChange={(e) => set("rangs", clamp(e.target.value, 1, MAX_RANGS))} />
                </div>
                <div className="field">
                  <label>Nombre de blocs</label>
                  <input type="number" min="1" max={MAX_BLOCS} disabled={verrouillee} value={form.blocs.length} onChange={(e) => setNbBlocs(e.target.value)} />
                </div>
                <div className="field">
                  <label>Rang PMR dédié (places)</label>
                  <input type="number" min="0" max={MAX_RANG_PMR} disabled={verrouillee} value={form.rang_pmr} onChange={(e) => set("rang_pmr", clamp(e.target.value, 0, MAX_RANG_PMR))} />
                </div>
              </div>

              <div style={S.row3}>
                {form.blocs.map((b, i) => (
                  <div className="field" key={i}>
                    <label>Places par rang — bloc {i + 1}</label>
                    <input type="number" min="1" max={MAX_PAR_BLOC} disabled={verrouillee} value={b.places} onChange={(e) => setPlacesBloc(i, e.target.value)} />
                  </div>
                ))}
              </div>

              {/* Aperçu WYSIWYG */}
              <div style={S.apercuWrap}>
                <div style={S.legende}>
                  <span><i style={{ ...S.puce, background: "#cbd5e1" }} /> Place standard</span>
                  <span><i style={{ ...S.puce, background: "#3b82d4" }} /> Place PMR</span>
                  {!verrouillee && <span style={{ color: "#57606a" }}>Cliquez sur une place pour la définir (ou non) comme PMR.</span>}
                </div>

                <div style={S.scene}>🎭 SCÈNE</div>

                <div style={{ overflowX: "auto", paddingBottom: 8 }}>
                  {Array.from({ length: form.rangs }, (_, r) => {
                    const rang = LETTRES[r];
                    return (
                      <div key={rang} style={S.rang}>
                        <div style={S.rangLabel}>{rang}</div>
                        {form.blocs.map((b, bi) => (
                          <div key={bi} style={{ display: "flex", gap: 4, marginRight: bi < form.blocs.length - 1 ? 22 : 0 }}>
                            {Array.from({ length: b.places }, (_, i) => {
                              const numero = debutsBlocs[bi] + i;
                              const id = `${rang}${numero}`;
                              const estPmr = form.pmr.includes(id);
                              return (
                                <button
                                  type="button"
                                  key={id}
                                  title={`${id}${estPmr ? " (PMR)" : ""}`}
                                  onClick={() => basculerPmr(id)}
                                  style={{ ...S.siege, background: estPmr ? "#3b82d4" : "#cbd5e1", color: estPmr ? "#fff" : "#334155", cursor: verrouillee ? "default" : "pointer" }}
                                >
                                  {numero}
                                </button>
                              );
                            })}
                          </div>
                        ))}
                      </div>
                    );
                  })}

                  {form.rang_pmr > 0 && (
                    <div style={{ ...S.rang, marginTop: 10 }}>
                      <div style={S.rangLabel}>{LETTRES[form.rangs]}</div>
                      <div style={{ display: "flex", gap: 6 }}>
                        {Array.from({ length: form.rang_pmr }, (_, i) => (
                          <div key={i} title={`${LETTRES[form.rangs]}${i + 1} (PMR)`} style={{ ...S.siege, width: 34, background: "#3b82d4", color: "#fff", cursor: "default" }}>
                            {i + 1}
                          </div>
                        ))}
                        <span style={{ fontSize: 12, color: "#57606a", alignSelf: "center", marginLeft: 6 }}>Rang PMR</span>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </>
          )}

          <div style={S.totaux}>
            <strong>{totalStandard}</strong> places standard · <strong>{totalPmr}</strong> places PMR · capacité totale{" "}
            <strong>{totalStandard + totalPmr}</strong>
          </div>

          <div style={{ display: "flex", gap: 10, justifyContent: "space-between", flexWrap: "wrap" }}>
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? "Enregistrement…" : form.id ? "Mettre à jour" : "Créer la salle"}
            </button>
            {form.id && (
              <button type="button" className="btn" style={{ background: "#fee2e2", color: "#b91c1c" }} onClick={supprimer}>
                Supprimer la salle
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
}

const S = {
  page: { maxWidth: 1180, margin: "0 auto", padding: "8px 0 40px" },
  topbar: { display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 20 },
  title: { fontSize: 22, fontWeight: 800 },
  close: { background: "none", border: "none", cursor: "pointer", marginLeft: 8, fontWeight: 700 },
  layout: { display: "flex", gap: 24, alignItems: "flex-start", flexWrap: "wrap" },
  liste: { width: 260, display: "flex", flexDirection: "column", gap: 8, flexShrink: 0 },
  salleBtn: { textAlign: "left", background: "#fff", border: "1px solid #e5e7eb", borderRadius: 8, padding: "12px 14px", cursor: "pointer", display: "flex", flexDirection: "column", gap: 2, fontSize: 14 },
  salleBtnActif: { borderColor: "#3b82d4", background: "#eff6ff" },
  salleMeta: { fontSize: 12, color: "#57606a" },
  form: { flex: 1, minWidth: 320, background: "#fff", border: "1px solid #e5e7eb", borderRadius: 10, padding: "24px 28px" },
  formTitle: { fontSize: 18, fontWeight: 700, marginBottom: 18 },
  modes: { display: "flex", gap: 12, marginBottom: 20, flexWrap: "wrap" },
  mode: { flex: 1, minWidth: 220, display: "flex", gap: 10, alignItems: "flex-start", border: "1px solid #e5e7eb", borderRadius: 8, padding: "12px 14px", fontSize: 14, cursor: "pointer" },
  row2: { display: "flex", gap: 16 },
  row3: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 16 },
  apercuWrap: { background: "#f7f8fa", border: "1px solid #e5e7eb", borderRadius: 10, padding: 16, margin: "8px 0 20px" },
  legende: { display: "flex", gap: 16, flexWrap: "wrap", fontSize: 12, marginBottom: 12, alignItems: "center" },
  puce: { display: "inline-block", width: 12, height: 12, borderRadius: 3, marginRight: 5, verticalAlign: "middle" },
  scene: { background: "#1f2328", color: "#fff", textAlign: "center", fontSize: 12, letterSpacing: ".15em", padding: "6px 0", borderRadius: 6, marginBottom: 14 },
  rang: { display: "flex", alignItems: "center", marginBottom: 5, minWidth: "max-content" },
  rangLabel: { width: 28, fontSize: 12, fontWeight: 700, color: "#57606a", flexShrink: 0 },
  siege: { width: 26, height: 26, border: "none", borderRadius: 4, fontSize: 10, fontWeight: 700, padding: 0, display: "flex", alignItems: "center", justifyContent: "center" },
  totaux: { background: "#f0f9ff", border: "1px solid #bae6fd", borderRadius: 8, padding: "10px 14px", fontSize: 14, marginBottom: 20 },
};
