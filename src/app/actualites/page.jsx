"use client";
import { useState, useEffect } from "react";
import Link from "next/link";

const DEFAULT_IMAGE = "https://images.unsplash.com/photo-1514306191717-452ec28c7814?q=80&w=1169&auto=format&fit=crop";

export default function ActualitesPage() {
  const [news, setNews] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/actualites")
      .then((r) => r.json())
      .then((data) => {
        if (Array.isArray(data)) setNews(data);
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, []);

  function getPlainText(html) {
    if (!html) return "";
    return html
        .replace(/<[^>]*>/g, " ")
        .replace(/&nbsp;/g, " ")
        .replace(/\s+/g, " ")
        .trim();
  }

  return (
    <main style={S.container}>
      <header style={S.header}>
        <h1 style={S.title}>Actualités</h1>
        <p style={S.subtitle}>Toutes les dernières nouvelles et annonces de l'association.</p>
      </header>

      {loading ? (
        <p style={{ textAlign: "center", color: "#57606a" }}>Chargement des actualités...</p>
      ) : news.length === 0 ? (
        <p style={{ textAlign: "center", color: "#57606a" }}>Aucune actualité publiée pour le moment.</p>
      ) : (
        <div style={S.grid}>
          {news.map((a) => {
            const hasImage = Boolean(a.image_url);

            return (
                <Link key={a.id} href={`/actualites/${a.id}`} style={S.card}>
                {hasImage && (
                    <img src={a.image_url} alt={a.titre} style={S.img} />
                )}
                <div style={S.body}>
                    <p style={S.date}>
                    {new Date(a.publie_le).toLocaleDateString("fr-FR", {
                        day: "numeric", month: "long", year: "numeric",
                    })}
                    </p>
                    <h2 style={S.cardTitle}>{a.titre}</h2>
                    <p
                    style={{
                        ...S.excerpt,
                        WebkitLineClamp: hasImage ? 3 : 11,
                    }}
                    >
                    {getPlainText(a.contenu)}
                    </p>
                    <span style={S.readMore}>Lire l'article →</span>
                </div>
                </Link>
            );
          })}
        </div>
      )}
    </main>
  );
}

const S = {
  container: { maxWidth: 1100, margin: "0 auto", padding: "48px 24px" },
  header: { marginBottom: 36 },
  title: { fontSize: 32, fontWeight: 800, color: "#1f2328", marginBottom: 8 },
  subtitle: { fontSize: 15, color: "#57606a" },
  grid: { display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(310px, 1fr))", gap: 24 },
  card: { background: "#fff", border: "1px solid #e5e7eb", borderRadius: 10, overflow: "hidden", textDecoration: "none", color: "inherit", display: "flex", flexDirection: "column", transition: "transform .2s, box-shadow .2s" },
  img: { width: "100%", height: 190, objectFit: "contain", background: "#f3f4f6", display: "block" },
  body: { padding: "18px 20px", display: "flex", flexDirection: "column", flex: 1 },
  date: { fontSize: 11, textTransform: "uppercase", letterSpacing: ".06em", color: "#57606a", marginBottom: 6 },
  cardTitle: { fontSize: 18, fontWeight: 700, color: "#1f2328", marginBottom: 10 },
  excerpt: { fontSize: 14, color: "#57606a", lineHeight: 1.6, marginBottom: 14, display: "-webkit-box", WebkitBoxOrient: "vertical", overflow: "hidden", },
  readMore: { fontSize: 13, fontWeight: 600, color: "#3b82d4", marginTop: "auto" },
};