"use client";
export const runtime = "nodejs";
import { useState, useEffect, useCallback } from "react";
import Link from "next/link";

// ─── Données de démo affichées tant que la BDD est vide ───
const DEFAULT_IMAGE = "https://images.unsplash.com/photo-1514306191717-452ec28c7814?q=80&w=1169&auto=format&fit=crop&ixlib=rb-4.1.0&ixid=M3wxMjA3fDB8MHxwaG90by1wYWdlfHx8fGVufDB8fHx8fA%3D%3D";

function getExcerpt(html, maxLength = 150) {
  if (!html) return "";
  const plainText = html
    .replace(/<[^>]*>/g, " ")   // Supprime les balises HTML
    .replace(/&nbsp;/g, " ")    // Remplace les espaces insécables
    .replace(/\s+/g, " ")       // Nettoie les espaces multiples
    .trim();
  return plainText.length > maxLength
    ? plainText.slice(0, maxLength) + "…"
    : plainText;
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

// Calcule si toutes les séances d'un spectacle sont passées
function isAllPast(show) {
  const seances = show.seances || [];
  if (seances.length === 0) {
    return show.date_heure ? new Date(show.date_heure) < new Date() : false;
  }
  return seances.every((se) => new Date(se.date_heure) < new Date());
}

// Retourne la prochaine date de séance future, ou la dernière passée
function getDisplayDate(show) {
  const seances = show.seances || [];
  const now = new Date();
  const future = seances.filter((se) => new Date(se.date_heure) > now).sort((a, b) => new Date(a.date_heure) - new Date(b.date_heure));
  if (future.length > 0) return future[0].date_heure;
  if (seances.length > 0) return seances[seances.length - 1].date_heure;
  return show.date_heure;
}

// Trier : spectacles avec séance future d'abord (par date croissante), puis spectacles passés
function sortShows(shows) {
  const now = new Date();
  const active = shows.filter((s) => !isAllPast(s)).sort((a, b) => {
    const da = getDisplayDate(a);
    const db = getDisplayDate(b);
    return new Date(da) - new Date(db);
  });
  const past = shows.filter((s) => isAllPast(s)).sort((a, b) => {
    const da = getDisplayDate(a);
    const db = getDisplayDate(b);
    return new Date(db) - new Date(da); // plus récent en premier parmi les passés
  });
  return [...active, ...past];
}

// Fonction globale pour filtrer les spectacles des 45 prochains jours
const obtenirSpectaclesBientot = (listeDeShows) => {
  if (!listeDeShows || !Array.isArray(listeDeShows)) return [];
  
  const aujourdhui = new Date();
  const dans45Jours = new Date();
  dans45Jours.setDate(aujourdhui.getDate() + 45);

  return listeDeShows.filter((s) => {
    const dateSpectacle = new Date(s.prochaine_seance);

    return dateSpectacle >= aujourdhui && dateSpectacle <= dans45Jours;
  });
};


// ─── Carousel ───────────────────────────────────────────────
function Carousel({ shows }) {
  const [current, setCurrent] = useState(0);
  const [hover, setHover] = useState(null);

  const spectaclesBientot = obtenirSpectaclesBientot(shows);
  const next = useCallback(() => setCurrent((c) => (c + 1) % spectaclesBientot.length), [spectaclesBientot.length]);
  const prev = () => setCurrent((c) => (c - 1 + spectaclesBientot.length) % spectaclesBientot.length);

  // Réinitialise l'index si spectaclesBientot change (après chargement BDD)
  useEffect(() => { setCurrent(0); }, [spectaclesBientot.length]);

  useEffect(() => {
    if (spectaclesBientot.length === 0) return;
    const t = setInterval(next, 5000);
    return () => clearInterval(t);
  }, [next, spectaclesBientot.length]);

  if (!spectaclesBientot || spectaclesBientot.length === 0) return null;

  const show = spectaclesBientot[current];
  const past = isAllPast(show);
  const displayDate = getDisplayDate(show);
  if (spectaclesBientot.length > 0) {
    return (
      <div style={C.wrap}>
        {spectaclesBientot.map((s, i) => (
          <img
            key={s.id}
            src={s.image_url || DEFAULT_IMAGE}
            alt={s.titre}
            // Si l'image ne charge pas (erreur 404), on affiche l'image par défaut
            onError={(e) => { e.target.onerror = null; e.target.src = DEFAULT_IMAGE; }}
            style={{
              ...C.img,
              opacity: i === current ? 1 : 0,
              filter: isAllPast(s) ? "grayscale(80%) brightness(0.6)" : "none",
            }}
          />
        ))}
        <div style={C.overlay} />

        <Link href={`/spectacles/${show.id}`} style={C.content}>
          {past && (
            <span style={C.pastBanner}>Spectacle terminé</span>
          )}
          <span style={C.tag}>{show.tag}</span>
          <h1 style={{ ...C.title, color: past ? "rgba(255,255,255,.5)" : "#fff" }}>{show.titre}</h1>
          <p style={C.date}>📅 {formatDate(displayDate)}</p>
          <p style={C.desc}>{show.shortDesc || (show.synopsis ? show.synopsis.slice(0, 120) + "…" : "")}</p>
          {!past && (
            <span className="btn btn-primary" style={{ marginTop: 20, width: "fit-content" }}>
              Voir le spectacle →
            </span>
          )}
          {past && (
            <span style={C.pastCta}>
              Voir les détails
            </span>
          )}
        </Link>

        <button
          style={{ ...C.arrow, left: 20, background: hover === "l" ? "rgba(255,255,255,.3)" : "rgba(255,255,255,.12)" }}
          onClick={prev}
          onMouseEnter={() => setHover("l")}
          onMouseLeave={() => setHover(null)}
          aria-label="Précédent"
        >‹</button>
        <button
          style={{ ...C.arrow, right: 20, background: hover === "r" ? "rgba(255,255,255,.3)" : "rgba(255,255,255,.12)" }}
          onClick={next}
          onMouseEnter={() => setHover("r")}
          onMouseLeave={() => setHover(null)}
          aria-label="Suivant"
        >›</button>

        <div style={C.dots}>
          {spectaclesBientot.map((s, i) => (
            <button key={i} style={C.dot(i === current, isAllPast(s))} onClick={() => setCurrent(i)} aria-label={`Slide ${i + 1}`} />
          ))}
        </div>
      </div>
    );
  }
  else {
    return "";
  }
}

const C = {
  wrap: { position: "relative", width: "100%", height: 540, overflow: "hidden", background: "#000" },
  img: { position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "contain", transition: "opacity .6s" },
  overlay: { position: "absolute", inset: 0, background: "linear-gradient(to top, rgba(0,0,0,.78) 0%, rgba(0,0,0,.1) 55%, transparent 100%)", pointerEvents: "none" },
  content: { position: "absolute", bottom: 64, left: 60, right: 60, textDecoration: "none", display: "flex", flexDirection: "column" },
  pastBanner: { display: "inline-block", background: "rgba(107,114,128,.7)", color: "#e5e7eb", fontSize: 11, fontWeight: 700, letterSpacing: ".06em", textTransform: "uppercase", padding: "3px 10px", borderRadius: 3, marginBottom: 8, width: "fit-content" },
  tag: { display: "inline-block", background: "#fff", color: "#111", fontSize: 11, fontWeight: 700, letterSpacing: ".08em", textTransform: "uppercase", padding: "3px 10px", borderRadius: 3, marginBottom: 12, width: "fit-content" },
  title: { fontSize: 44, fontWeight: 900, lineHeight: 1.1, marginBottom: 12, textShadow: "0 2px 10px rgba(0,0,0,.4)", transition: "color .3s" },
  date: { fontSize: 15, color: "rgba(255,255,255,.8)", marginBottom: 8 },
  desc: { fontSize: 15, color: "rgba(255,255,255,.65)", maxWidth: 560, lineHeight: 1.55 },
  pastCta: { marginTop: 20, width: "fit-content", padding: "8px 20px", borderRadius: 6, border: "1px solid rgba(255,255,255,.3)", color: "rgba(255,255,255,.5)", fontSize: 14, fontWeight: 600 },
  arrow: { position: "absolute", top: "50%", transform: "translateY(-50%)", border: "1px solid rgba(255,255,255,.25)", borderRadius: "50%", width: 46, height: 46, color: "#fff", fontSize: 24, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", transition: "background .2s", zIndex: 10 },
  dots: { position: "absolute", bottom: 22, left: "50%", transform: "translateX(-50%)", display: "flex", gap: 8 },
  dot: (active, past) => ({
    width: active ? 24 : 8, height: 8, borderRadius: 4,
    background: active ? (past ? "rgba(255,255,255,.35)" : "#fff") : "rgba(255,255,255,.25)",
    border: "none", cursor: "pointer", padding: 0, transition: "all .3s",
  }),
};

// ─── ShowCard ────────────────────────────────────────────────
function ShowCard({ show }) {
  const [hov, setHov] = useState(false);
  const past = isAllPast(show);
  const displayDate = getDisplayDate(show);

  return (
    <div
      style={{
        ...SC.card,
        boxShadow: hov && !past ? "0 8px 28px rgba(0,0,0,.1)" : "none",
        transform: hov && !past ? "translateY(-4px)" : "none",
        opacity: past ? 0.6 : 1,
        filter: past ? "grayscale(60%)" : "none",
      }}
      onMouseEnter={() => setHov(true)}
      onMouseLeave={() => setHov(false)}
    >
      <div style={{ position: "relative" }}>
        <img 
          src={show.image_url || DEFAULT_IMAGE} 
          alt={show.titre} 
          style={SC.img} 
          onError={(e) => { e.target.onerror = null; e.target.src = DEFAULT_IMAGE; }}
        />
        {past && (
          <div style={SC.pastOverlay}>
            <span style={SC.pastLabel}>Terminé</span>
          </div>
        )}
      </div>
      <div style={SC.body}>
        <span className="badge badge-purple" style={{ marginBottom: 8 }}>{show.tag}</span>
        <h3 style={SC.title}>{show.titre}</h3>
        <p style={SC.date}>📅 {formatDate(displayDate)}</p>
        {show.lieu && <p style={SC.lieu}>📍 {show.lieu}</p>}
        <div style={{ display: "flex", gap: 8, marginTop: 14 }}>
          <Link href={`/spectacles/${show.id}`} className="btn btn-secondary" style={{ flex: 1, fontSize: 12 }}>
            Détails
          </Link>
          {!past ? (
            <Link href={`/reservation/${show.id}`} className="btn btn-primary" style={{ flex: 1, fontSize: 12 }}>
              Réserver
            </Link>
          ) : (
            <span style={SC.closedBtn}>Non réservable</span>
          )}
        </div>
      </div>
    </div>
  );
}

const SC = {
  card: { background: "#fff", border: "1px solid #e5e7eb", borderRadius: 10, overflow: "hidden", transition: "box-shadow .2s, transform .2s, opacity .2s", display: "flex", flexDirection: "column" },
  img: { width: "100%", height: 190, objectFit: "contain", background: "#f3f4f6", display: "block" },
  pastOverlay: { position: "absolute", inset: 0, background: "rgba(0,0,0,.35)", display: "flex", alignItems: "center", justifyContent: "center" },
  pastLabel: { background: "rgba(0,0,0,.6)", color: "#e5e7eb", fontSize: 12, fontWeight: 700, letterSpacing: ".06em", textTransform: "uppercase", padding: "5px 14px", borderRadius: 4 },
  body: { padding: "14px 16px 18px", display: "flex", flexDirection: "column", flex: 1 },
  title: { fontSize: 17, fontWeight: 700, marginBottom: 6, color: "#1f2328" },
  date: { fontSize: 12, color: "#57606a", marginBottom: 2 },
  lieu: { fontSize: 12, color: "#57606a" },
  closedBtn: { flex: 1, fontSize: 12, display: "flex", alignItems: "center", justifyContent: "center", background: "#f3f4f6", color: "#9ca3af", borderRadius: 6, border: "1px solid #e5e7eb", fontWeight: 600, cursor: "default" },
};

// ─── Page principale ─────────────────────────────────────────
export default function HomePage() {
  const [shows, setShows] = useState([]);
  const [news, setNews] = useState([]);
  const [loadingShows, setLoadingShows] = useState(true);
  useEffect(() => {
    fetch("/api/spectacles")
      .then((r) => r.json())
      .then((data) => {
        if (Array.isArray(data) && data.length > 0) {
          setShows(sortShows(data));
        }
        setLoadingShows(false);
      })
      .catch(() => {
        setLoadingShows(false); // On stoppe le chargement même en cas d'erreur
      });
    fetch("/api/actualites?limit=3")
      .then((r) => r.json())
      .then((data) => { if (Array.isArray(data) && data.length > 0) setNews(data); })
      .catch(() => {});
  }, []);

  const spectaclesBientot = obtenirSpectaclesBientot(shows);

  return (
    <>
      {loadingShows ? (
        <div style={{ height: 540, display: "flex", alignItems: "center", justifyContent: "center", background: "#000", color: "#fff" }}>
          <p>Chargement des spectacles...</p>
        </div>
      ) : shows.length === 0 ? (
        // Message affiché si aucun spectacle n'est présent en BDD
        <div style={{ height: 400, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", background: "#111", color: "#fff", padding: 20, textAlign: "center" }}>
          <h2 style={{ fontSize: 28, fontWeight: 800, marginBottom: 12 }}>Aucun spectacle n'est actuellement prévu</h2>
          <p style={{ fontSize: 16, color: "rgba(255,255,255,.7)" }}>Mais nous revenons bientôt avec de nouvelles représentations.</p>
        </div>
      ) : (
        <>
          {/* Carrousel — le 1er spectacle est le plus proche dans le futur */}
          <Carousel shows={shows} />

          {/* Prochains spectacles */}
          {spectaclesBientot.length > 0 ? (
            <section style={P.section}>
              <div style={P.secHead}>
                <div>
                  <h2 style={P.secTitle}>Prochains spectacles</h2>
                  <p style={P.secSub}>Réservez vos places en ligne, paiement sécurisé</p>
                </div>
                <Link href="/spectacles" style={P.seeAll}>Voir tout →</Link>
              </div>
              <div style={P.grid}>
                {spectaclesBientot.map((s) => (
                  <ShowCard key={s.id} show={s} />
                ))}
              </div>
            </section>
          ) : (
            <section style={P.section}>
              <p className="texte-info" style={{ textAlign: 'center', margin: '40px 0' }}>
                Aucun événement n'est programmé dans les 30 prochains jours. 
                Consultez notre programmation complète dans l'onglet{' '}
                <Link href="/spectacles" style={{ fontWeight: 'bold', textDecoration: 'underline' }}>
                  Spectacles
                </Link>.
              </p>
            </section>
          )}
        </>
      )}


      {/* Actualités */}
      <section style={{ ...P.section, borderTop: "1px solid #e5e7eb", background: "#f7f8fa" }}>
        <div style={P.secHead}>
          <div>
            <h2 style={P.secTitle}>Actualités</h2>
            <p style={P.secSub}>Les dernières nouvelles de l'association</p>
          </div>
          <Link href="/actualites" style={P.seeAll}>Toutes les actualités →</Link>
        </div>
        <div style={P.newsGrid}>
          {news.slice(0, 3).map((a) => (
            <Link key={a.id} href={`/actualites/${a.id}`} style={{ ...P.newsCard, textDecoration: "none", color: "inherit", display: "block" }}>
              <p style={P.newsDate}>{new Date(a.publie_le).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" })}</p>
              <h3 style={P.newsTitle}>{a.titre}</h3>
              <p style={P.newsExcerpt}>{getExcerpt(a.contenu, 150)}</p>
              <span style={{ display: "inline-block", marginTop: 10, fontSize: 12, fontWeight: 600, color: "#3b82d4" }}>
                Lire la suite →
              </span>
            </Link>
          ))}
        </div>
      </section>

      {/* CTA */}
      <section style={P.cta}>
        <h2 style={{ fontSize: 28, fontWeight: 800, color: "#fff", marginBottom: 10 }}>
          Une question sur nos spectacles ?
        </h2>
        <p style={{ color: "rgba(255,255,255,.7)", marginBottom: 24, fontSize: 15 }}>
          Notre équipe est disponible pour vous aider à choisir votre soirée.
        </p>
        <Link href="/contact" className="btn" style={{ background: "#fff", color: "#111", fontWeight: 700 }}>
          Nous contacter
        </Link>
      </section>
    </>
  );
}

const P = {
  section: { maxWidth: 1100, margin: "0 auto", padding: "60px 24px" },
  secHead: { display: "flex", alignItems: "flex-end", justifyContent: "space-between", marginBottom: 28, flexWrap: "wrap", gap: 12 },
  secTitle: { fontSize: 24, fontWeight: 700 },
  secSub: { fontSize: 13, color: "#57606a", marginTop: 3 },
  seeAll: { fontSize: 13, fontWeight: 600, color: "#3b82d4", textDecoration: "none" },
  grid: { display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(250px, 1fr))", gap: 20 },
  newsGrid: { display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(300px, 1fr))", gap: 18 },
  newsCard: { background: "#fff", border: "1px solid #e5e7eb", borderRadius: 8, padding: "20px 22px" },
  newsDate: { fontSize: 11, textTransform: "uppercase", letterSpacing: ".06em", color: "#57606a", marginBottom: 6 },
  newsTitle: { fontSize: 15, fontWeight: 700, marginBottom: 8 },
  newsExcerpt: { fontSize: 13, color: "#57606a", lineHeight: 1.6 },
  cta: { background: "#1f2328", padding: "72px 24px", textAlign: "center" },
};
