"use client";
import { useState, useEffect, useCallback, Fragment } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTarifs } from "@/context/TarifsContext";
import { useAdminPermissions } from "@/components/AdminPermissionsProvider";

// ─── Constantes couleurs ─────────────────────────────────────
const COULEUR = {
  libre:      "#16a34a",
  reservee:   "#dc2626",
  temporaire: "#d97706",
  bloquee:    "#9ca3af",
};
const LABEL = {
  libre: "Disponible", reservee: "Réservé", temporaire: "Panier (temp.)", bloquee: "Bloqué",
};

// ─── Composant siège ─────────────────────────────────────────
function Seat({ place, selected, onToggle }) {
  const isPMR = place.type_place === "pmr";
  const isSelected = selected.some((s) => s.id === place.id);

  let bg = isPMR
    ? place.statut === "libre" ? "#3b82d4" : "#7c5cd8"
    : COULEUR[place.statut] || "#9ca3af";
  if (isSelected) bg = "#f59e0b";

  const tooltip = [
    `${place.rang}${place.numero}`,
    place.bloc,
    LABEL[place.statut] || place.statut,
    place.client_nom ? `→ ${place.client_prenom} ${place.client_nom}` : "",
  ].filter(Boolean).join(" · ");

  return (
    <div
      title={tooltip}
      onClick={() => onToggle(place)}
      style={{
        flex: 1,
        minWidth: isPMR ? 36 : 27,
        maxWidth: isPMR ? 60 : "",
        height: isPMR ? 40 : 32,
        borderRadius: isPMR ? 7 : 4,
        background: bg,
        cursor: place.statut === "reservee" ? "default" : "pointer",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        fontSize: 11, // Police un peu plus grande
        fontWeight: 700,
        color: "#fff",
        transition: "transform .1s",
        border: isSelected ? "2px solid #f59e0b" : "2px solid rgba(0,0,0,.15)",
        outline: isSelected ? "2px solid #f59e0b" : "none",
        userSelect: "none",
        boxShadow: isSelected ? "0 0 0 3px rgba(245,158,11,.3)" : "none",
      }}
      onMouseEnter={(e) => { e.currentTarget.style.transform = "scale(1.1)"; }}
      onMouseLeave={(e) => { e.currentTarget.style.transform = "scale(1)"; }}
    >
      {place.numero}
    </div>
  );
}

// ─── Rang ────────────────────────────────────────────────────
// Blocs dynamiques : regroupés par nom de bloc et ordonnés selon le numéro des places
function RangRow({ rang, seats, selected, onToggle }) {
  const pmr = seats.filter((s) => s.bloc === "pmr").sort((a,b) => a.numero - b.numero);

  if (pmr.length > 0) {
    return (
      <div style={R.row}>
        <div style={R.label}>PMR</div>
        <div style={{ display: "flex", gap: 10, flex: 1 }}>
          {pmr.map((p) => <Seat key={p.id} place={p} selected={selected} onToggle={onToggle} />)}
        </div>
      </div>
    );
  }

  const blocs = Object.values(
    seats.reduce((acc, s) => {
      (acc[s.bloc] = acc[s.bloc] || []).push(s);
      return acc;
    }, {})
  )
    .map((b) => b.sort((a, c) => a.numero - c.numero))
    .sort((a, b) => a[0].numero - b[0].numero);

  return (
    <div style={R.row}>
      <div style={R.label}>{rang}</div>
      {blocs.map((bloc, i) => (
        <Fragment key={bloc[0].bloc}>
          {i > 0 && <div style={R.aisle} />}
          <div style={{ display: "flex", gap: 5, flex: bloc.length }}>
            {bloc.map((p) => <Seat key={p.id} place={p} selected={selected} onToggle={onToggle} />)}
          </div>
        </Fragment>
      ))}
    </div>
  );
}

const R = {
  row:   { display: "flex", alignItems: "center", gap: 12, marginBottom: 8, width: "100%" },
  label: { width: 36, fontSize: 13, fontWeight: 700, color: "#57606a", flexShrink: 0 },
  aisle: { width: 30, height: 32, flexShrink: 0 },
};

