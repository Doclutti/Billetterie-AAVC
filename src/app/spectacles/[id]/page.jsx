"use client";
import { useEffect, useState, Suspense } from "react";
import { useParams, useSearchParams } from "next/navigation";
import Link from "next/link";
import { useEstAdmin } from "@/lib/useEstAdmin";
import ImageCarousel from "@/components/ImageCarousel";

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

function formatDateShort(iso) {
  return new Date(iso).toLocaleDateString("fr-FR", { 
      day: "numeric", 
      month: "long", 
      year: "numeric",
      hour: "2-digit", 
      minute: "2-digit",
      timeZone: "Europe/Paris", // Force l'heure française
    });
}

function SpectacleContent() {
  const { id } = useParams();
  const searchParams = useSearchParams();
  const seanceIdParam = searchParams.get("seance");

  const [show, setShow] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const estAdmin = useEstAdmin();

  useEffect(() => {
    fetch(`/api/spectacles/${id}`)
      .then((r) => r.json())
      .then((data) => {
        if (data.error) setError(data.error);
        else setShow(data);
      })
      .catch(() => setError("Impossible de charger le spectacle."))
      .finally(() => setLoading(false));
  }, [id]);

  if (loading) return <div style={S.center}>Chargement…</div>;
  if (error)   return (
    <div style={S.center}>
      <p style={{ color: "#dc2626" }}>{error}</p>
      <Link href="/" className="btn btn-secondary" style={{ marginTop: 12 }}>← Retour à l'accueil</Link>
    </div>
  );

  const seances = show.seances || [];
  const now = new Date();
  const futureSeances = seances.filter((se) => new Date(se.date_heure) > now);
  const pastSeances   = seances.filter((se) => new Date(se.date_heure) <= now);
  const allPast       = seances.length > 0 && futureSeances.length === 0;

  // 1. Récupérer la séance ciblée par l'URL (ou par défaut la première future / disponible)
  const selectedSeance = seances.find((se) => String(se.id) === String(seanceIdParam))
    || futureSeances[0]
    || seances[0];

  // 2. Date d'affichage dans le hero = date de la séance sélectionnée
  const heroDate = selectedSeance ? selectedSeance.date_heure : show.date_heure;

  // 3. Nombre de places libres spécifique à cette séance (salle du spectacle)
  const placesLibres = selectedSeance?.libres != null
    ? selectedSeance.libres + (selectedSeance.libres_pmr ?? 0)
    : undefined;

  // Carrousel sous le titre : toutes les images (repli sur l'ancienne image unique)
  const images = Array.isArray(show.images) && show.images.length > 0
    ? show.images
    : (show.image_url ? [show.image_url] : []);
  const aCarrousel = images.length > 0;

  return (
    <div style={{ overflowX: "hidden", width: "100%" }}>
      {/* Hero : avec un carrousel, le bandeau ne répète pas la première image */}
      <div style={aCarrousel ? { ...S.hero, ...S.heroSansImage } : S.hero}>
        <div style={S.heroOverlay} />
        <div style={S.heroContent}>
          <span className="badge badge-purple" style={{ marginBottom: 12 }}>{show.tag}</span>
          {allPast && (
            <span style={S.pastBanner}>Spectacle terminé — toutes les séances sont passées</span>
          )}
          <h1 style={S.heroTitle}>{show.titre}</h1>
          {heroDate && <p style={S.heroDate}>📅 {formatDate(heroDate)}</p>}
          {show.lieu && <p style={S.heroMeta}>📍 {show.lieu}</p>}
          {show.duree_minutes && <p style={S.heroMeta}>⏱ {show.duree_minutes} min</p>}
        </div>
      </div>

      {/* Carrousel : sous le titre, avant le texte */}
      {aCarrousel && (
        <div style={S.carrouselWrap}>
          <ImageCarousel images={images} alt={show.titre} height="clamp(240px, 52vw, 480px)" />
        </div>
      )}

      {/* Contenu */}
      <div style={aCarrousel ? { ...S.container, paddingTop: 32 } : S.container}>
        <div style={S.grid} className="spectacle-grid">
          {/* Infos principales */}
          <div style={S.main}>
            <h2 style={S.sectionTitle}>Synopsis</h2>
            <p style={S.synopsis}>{show.synopsis || "Aucun synopsis disponible pour l'instant."}</p>

            {show.distribution && (
              <>
                <h2 style={{ ...S.sectionTitle, marginTop: 32 }}>Distribution</h2>
                <p style={S.synopsis}>{show.distribution}</p>
              </>
            )}

            {/* Liste de toutes les séances */}
            {seances.length > 1 && (
              <div style={{ marginTop: 36 }}>
                <h2 style={S.sectionTitle}>Toutes les séances</h2>
                <div style={S.seancesList}>
                  {seances.map((se) => {
                    const past = new Date(se.date_heure) <= now;
                    const isSelected = String(se.id) === String(selectedSeance?.id);
                    return (
                      <div key={se.id} style={{ ...S.seanceItem, opacity: past ? 0.5 : 1, borderColor: isSelected ? "#7c5cd8" : "#e5e7eb" }}>
                        <div>
                          <span style={S.seanceDate}>{formatDateShort(se.date_heure)}</span>
                          {past && <span style={S.seancePastTag}>Passée</span>}
                          {isSelected && !past && <span style={{ ...S.seancePastTag, background: "#7c5cd8", color: "#fff" }}>Sélectionnée</span>}
                        </div>
                        {!past ? (
                          <Link
                            href={`/reservation/${show.id}?seance=${se.id}`}
                            className="btn btn-primary"
                            style={{ padding: "6px 16px", fontSize: 13 }}
                          >
                            Réserver →
                          </Link>
                        ) : (
                          <span style={S.seanceClosedTag}>Fermé</span>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Sidebar réservation */}
          <div style={S.sidebar}>
            <div style={S.card}>
              <h3 style={S.cardTitle}>Tarifs</h3>
              <div style={S.tarifs}>
                <div style={S.tarif}><span>Adulte</span><strong>{parseFloat(show.prix_adulte).toFixed(2)} €</strong></div>
                <div style={S.tarif}><span>Réduit</span><strong>{parseFloat(show.prix_reduit).toFixed(2)} €</strong></div>
                <div style={S.tarif}><span>PMR</span><strong>{parseFloat(show.prix_pmr).toFixed(2)} €</strong></div>
              </div>

              {/* Compteur de places restantes : réservé aux administrateurs */}
              {estAdmin && (
                <div style={S.places}>
                  <span>Places disponibles (standard + PMR) :</span>
                  <strong style={{ color: placesLibres > 10 ? "#16a34a" : "#d97706" }}>
                    {placesLibres ?? "—"}
                  </strong>
                </div>
              )}

              {allPast ? (
                <div style={S.closedBox}>
                  <p style={{ margin: 0, fontWeight: 600, color: "#6b7280" }}>
                    Ce spectacle n'est plus réservable.
                  </p>
                  <p style={{ margin: "6px 0 0", fontSize: 12, color: "#9ca3af" }}>
                    Toutes les séances sont terminées.
                  </p>
                </div>
              ) : (
                <>
                  {/* Bouton de réservation principal transmettant bien la séance sélectionnée */}
                  <Link
                    href={`/reservation/${show.id}${selectedSeance ? `?seance=${selectedSeance.id}` : ""}`}
                    className="btn btn-primary"
                    style={{ width: "100%", marginTop: 16, justifyContent: "center", boxSizing: "border-box" }}
                  >
                    Réserver mes places →
                  </Link>

                  {seances.length > 1 && (
                    <div style={{ marginTop: 16 }}>
                      <p style={{ fontSize: 13, color: "#57606a", marginBottom: 10, fontWeight: 500 }}>
                        Changer de séance :
                      </p>
                      {futureSeances.map((se) => (
                        <Link
                          key={se.id}
                          href={`/reservation/${show.id}?seance=${se.id}`}
                          className="btn btn-secondary"
                          style={{ width: "100%", marginBottom: 8, justifyContent: "center", fontSize: 13, boxSizing: "border-box" }}
                        >
                          📅 {formatDateShort(se.date_heure)}
                        </Link>
                      ))}
                    </div>
                  )}
                </>
              )}

              <Link href="/" className="btn btn-secondary" style={{ width: "100%", marginTop: 8, justifyContent: "center", boxSizing: "border-box" }}>
                ← Retour aux spectacles
              </Link>
            </div>

            <div style={S.infoCard}>
              <p>🔒 Paiement sécurisé par Stripe</p>
              <p>📧 Billets envoyés par email</p>
              <p>🎟 QR code unique par billet</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function SpectaclePage() {
  return (
    <Suspense fallback={<div style={{ display: "flex", alignItems: "center", justifyContent: "center", minHeight: "50vh" }}>Chargement…</div>}>
      <SpectacleContent />
    </Suspense>
  );
}

const S = {
  center: { display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", minHeight: 300, padding: 24 },
  hero: { position: "relative", height: 420, backgroundSize: "cover", backgroundPosition: "center" },
  heroSansImage: { height: 280, background: "linear-gradient(135deg, #1f2328 0%, #3b2a6b 100%)" },
  carrouselWrap: { maxWidth: 1100, margin: "0 auto", padding: "32px 24px 0", boxSizing: "border-box" },
  heroOverlay: { position: "absolute", inset: 0, background: "linear-gradient(to top, rgba(0,0,0,.78) 0%, rgba(0,0,0,.2) 60%, transparent 100%)" },
  heroContent: { position: "absolute", bottom: 48, left: 0, right: 0, maxWidth: 1100, margin: "0 auto", padding: "0 24px", boxSizing: "border-box" },
  heroTitle: { fontSize: "clamp(26px, 6vw, 40px)", fontWeight: 900, color: "#fff", lineHeight: 1.1, marginBottom: 10, textShadow: "0 2px 8px rgba(0,0,0,.4)", wordBreak: "break-word", overflowWrap: "break-word" },
  heroDate: { fontSize: 15, color: "rgba(255,255,255,.85)", marginBottom: 4 },
  heroMeta: { fontSize: 14, color: "rgba(255,255,255,.65)", marginBottom: 2 },
  pastBanner: { display: "inline-block", background: "rgba(107,114,128,.7)", color: "#fff", fontSize: 12, fontWeight: 600, padding: "4px 12px", borderRadius: 4, marginBottom: 10 },
  container: { maxWidth: 1100, margin: "0 auto", padding: "48px 24px 72px", boxSizing: "border-box" },
  grid: { display: "grid", gridTemplateColumns: "1fr 320px", gap: 40, alignItems: "start" },
  main: {},
  sectionTitle: { fontSize: 18, fontWeight: 700, marginBottom: 14, color: "#1f2328" },
  synopsis: { fontSize: 15, lineHeight: 1.75, color: "#374151" },
  seancesList: { display: "flex", flexDirection: "column", gap: 8 },
  seanceItem: { display: "flex", justifyContent: "space-between", alignItems: "center", background: "#f7f8fa", border: "1px solid #e5e7eb", borderRadius: 8, padding: "12px 16px" },
  seanceDate: { fontSize: 14, fontWeight: 500, color: "#1f2328" },
  seancePastTag: { display: "inline-block", marginLeft: 10, fontSize: 11, background: "#f3f4f6", color: "#9ca3af", padding: "2px 8px", borderRadius: 3, fontWeight: 600 },
  seanceClosedTag: { fontSize: 12, color: "#9ca3af", fontWeight: 600, padding: "6px 16px", border: "1px solid #e5e7eb", borderRadius: 6, background: "#f9fafb" },
  sidebar: { display: "flex", flexDirection: "column", gap: 14 },
  card: { background: "#fff", border: "1px solid #e5e7eb", borderRadius: 10, padding: 20 },
  cardTitle: { fontSize: 16, fontWeight: 700, marginBottom: 14 },
  tarifs: { display: "flex", flexDirection: "column", gap: 8, marginBottom: 14 },
  tarif: { display: "flex", justifyContent: "space-between", fontSize: 14, padding: "8px 0", borderBottom: "1px solid #f3f4f6" },
  places: { display: "flex", justifyContent: "space-between", fontSize: 13, padding: "10px 0", borderTop: "1px solid #e5e7eb" },
  closedBox: { background: "#f9fafb", border: "1px solid #e5e7eb", borderRadius: 8, padding: "14px 16px", marginTop: 12, textAlign: "center" },
  infoCard: { background: "#f7f8fa", border: "1px solid #e5e7eb", borderRadius: 8, padding: "14px 16px", display: "flex", flexDirection: "column", gap: 6, fontSize: 13, color: "#57606a" },
};