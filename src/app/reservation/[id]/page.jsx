"use client";
import { useEffect, useState, Suspense } from "react";
import { useParams, useSearchParams, useRouter } from "next/navigation";
import Link from "next/link";
import { useEstAdmin } from "@/lib/useEstAdmin";

const MAX_PLACES_PAR_COMMANDE = 20; // identique à src/lib/commande.js (contrôlé aussi côté serveur)

if (typeof window !== "undefined") {
  const style = document.createElement("style");
  style.innerHTML = `
    @media (max-width: 768px) {
      .spectacle-grid {
        grid-template-columns: 1fr !important;
      }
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

function ReservationContent() {
  const { id } = useParams();
  const searchParams = useSearchParams();
  const seanceIdParam = searchParams.get("seance");
  const router = useRouter();

  const [show, setShow] = useState(null);
  const [loading, setLoading] = useState(true);
  const [selectedSeanceId, setSelectedSeanceId] = useState(null);
  const [nbAdultes, setNbAdultes] = useState(0);
  const [nbReduits, setNbReduits] = useState(0);
  const [nbPmr, setNbPmr] = useState(0);
  const [error, setError] = useState("");
  const estAdmin = useEstAdmin();

  useEffect(() => {
    fetch(`/api/spectacles/${id}`)
      .then((r) => r.json())
      .then((data) => {
        setShow(data);
        // Définir la séance active : soit celle de l'URL, soit la première disponible
        if (data.seances && data.seances.length > 0) {
          const found = data.seances.find((s) => String(s.id) === String(seanceIdParam));
          setSelectedSeanceId(found ? found.id : data.seances[0].id);
        }
        setLoading(false);
      })
      .catch(() => {
        setError("Impossible de charger le spectacle.");
        setLoading(false);
      });
  }, [id, seanceIdParam]);

  if (loading) return <div style={S.center}>Chargement…</div>;
  if (!show) return <div style={S.center}><p>{error}</p></div>;

  const seances = show.seances || [];
  const selectedSeance = seances.find((s) => String(s.id) === String(selectedSeanceId)) || seances[0];

  const prix = {
    adulte: parseFloat(show.prix_adulte),
    reduit: parseFloat(show.prix_reduit),
    pmr: parseFloat(show.prix_pmr),
  };

  const total = nbAdultes * prix.adulte + nbReduits * prix.reduit + nbPmr * prix.pmr;
  const totalPlaces = nbAdultes + nbReduits + nbPmr;
  
  // Places restantes de la séance sélectionnée, dans la salle du spectacle : l'API ne les communique
  // qu'aux administrateurs. Pour les autres, seul le maximum par commande s'applique ici ;
  // la capacité réelle est contrôlée par le serveur au moment de bloquer les places (panier).
  const maxDispo = selectedSeance?.libres ?? MAX_PLACES_PAR_COMMANDE;
  // Total restant (standard + PMR), visible des admins uniquement
  const totalLibres = selectedSeance?.libres != null
    ? selectedSeance.libres + (selectedSeance.libres_pmr ?? 0)
    : null;
  const maxPmr = selectedSeance?.libres_pmr ?? MAX_PLACES_PAR_COMMANDE;

  function handleSubmit(e) {
    e.preventDefault();
    if (totalPlaces === 0) { setError("Sélectionnez au moins une place."); return; }
    if (nbAdultes + nbReduits > maxDispo) { setError(`Seulement ${maxDispo} place(s) standard disponible(s) pour cette séance.`); return; }
    if (nbPmr > maxPmr) { setError(`Seulement ${maxPmr} place(s) PMR disponible(s).`); return; }
    setError("");

    if (!selectedSeance) {
      setError("Veuillez sélectionner une séance.");
      return;
    }

    // Sauvegarde dans sessionStorage avec la bonne séance
    sessionStorage.setItem("reservation", JSON.stringify({
      spectacle_id: show.id,
      seance_id: selectedSeance.id,
      titre: show.titre,
      date_heure: selectedSeance.date_heure,
      lieu: show.lieu,
      nb_adultes: nbAdultes,
      nb_reduits: nbReduits,
      nb_pmr: nbPmr,
      prix_adulte: prix.adulte,
      prix_reduit: prix.reduit,
      prix_pmr: prix.pmr,
      montant_total: total,
    }));
    router.push("/panier");
  }

  return (
    <div style={{...S.page, overflowX: "hidden", width: "100%", boxSizing: "border-box" }}>
      {/* En-tête */}
      <div style={S.header}>
        <div style={S.headerInner}>
          <Link href={`/spectacles/${show.id}?seance=${selectedSeanceId}`} style={S.back}>← Retour au spectacle</Link>
          <h1 style={S.title}>Réserver — {show.titre}</h1>
          {selectedSeance && (
            <p style={S.date}>📅 {formatDate(selectedSeance.date_heure)}{show.lieu ? ` · 📍 ${show.lieu}` : ""}</p>
          )}
        </div>
      </div>

      <div style={S.container}>
        <form onSubmit={handleSubmit} style={S.grid} className="spectacle-grid">
          {/* Sélection places & Séance */}
          <div style={S.left}>
            {seances.length > 1 && (
              <div style={{ marginBottom: 28, background: "#fff", padding: "16px 20px", borderRadius: 10, border: "1px solid #e5e7eb" }}>
                <label style={{ display: "block", fontSize: 14, fontWeight: 700, marginBottom: 8, color: "#1f2328" }}>
                  Sélectionnez la séance :
                </label>
                <select
                  value={selectedSeanceId || ""}
                  onChange={(e) => setSelectedSeanceId(e.target.value)}
                  style={{ width: "100%", padding: "10px 12px", borderRadius: 8, border: "1px solid #d1d5db", fontSize: 14, background: "#fff" }}
                >
                  {seances.map((se) => (
                    <option key={se.id} value={se.id}>
                      {formatDate(se.date_heure)}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <h2 style={S.sectionTitle}>Choisissez vos places</h2>
            <p style={S.hint}>Le placement exact vous sera communiqué après paiement.</p>

            {error && <div className="alert alert-error">{error}</div>}

            <TarifRow
              label="Adulte"
              price={prix.adulte}
              value={nbAdultes}
              max={maxDispo - nbReduits}
              onChange={setNbAdultes}
              badge="badge-blue"
            />
            <TarifRow
              label="Tarif réduit"
              sublabel="Étudiant, demandeur d'emploi"
              price={prix.reduit}
              value={nbReduits}
              max={maxDispo - nbAdultes}
              onChange={setNbReduits}
              badge="badge-purple"
            />
            <TarifRow
              label="PMR"
              sublabel="Personne à mobilité réduite"
              price={prix.pmr}
              value={nbPmr}
              max={maxPmr}
              onChange={setNbPmr}
              badge="badge-orange"
            />

            {/* Compteur de places restantes : réservé aux administrateurs */}
            {estAdmin && (
              <div style={S.dispo}>
                <span>Places disponibles pour cette séance (standard + PMR) :</span>
                <strong style={{ color: totalLibres > 10 ? "#16a34a" : "#d97706" }}>{totalLibres ?? "—"}</strong>
              </div>
            )}
          </div>

          {/* Récapitulatif */}
          <div style={S.right}>
            <div style={S.recap}>
              <h3 style={S.recapTitle}>Récapitulatif</h3>

              {nbAdultes > 0 && (
                <div style={S.recapLine}>
                  <span>{nbAdultes} × Adulte</span>
                  <span>{(nbAdultes * prix.adulte).toFixed(2)} €</span>
                </div>
              )}
              {nbReduits > 0 && (
                <div style={S.recapLine}>
                  <span>{nbReduits} × Réduit</span>
                  <span>{(nbReduits * prix.reduit).toFixed(2)} €</span>
                </div>
              )}
              {nbPmr > 0 && (
                <div style={S.recapLine}>
                  <span>{nbPmr} × PMR</span>
                  <span>{(nbPmr * prix.pmr).toFixed(2)} €</span>
                </div>
              )}

              {totalPlaces === 0 && (
                <p style={{ color: "#9ca3af", fontSize: 13, textAlign: "center", padding: "12px 0" }}>
                  Aucune place sélectionnée
                </p>
              )}

              <div style={S.totalLine}>
                <span>Total</span>
                <strong style={{ fontSize: 22 }}>{total.toFixed(2)} €</strong>
              </div>

              <button
                type="submit"
                className="btn btn-primary"
                style={{ width: "100%", marginTop: 16, padding: "12px 0", fontSize: 15, justifyContent: "center", boxSizing: "border-box" }}
                disabled={totalPlaces === 0}
              >
                Valider mon panier →
              </button>
            </div>

            <div style={S.infoCard}>
              <p>🔒 Paiement sécurisé Stripe</p>
              <p>📧 Billets reçus par email</p>
              <p>🎟 QR code unique par billet</p>
              <p>⏱ Places bloquées 10 min pendant le paiement</p>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}

export default function ReservationPage() {
  return (
    <Suspense fallback={<div style={{ display: "flex", alignItems: "center", justifyContent: "center", minHeight: "300px" }}>Chargement…</div>}>
      <ReservationContent />
    </Suspense>
  );
}

// ─── Composant ligne tarif ────────────────────────────────────
function TarifRow({ label, sublabel, price, value, max, onChange, badge }) {
  return (
    <div style={T.row}>
      <div style={T.info}>
        <span className={`badge ${badge}`} style={{ marginBottom: 4 }}>{label}</span>
        {sublabel && <span style={T.sub}>{sublabel}</span>}
        <span style={T.price}>{price.toFixed(2)} € / place</span>
      </div>
      <div style={T.ctrl}>
        <button type="button" style={T.btn} onClick={() => onChange(Math.max(0, value - 1))} disabled={value === 0}>−</button>
        <span style={T.count}>{value}</span>
        <button type="button" style={T.btn} onClick={() => onChange(Math.min(max, value + 1))} disabled={value >= max}>+</button>
      </div>
    </div>
  );
}

const T = {
  row: { display: "flex", justifyContent: "space-between", alignItems: "center", padding: "16px 0", borderBottom: "1px solid #f3f4f6" },
  info: { display: "flex", flexDirection: "column", gap: 2 },
  sub: { fontSize: 12, color: "#9ca3af" },
  price: { fontSize: 14, fontWeight: 600, color: "#1f2328" },
  ctrl: { display: "flex", alignItems: "center", gap: 14 },
  btn: { width: 34, height: 34, borderRadius: "50%", border: "1px solid #d1d5db", background: "#fff", fontSize: 18, fontWeight: 700, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", transition: "background .15s" },
  count: { fontSize: 18, fontWeight: 700, minWidth: 24, textAlign: "center" },
};

const S = {
  page: {},
  center: { display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", minHeight: 300, padding: 24 },
  header: { background: "#1f2328", padding: "40px 0 32px", boxSizing: "border-box" },
  headerInner: { maxWidth: 1100, margin: "0 auto", padding: "0 24px", boxSizing: "border-box" },
  back: { fontSize: 13, color: "rgba(255,255,255,.6)", textDecoration: "none", display: "inline-block", marginBottom: 14 },
  title: { fontSize: "clamp(24px, 5vw, 32px)", fontWeight: 800, color: "#fff", marginBottom: 8, wordBreak: "break-word", overflowWrap: "break-word" },
  date: { fontSize: 14, color: "rgba(255,255,255,.65)" },
  container: { maxWidth: 1100, margin: "0 auto", padding: "48px 24px 72px", boxSizing: "border-box" },
  grid: { display: "grid", gridTemplateColumns: "1fr 320px", gap: 40, alignItems: "start", boxSizing: "border-box" },
  left: {},
  sectionTitle: { fontSize: 20, fontWeight: 700, marginBottom: 6 },
  hint: { fontSize: 13, color: "#57606a", marginBottom: 20 },
  dispo: { display: "flex", justifyContent: "space-between", marginTop: 20, fontSize: 13, color: "#57606a", padding: "12px 0", borderTop: "1px solid #e5e7eb" },
  right: { display: "flex", flexDirection: "column", gap: 14, position: "sticky", top: 80 },
  recap: { background: "#fff", border: "1px solid #e5e7eb", borderRadius: 10, padding: 20 },
  recapTitle: { fontSize: 16, fontWeight: 700, marginBottom: 16, boxSizing: "border-box" },
  recapLine: { display: "flex", justifyContent: "space-between", fontSize: 14, padding: "7px 0", borderBottom: "1px solid #f3f4f6" },
  totalLine: { display: "flex", justifyContent: "space-between", alignItems: "center", padding: "14px 0 0", borderTop: "2px solid #1f2328", marginTop: 8, fontSize: 16, fontWeight: 700 },
  infoCard: { background: "#f7f8fa", border: "1px solid #e5e7eb", borderRadius: 8, padding: "14px 16px", display: "flex", flexDirection: "column", gap: 6, fontSize: 12, color: "#57606a", boxSizing: "border-box" },
};