// ─── Page principale ─────────────────────────────────────────
export default function PlanSallePage() {
  const permissions = useAdminPermissions();
  const router = useRouter();
  const globalTarifs = useTarifs();
  const [shows, setShows] = useState([]);
  
  const [selectedShow, setSelectedShow] = useState("");
  const [showInfo, setShowInfo] = useState(null);
  
  // NOUVEAUX ÉTATS POUR LA SÉANCE
  const [availableSeances, setAvailableSeances] = useState([]);
  const [selectedSeance, setSelectedSeance] = useState("");
  
  const [places, setPlaces] = useState([]);
  const [loading, setLoading] = useState(false);
  const [selectedSeats, setSelectedSeats] = useState([]);
  const [qtyLibre, setQtyLibre] = useState({ adulte: 0, reduit: 0, pmr: 0 }); // quantités à vendre (salle en placement libre)
  const [panelMode, setPanelMode] = useState("info");
  const [formClient, setFormClient] = useState({ prenom: "", nom: "", email: "", telephone: "" });
  const [sendEmail, setSendEmail] = useState(true);
  const [modeReglement, setModeReglement] = useState("");
  const [formTarifs, setFormTarifs] = useState({});
  const [resLoading, setResLoading] = useState(false);
  const [resMsg, setResMsg] = useState(null);
  const [pdfGlobal, setPdfGlobal] = useState(null);
  const [nbBillets, setNbBillets] = useState(0);
  const [scanInput, setScanInput] = useState("");
  const [scanResult, setScanResult] = useState(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState([]);

  if (!permissions?.scan_tickets) {
    return (
      <div style={{ textAlign: "center", padding: "100px 20px" }}>
        <h1 style={{ fontSize: 24, fontWeight: 800, marginBottom: 16, color: "#dc2626" }}>
          Accès refusé 🛑
        </h1>
        <p style={{ color: "#57606a", marginBottom: 24 }}>
          Vous n'avez pas la permission de gérer le plan de la salle.
        </p>
        <Link href="/admin" className="btn btn-secondary">
          Retour au tableau de bord
        </Link>
      </div>
    );
  }

  useEffect(() => {
    fetch("/api/admin/spectacles")
      .then((r) => { if (r.status === 401) { router.push("/connexion"); throw new Error(); } return r.json(); })
      .then((d) => setShows(Array.isArray(d) ? d : []))
      .catch(() => {});
  }, [router]);

  // Gérer le changement de spectacle
  useEffect(() => {
    if (!selectedShow) {
      setShowInfo(null);
      setAvailableSeances([]);
      setSelectedSeance("");
      setPlaces([]);
      setSelectedSeats([]);
      return;
    }

    const info = shows.find((s) => String(s.id) === String(selectedShow));
    setShowInfo(info || null);
    
    // Mettre à jour la liste des séances
    const seances = info?.seances || [];
    setAvailableSeances(seances);
    
    // Si une seule séance existe, on la sélectionne par défaut
    if (seances.length === 1) {
      setSelectedSeance(String(seances[0].id));
    } else {
      setSelectedSeance("");
      setPlaces([]); // On vide le plan si on attend que l'utilisateur choisisse
    }
    
    setSelectedSeats([]);
  }, [selectedShow, shows]);

  // Charger les places UNIQUEMENT si un spectacle ET une séance sont sélectionnés
  const loadPlaces = useCallback(async () => {
    if (!selectedShow || !selectedSeance) return;
    setLoading(true);
    const res = await fetch(`/api/places?spectacle_id=${selectedShow}&seance_id=${selectedSeance}`);
    const data = await res.json();
    setPlaces(Array.isArray(data) ? data : []);
    setLoading(false);
  }, [selectedShow, selectedSeance]);

  // Déclencher le chargement des places quand la séance change
  useEffect(() => {
    loadPlaces();
  }, [loadPlaces]);

  // Vide la sélection (et les quantités du mode placement libre)
  function clearSelection() {
    setSelectedSeats([]);
    setQtyLibre({ adulte: 0, reduit: 0, pmr: 0 });
  }

  // Les quantités du mode placement libre sont propres à une séance
  useEffect(() => {
    setQtyLibre({ adulte: 0, reduit: 0, pmr: 0 });
  }, [selectedShow, selectedSeance]);

  // Toggle de sélection d'un siège (uniquement libres ou bloqués)
  function toggleSeat(place) {
    if (place.statut === "reservee" || place.statut === "temporaire") return;
    setSelectedSeats((prev) => {
      const already = prev.some((s) => s.id === place.id);
      if (already) return prev.filter((s) => s.id !== place.id);
      return [...prev, place];
    });
  }

  // Initialiser les tarifs quand les sièges sélectionnés changent
  useEffect(() => {
    const t = {};
    for (const s of selectedSeats) {
      if (!formTarifs[s.id]) {
        t[s.id] = s.type_place === "pmr" ? "pmr" : "adulte";
      } else {
        t[s.id] = formTarifs[s.id];
      }
    }
    setFormTarifs(t);
  }, [selectedSeats]);

  // ── Bloquer / débloquer une place ──────────────────────────
  async function toggleBlock(place) {
    const newStatut = place.statut === "bloquee" ? "libre" : "bloquee";
    await fetch("/api/places", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ 
        place_id: place.id, 
        spectacle_id: parseInt(selectedShow), 
        seance_id: parseInt(selectedSeance), // <-- AJOUT
        statut: newStatut 
      }),
    });
    loadPlaces();
    clearSelection();
  }

  // ── Réservation manuelle ───────────────────────────────────
  const PRIX = { adulte: parseFloat(showInfo?.prix_adulte || globalTarifs.prix_adulte), reduit: parseFloat(showInfo?.prix_reduit || globalTarifs.prix_reduit), pmr: parseFloat(showInfo?.prix_pmr || globalTarifs.prix_pmr) };

  const totalManuel = selectedSeats.reduce((sum, s) => sum + (PRIX[formTarifs[s.id] || "adulte"] || 0), 0);

  async function handleReservationManuelle(e) {
    e.preventDefault();
    if (selectedSeats.length === 0) { setResMsg({ type: "error", text: "Sélectionnez au moins une place." }); return; }
    if (!formClient.nom || !formClient.prenom || !formClient.email) { setResMsg({ type: "error", text: "Remplissez toutes les coordonnées." }); return; }
    if (!modeReglement) { setResMsg({ type: "error", text: "Indiquez le mode de règlement." }); return; }

    setResLoading(true);
    setResMsg(null);
    try {
      const tarifs = selectedSeats.map((s) => ({
        place_id: s.id,
        type: formTarifs[s.id] || "adulte",
        prix: PRIX[formTarifs[s.id] || "adulte"],
      }));

      const res = await fetch("/api/admin/reservation-manuelle", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          spectacle_id:      parseInt(selectedShow),
          seance_id:         parseInt(selectedSeance), // <-- AJOUT
          titre:             showInfo?.titre,
          date_heure:        availableSeances.find(s => String(s.id) === selectedSeance)?.date_heure || showInfo?.date_heure,
          lieu:              showInfo?.lieu,
          client_nom:        formClient.nom,
          client_prenom:     formClient.prenom,
          client_email:      formClient.email,
          client_telephone:  formClient.telephone || null,
          place_ids:         selectedSeats.map((s) => s.id),
          tarifs,
          montant_total:     totalManuel,
          send_email:        sendEmail,
          mode_reglement:    modeReglement,
        }),
      });
      const data = await res.json();

      if (data.success) {
        const emailInfo = data.email_sent ? ` · Email envoyé à ${formClient.email}` : "";
        setResMsg({ type: "success", text: `✅ ${data.nb_billets} billet(s) créé(s).${emailInfo}` });
        setPdfGlobal(data.pdfGlobal || null);
        setNbBillets(data.nb_billets || 0);
        clearSelection();
        setFormClient({ prenom: "", nom: "", email: "", telephone: "" });
        setModeReglement("");
        loadPlaces();
      } else {
        setResMsg({ type: "error", text: data.error || "Erreur" });
      }
    } catch {
      setResMsg({ type: "error", text: "Erreur réseau" });
    } finally {
      setResLoading(false);
    }
  }

  // ── Impression PDF ─────────────────────────────────────────
  // ── Utilitaire impression PDF global ─────────────────────────
  function openPDFForPrint(base64, filename) {
    const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
    const blob  = new Blob([bytes], { type: "application/pdf" });
    const url   = URL.createObjectURL(blob);
    const win   = window.open(url, "_blank");
    if (win) { 
      win.addEventListener("load", () => { try { win.print(); } catch (_) {} }); 
    } else { 
      const a = document.createElement("a"); 
      a.href = url; 
      a.download = filename; 
      a.click(); 
    }
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }

  // ── Scan QR ────────────────────────────────────────────────
  async function handleScan(e) {
    e.preventDefault();
    if (!scanInput.trim()) return;
    const res = await fetch("/api/admin/billet-scan", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ qr_data: scanInput.trim() }),
    });
    const data = await res.json();
    setScanResult(data);
    setScanInput("");
    loadPlaces();
  }

  // ── Recherche réservation ──────────────────────────────────
  async function handleSearch(e) {
    e.preventDefault();
    if (!searchQuery.trim()) return;
    const res = await fetch(`/api/admin/reservations?q=${encodeURIComponent(searchQuery)}`);
    const data = await res.json();
    setSearchResults(Array.isArray(data) ? data.slice(0, 10) : []);
  }

  // ── Stats ──────────────────────────────────────────────────
  const stats = {
    total:    places.length,
    libres:   places.filter((p) => p.statut === "libre").length,
    reserves: places.filter((p) => p.statut === "reservee").length,
    temp:     places.filter((p) => p.statut === "temporaire").length,
    bloques:  places.filter((p) => p.statut === "bloquee").length,
  };

  const byRang = places.reduce((acc, p) => {
    if (!acc[p.rang]) acc[p.rang] = [];
    acc[p.rang].push(p);
    return acc;
  }, {});

  // Salle en placement libre : pas de plan, on affiche la jauge
  const salleLibre = places.length > 0 && places[0].placement_automatique === false;
  const jauge = (type) => {
    const l = places.filter((p) => p.type_place === type);
    return { total: l.length, libres: l.filter((p) => p.statut === "libre").length };
  };
  const gaugeStd = jauge("standard");
  const gaugePmr = jauge("pmr");

  // Placement libre : la sélection (et son tarif) est déduite des quantités choisies.
  // Les places standard se répartissent entre tarif plein (adulte) et tarif réduit.
  useEffect(() => {
    if (!salleLibre) return;
    const libres = (type) => places.filter((p) => p.type_place === type && p.statut === "libre");
    const std = libres("standard");
    const pmr = libres("pmr").slice(0, qtyLibre.pmr);
    const adultes = std.slice(0, qtyLibre.adulte);
    const reduits = std.slice(qtyLibre.adulte, qtyLibre.adulte + qtyLibre.reduit);

    const tarifs = {};
    adultes.forEach((p) => { tarifs[p.id] = "adulte"; });
    reduits.forEach((p) => { tarifs[p.id] = "reduit"; });
    pmr.forEach((p) => { tarifs[p.id] = "pmr"; });
    setFormTarifs(tarifs);
    setSelectedSeats([...adultes, ...reduits, ...pmr]);
  }, [places, qtyLibre, salleLibre]);

  const LABEL_TARIF = { adulte: "tarif plein", reduit: "tarif réduit", pmr: "PMR" };
  // Placement libre : le numéro définitif du billet est attribué par le serveur à la validation de la vente
  const seatLabel = (s) =>
    salleLibre ? `Place libre (${LABEL_TARIF[formTarifs[s.id]] || "—"})` : `Rang ${s.rang} – ${s.numero}`;

  const tauxRemplissage = stats.total > 0
    ? Math.round(((stats.reserves + stats.temp) / stats.total) * 100)
    : 0;

  return (
    <div style={S.page}>
      {/* ── Main ── */}
      <main style={S.main}>
        <div style={S.topbar}>
          <h1 style={S.pageTitle}>Plan de salle interactif</h1>
          {selectedShow && (
            <button className="btn btn-secondary" style={{ fontSize: 12 }} onClick={loadPlaces}>
              🔄 Actualiser
            </button>
          )}
        </div>

        {/* Sélection spectacle et séance */}
        <div style={S.toolrow}>
          <select value={selectedShow} onChange={(e) => setSelectedShow(e.target.value)} style={S.select}>
            <option value="">Sélectionner un spectacle…</option>
            {shows.map((s) => (
              <option key={s.id} value={s.id}>
                {s.titre}
              </option>
            ))}
          </select>

          {/* Afficher le sélecteur de séance uniquement si un spectacle est choisi et qu'il a plusieurs séances */}
          {selectedShow && availableSeances.length > 1 && (
            <select value={selectedSeance} onChange={(e) => setSelectedSeance(e.target.value)} style={S.select}>
              <option value="">Sélectionner une séance…</option>
              {availableSeances.map((se) => (
                <option key={se.id} value={se.id}>
                  {new Date(se.date_heure).toLocaleString("fr-FR", { weekday: "short", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" })}
                </option>
              ))}
            </select>
          )}
        </div>

        {!selectedShow || (availableSeances.length > 1 && !selectedSeance) ? (
          <div style={S.empty}>
            {!selectedShow ? "Sélectionnez un spectacle pour afficher le plan de salle." : "Veuillez sélectionner une séance pour afficher les places disponibles."}
          </div>
        ) : (
          <div style={S.twoCol} className="change-on-mobile">
            {/* ── Plan de salle ── */}
            <div style={S.planWrap}>

              {/* Légende */}
              <div style={S.legend}>
                {[["#16a34a","Disponible"],["#dc2626","Réservé"],["#d97706","Panier temp."],["#9ca3af","Bloqué"],["#3b82d4","PMR libre"],["#f59e0b","Sélectionné"]].map(([c,l]) => (
                  <div key={l} style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 11 }}>
                    <div style={{ width: 12, height: 12, borderRadius: 3, background: c }} />
                    <span style={{ color: "#57606a" }}>{l}</span>
                  </div>
                ))}
              </div>

              {/* Stats bar */}
              <div style={S.statsBar}>
                <div style={S.statItem}><span style={{ color: "#16a34a", fontWeight: 700 }}>{stats.libres}</span> libres</div>
                <div style={S.statItem}><span style={{ color: "#dc2626", fontWeight: 700 }}>{stats.reserves}</span> réservées</div>
                <div style={S.statItem}><span style={{ color: "#d97706", fontWeight: 700 }}>{stats.temp}</span> temp.</div>
                <div style={S.statItem}><span style={{ color: "#9ca3af", fontWeight: 700 }}>{stats.bloques}</span> bloquées</div>
                <div style={{ ...S.statItem, marginLeft: "auto" }}>
                  <div style={{ background: "#e5e7eb", borderRadius: 4, height: 8, width: 80, overflow: "hidden" }}>
                    <div style={{ height: "100%", width: `${tauxRemplissage}%`, background: "#3b82d4", borderRadius: 4 }} />
                  </div>
                  <span style={{ fontSize: 11, color: "#57606a", marginLeft: 6 }}>{tauxRemplissage}% rempli</span>
                </div>
              </div>

              {/* Scène */}
              {!salleLibre && <div style={S.scene}>🎭 SCÈNE</div>}

              {/* Rangs */}
              {salleLibre ? (
                <div style={{ background: "#f0f9ff", border: "1px solid #bae6fd", borderRadius: 10, padding: 20, margin: "12px 0" }}>
                  <strong>{places[0].salle_nom}</strong> — placement libre (pas de plan de salle).
                  <p style={{ fontSize: 12, color: "#57606a", margin: "6px 0 14px" }}>
                    Choisissez le nombre de places à vendre par tarif. Chaque billet reçoit un numéro qui s'incrémente à chaque vente.
                  </p>
                  {[
                    { titre: "Places standard", g: gaugeStd, couleur: "#16a34a", tarifs: [["adulte", "Tarif plein", PRIX.adulte], ["reduit", "Tarif réduit", PRIX.reduit]] },
                    { titre: "Places PMR", g: gaugePmr, couleur: "#3b82d4", tarifs: [["pmr", "Tarif PMR", PRIX.pmr]] },
                  ].map(({ titre, g, couleur, tarifs }) => {
                    const pct = g.total > 0 ? Math.round((g.libres / g.total) * 100) : 0;
                    const vendues = tarifs.reduce((t, [k]) => t + qtyLibre[k], 0);
                    return (
                      <div key={titre} style={{ background: "#fff", border: "1px solid #e5e7eb", borderRadius: 8, padding: 14, marginBottom: 10 }}>
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", fontSize: 14 }}>
                          <strong>{titre}</strong>
                          <span>
                            <strong style={{ color: couleur }}>{g.libres - vendues}</strong> / {g.total} restantes
                          </span>
                        </div>
                        <div style={{ background: "#e5e7eb", borderRadius: 4, height: 10, overflow: "hidden", margin: "8px 0 12px" }}>
                          <div style={{ height: "100%", width: `${pct}%`, background: couleur, borderRadius: 4 }} />
                        </div>
                        {tarifs.map(([cle, libelle, prix]) => {
                          // Une catégorie ne peut pas dépasser les places restantes (tarifs de la catégorie cumulés)
                          const qty = qtyLibre[cle];
                          const maxQty = g.libres - (vendues - qty);
                          const setQty = (n) => setQtyLibre((q) => ({ ...q, [cle]: Math.max(0, Math.min(maxQty, n)) }));
                          return (
                            <div key={cle} style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
                              <span style={{ fontSize: 13, color: "#374151", flex: 1 }}>
                                {libelle} <span style={{ color: "#9ca3af" }}>— {Number(prix || 0).toFixed(2)} €</span>
                              </span>
                              <button type="button" className="btn btn-secondary" style={{ fontSize: 14, padding: "2px 12px" }} disabled={qty <= 0} onClick={() => setQty(qty - 1)}>−</button>
                              <input
                                type="number"
                                min={0}
                                max={maxQty}
                                value={qty}
                                onChange={(e) => setQty(parseInt(e.target.value, 10) || 0)}
                                style={{ width: 64, textAlign: "center", padding: "4px 6px", border: "1px solid #d1d5db", borderRadius: 5, fontSize: 14 }}
                              />
                              <button type="button" className="btn btn-secondary" style={{ fontSize: 14, padding: "2px 12px" }} disabled={qty >= maxQty} onClick={() => setQty(qty + 1)}>+</button>
                            </div>
                          );
                        })}
                      </div>
                    );
                  })}
                </div>
              ) : (
                <>
              {loading ? (
                <p style={{ color: "#57606a", padding: "20px 0" }}>Chargement…</p>
              ) : (
                <div style={S.plan}>
                  {Object.keys(byRang).sort().map((rang) => (
                    <RangRow
                      key={rang}
                      rang={rang}
                      seats={byRang[rang]}
                      selected={selectedSeats}
                      onToggle={toggleSeat}
                    />
                  ))}
                </div>
              )}

              </>
              )}

              {/* Barre de sélection en bas */}
              {selectedSeats.length > 0 && (
                <div style={S.selBar}>
                  <span style={{ fontSize: 13 }}>
                    <strong>{selectedSeats.length}</strong> {salleLibre ? "place(s) à vendre" : "siège(s) sélectionné(s)"} :{" "}
                    {salleLibre
                      ? [
                          qtyLibre.adulte > 0 && `${qtyLibre.adulte} plein tarif`,
                          qtyLibre.reduit > 0 && `${qtyLibre.reduit} tarif réduit`,
                          qtyLibre.pmr > 0 && `${qtyLibre.pmr} PMR`,
                        ].filter(Boolean).join(", ")
                      : selectedSeats.map((s) => `${s.rang}${s.numero}`).join(", ")}
                  </span>
                  <div style={{ display: "flex", gap: 8 }}>
                    <button className="btn btn-primary" style={{ fontSize: 12 }} onClick={() => setPanelMode("reservation")}>
                      + Réserver (guichet)
                    </button>
                    {!salleLibre && selectedSeats.every((s) => ["libre", "bloquee"].includes(s.statut)) && (
                      <button className="btn btn-secondary" style={{ fontSize: 12 }} onClick={() => selectedSeats.forEach((p) => toggleBlock(p))}>
                        {selectedSeats[0].statut === "bloquee" ? "Débloquer" : "Bloquer"}
                      </button>
                    )}
                    <button className="btn btn-secondary" style={{ fontSize: 12 }} onClick={clearSelection}>
                      Désélectionner
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* ── Panneau latéral ── */}
            <div style={S.panel}>

              {/* Onglets */}
              <div style={S.tabs}>
                {[["info","ℹ️ Info"],["reservation","🎟 Guichet"],["scan","📷 Scan QR"],["recherche","🔍 Recherche"]].map(([mode, label]) => (
                  <button
                    key={mode}
                    style={{ ...S.tab, ...(panelMode === mode ? S.tabActive : {}) }}
                    onClick={() => setPanelMode(mode)}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {/* ─ Onglet Info ─ */}
              {panelMode === "info" && (
                <div style={S.card}>
                  {selectedSeats.length === 0 ? (
                    <p style={{ fontSize: 13, color: "#57606a" }}>
                      {salleLibre
                        ? "Indiquez le nombre de places à vendre (standard et PMR) pour faire une réservation manuelle (guichet)."
                        : <>Cliquez sur un siège pour voir ses informations.<br /><br />Cliquez sur plusieurs sièges pour faire une réservation manuelle (guichet).</>}
                    </p>
                  ) : (
                    <>
                      <h3 style={S.cardTitle}>Sièges sélectionnés ({selectedSeats.length})</h3>
                      {selectedSeats.map((s) => (
                        <div key={s.id} style={{ fontSize: 13, padding: "6px 0", borderBottom: "1px solid #f3f4f6" }}>
                          <strong>{salleLibre ? seatLabel(s) : `Rang ${s.rang} – Siège ${s.numero}`}</strong>
                          {!salleLibre && (
                            <span style={{ fontSize: 11, color: "#57606a", marginLeft: 8 }}>
                              {s.bloc} · {s.type_place}
                            </span>
                          )}
                          <br />
                          <span style={{ fontSize: 12, color: COULEUR[s.statut] || "#9ca3af" }}>
                            {LABEL[s.statut] || s.statut}
                          </span>
                          {s.client_nom && (
                            <span style={{ fontSize: 12, color: "#374151", marginLeft: 8 }}>
                              {s.client_prenom} {s.client_nom}
                            </span>
                          )}
                        </div>
                      ))}
                    </>
                  )}
                </div>
              )}

              {/* ─ Onglet Guichet ─ */}
              {panelMode === "reservation" && (
                <div style={S.card}>
                  <h3 style={S.cardTitle}>Réservation guichet</h3>
                  {selectedSeats.length === 0 ? (
                    <p style={{ fontSize: 13, color: "#57606a" }}>
                      {salleLibre ? "Indiquez d'abord le nombre de places à vendre." : "Sélectionnez d'abord des sièges sur le plan."}
                    </p>
                  ) : (
                    <form onSubmit={handleReservationManuelle}>
                      {resMsg && (
                        <div className={`alert alert-${resMsg.type}`} style={{ marginBottom: 12, fontSize: 13 }}>{resMsg.text}</div>
                      )}

                      {/* Sièges & tarifs */}
                      <div style={{ marginBottom: 14 }}>
                        <div style={{ fontSize: 11, fontWeight: 700, textTransform: "uppercase", letterSpacing: ".06em", color: "#57606a", marginBottom: 8 }}>Sièges & tarifs</div>
                        {selectedSeats.map((s) => (
                          <div key={s.id} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 6 }}>
                            <span style={{ fontSize: 13 }}>{seatLabel(s)}</span>
                            <select
                              value={formTarifs[s.id] || (s.type_place === "pmr" ? "pmr" : "adulte")}
                              onChange={(e) => setFormTarifs((t) => ({ ...t, [s.id]: e.target.value }))}
                              style={{ fontSize: 12, padding: "3px 6px", border: "1px solid #d1d5db", borderRadius: 4 }}
                              disabled={s.type_place === "pmr" || salleLibre}
                            >
                              {s.type_place !== "pmr" && <option value="adulte">Adulte — {PRIX.adulte.toFixed(2)} €</option>}
                              {s.type_place !== "pmr" && <option value="reduit">Réduit — {PRIX.reduit.toFixed(2)} €</option>}
                              {s.type_place === "pmr" && <option value="pmr">PMR — {PRIX.pmr.toFixed(2)} €</option>}
                            </select>
                          </div>
                        ))}
                        <div style={{ fontWeight: 700, fontSize: 14, marginTop: 8, paddingTop: 8, borderTop: "1px solid #e5e7eb" }}>
                          Total : {totalManuel.toFixed(2)} €
                        </div>
                      </div>

                      {/* Coordonnées client */}
                      <div className="field" style={{ marginBottom: 8 }}>
                        <label style={{ fontSize: 12 }}>Prénom *</label>
                        <input value={formClient.prenom} onChange={(e) => setFormClient((f) => ({ ...f, prenom: e.target.value }))} required style={{ padding: "6px 10px" }} />
                      </div>
                      <div className="field" style={{ marginBottom: 8 }}>
                        <label style={{ fontSize: 12 }}>Nom *</label>
                        <input value={formClient.nom} onChange={(e) => setFormClient((f) => ({ ...f, nom: e.target.value }))} required style={{ padding: "6px 10px" }} />
                      </div>
                      <div className="field" style={{ marginBottom: 8 }}>
                        <label style={{ fontSize: 12 }}>Email *</label>
                        <input type="email" value={formClient.email} onChange={(e) => setFormClient((f) => ({ ...f, email: e.target.value }))} required style={{ padding: "6px 10px" }} />
                      </div>
                      <div className="field" style={{ marginBottom: 8 }}>
                        <label style={{ fontSize: 12 }}>Téléphone <span style={{ color: "#9ca3af" }}>(facultatif)</span></label>
                        <input type="tel" value={formClient.telephone} onChange={(e) => setFormClient((f) => ({ ...f, telephone: e.target.value }))} placeholder="+33 6 …" style={{ padding: "6px 10px" }} />
                      </div>

                      {/* Mode de règlement */}
                      <div className="field" style={{ marginBottom: 12 }}>
                        <label style={{ fontSize: 12 }}>Mode de règlement *</label>
                        <select
                          value={modeReglement}
                          onChange={(e) => setModeReglement(e.target.value)}
                          required
                          style={{ padding: "6px 10px" }}
                        >
                          <option value="">— Choisir —</option>
                          <option value="especes">Espèces</option>
                          <option value="cb">Carte bancaire</option>
                          <option value="cheque">Chèque</option>
                          <option value="offert">Offert</option>
                        </select>
                      </div>

                      {/* Option envoi email */}
                      <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12, color: "#374151", marginBottom: 14, cursor: "pointer" }}>
                        <input
                          type="checkbox"
                          checked={sendEmail}
                          onChange={(e) => setSendEmail(e.target.checked)}
                          style={{ width: 15, height: 15, cursor: "pointer" }}
                        />
                        Envoyer les billets par email au client
                      </label>

                      <button type="submit" className="btn btn-primary" style={{ width: "100%", justifyContent: "center", fontSize: 13 }} disabled={resLoading}>
                        {resLoading ? "Traitement…" : "✅ Créer la réservation"}
                      </button>
                      <button type="button" className="btn btn-secondary" style={{ width: "100%", marginTop: 6, justifyContent: "center", fontSize: 12 }} onClick={() => { clearSelection(); setPdfGlobal(null); setNbBillets(0); setResMsg(null); }}>
                        Annuler la sélection
                      </button>
                    </form>
                  )}

                  {/* ── Billets créés : bloc d'impression unique ── */}
                  {pdfGlobal && (
                    <div style={{ marginTop: 14, padding: "14px 16px", background: "#f0fdf4", border: "1px solid #bbf7d0", borderRadius: 8 }}>
                      <div style={{ fontSize: 12, fontWeight: 700, color: "#16a34a", marginBottom: 10 }}>
                        🎟 {nbBillets} billet(s) prêt(s) à imprimer (Document unique)
                      </div>
                      <button
                        type="button"
                        className="btn btn-primary"
                        style={{ width: "100%", justifyContent: "center", fontSize: 13, background: "#1f2328", border: "none" }}
                        onClick={() => openPDFForPrint(pdfGlobal.data, pdfGlobal.filename)}
                      >
                        🖨 Imprimer / Enregistrer tous les billets ({nbBillets} pages)
                      </button>
                      <p style={{ fontSize: 11, color: "#57606a", marginTop: 6, marginBottom: 0 }}>
                        Ouvre un document unique de {nbBillets} page(s) — imprimante physique ou "Enregistrer en PDF"
                      </p>
                    </div>
                  )}
                </div>
              )}

              {/* ─ Onglet Scan QR ─ */}
              {panelMode === "scan" && (
                <div style={S.card}>
                  <h3 style={S.cardTitle}>Scanner un billet</h3>
                  <p style={{ fontSize: 12, color: "#57606a", marginBottom: 10 }}>
                    Collez le contenu du QR code (ou branchez un lecteur USB qui agit comme clavier).
                  </p>
                  {scanResult && (
                    <div className={`alert alert-${scanResult.valid ? "success" : "error"}`} style={{ marginBottom: 10, fontSize: 13 }}>
                      <strong>{scanResult.message}</strong>
                      {scanResult.billet && (
                        <div style={{ fontSize: 12, marginTop: 4 }}>
                          👤 {scanResult.billet.client}<br />
                          📍 Place {scanResult.billet.place} · {scanResult.billet.type}
                        </div>
                      )}
                    </div>
                  )}
                  <form onSubmit={handleScan}>
                    <textarea
                      value={scanInput}
                      onChange={(e) => setScanInput(e.target.value)}
                      rows={3}
                      style={{ width: "100%", padding: "8px 10px", border: "1px solid #d1d5db", borderRadius: 5, fontSize: 11, resize: "vertical" }}
                      autoFocus
                    />
                    <button type="submit" className="btn btn-primary" style={{ width: "100%", marginTop: 8, justifyContent: "center", fontSize: 13 }}>
                      ✓ Valider le scan
                    </button>
                  </form>
                </div>
              )}

              {/* ─ Onglet Recherche ─ */}
              {panelMode === "recherche" && (
                <div style={S.card}>
                  <h3 style={S.cardTitle}>Rechercher une réservation</h3>
                  <form onSubmit={handleSearch} style={{ display: "flex", gap: 8, marginBottom: 12 }}>
                    <input
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Nom, prénom ou email…"
                      style={{ flex: 1, padding: "7px 10px", border: "1px solid #d1d5db", borderRadius: 5, fontSize: 13 }}
                    />
                    <button type="submit" className="btn btn-primary" style={{ fontSize: 12, padding: "0 12px" }}>🔍</button>
                  </form>
                  {searchResults.length === 0 && searchQuery && (
                    <p style={{ fontSize: 13, color: "#9ca3af" }}>Aucun résultat.</p>
                  )}
                  {searchResults.map((r) => (
                    <div key={r.id} style={{ fontSize: 12, padding: "8px 0", borderBottom: "1px solid #f3f4f6" }}>
                      <strong>{r.client_prenom} {r.client_nom}</strong> — {r.spectacle_titre}<br />
                      <span style={{ color: "#57606a" }}>{r.client_email} · {parseFloat(r.montant_total).toFixed(2)} €</span>
                      <span style={{ marginLeft: 6 }} className={`badge badge-${r.statut === "payee" ? "green" : "orange"}`}>{r.statut}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}

const S = {
  page:        { display: "flex", minHeight: "100vh", background: "#f7f8fa" },
  sidebar:     { width: 220, background: "#1f2328", display: "flex", flexDirection: "column", padding: "0 0 24px", flexShrink: 0 },
  sidebarLogo: { fontSize: 16, fontWeight: 800, color: "#fff", padding: "22px 20px 18px", borderBottom: "1px solid #374151" },
  sidenav:     { display: "flex", flexDirection: "column", padding: "12px 12px", gap: 4, flex: 1 },
  sidelink:    { padding: "9px 12px", borderRadius: 6, fontSize: 14, color: "#d1d5db", textDecoration: "none", fontWeight: 500 },
  main:        { flex: 1, padding: "32px 32px", overflow: "auto" },
  topbar:      { display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 18 },
  pageTitle:   { fontSize: 22, fontWeight: 800 },
  toolrow:     { display: "flex", gap: 12, marginBottom: 20, flexWrap: "wrap" },
  select:      { padding: "9px 13px", border: "1px solid #d1d5db", borderRadius: 5, fontSize: 14, background: "#fff", minWidth: 320 },
  twoCol:      { display: "grid", gridTemplateColumns: "1fr 400px", gap: 20, alignItems: "start" },
  planWrap:    { background: "#fff", border: "1px solid #e5e7eb", borderRadius: 10, padding: "20px 22px", overflowX: "auto" },
  legend:      { display: "flex", gap: 12, marginBottom: 14, flexWrap: "wrap" },
  statsBar:    { display: "flex", alignItems: "center", gap: 16, marginBottom: 14, fontSize: 13, color: "#57606a", flexWrap: "wrap" },
  statItem:    { display: "flex", alignItems: "center", gap: 4 },
  scene:       { background: "#374151", color: "#fff", textAlign: "center", padding: "7px 0", borderRadius: 4, marginBottom: 18, fontSize: 13, fontWeight: 700, letterSpacing: ".08em" },
  plan:        { display: "flex", flexDirection: "column" },
  selBar:      { display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 16, padding: "10px 14px", background: "#fffbeb", border: "1px solid #fde68a", borderRadius: 6, flexWrap: "wrap", gap: 8 },
  panel:       { display: "flex", flexDirection: "column", gap: 0 },
  tabs:        { display: "flex", borderBottom: "1px solid #e5e7eb", marginBottom: 0, background: "#fff", borderRadius: "10px 10px 0 0", overflow: "hidden" },
  tab:         { flex: 1, padding: "9px 4px", fontSize: 11, fontWeight: 600, border: "none", background: "none", cursor: "pointer", color: "#57606a", borderBottom: "2px solid transparent" },
  tabActive:   { color: "#3b82d4", borderBottom: "2px solid #3b82d4", background: "#eff6ff" },
  card:        { background: "#fff", border: "1px solid #e5e7eb", borderTop: "none", borderRadius: "0 0 10px 10px", padding: "16px 16px" },
  cardTitle:   { fontSize: 14, fontWeight: 700, marginBottom: 12 },
  empty:       { background: "#fff", border: "1px solid #e5e7eb", borderRadius: 10, padding: "48px", textAlign: "center", color: "#57606a" },
};
