"use client";
import { useState, useEffect } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import "react-quill-new/dist/quill.snow.css";
import ImageCarousel from "@/components/ImageCarousel";

export default function ActualiteDetailPage() {
  const { id } = useParams();
  const [article, setArticle] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch(`/api/actualites/${id}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        setArticle(data);
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, [id]);

  if (loading) return <p style={{ textAlign: "center", padding: 60 }}>Chargement...</p>;
  if (!article) {
    return (
      <div style={{ textAlign: "center", padding: 60 }}>
        <h2>Actualité introuvable</h2>
        <Link href="/actualites" style={{ color: "#3b82d4", textDecoration: "underline" }}>
          Retour aux actualités
        </Link>
      </div>
    );
  }
  
  return (
    <article style={{ maxWidth: 800, margin: "0 auto", padding: "48px 24px" }}>
      <Link href="/actualites" style={{ fontSize: 13, color: "#3b82d4", textDecoration: "none", fontWeight: 600 }}>
        ← Retour aux actualités
      </Link>

      <p style={{ fontSize: 12, textTransform: "uppercase", color: "#57606a", marginTop: 20, marginBottom: 8 }}>
        Publié le {new Date(article.publie_le).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" })}
      </p>
      <h1 style={{ fontSize: 34, fontWeight: 800, color: "#1f2328", marginBottom: 24, lineHeight: 1.2 }}>
        {article.titre}
      </h1>

      <ImageCarousel
        images={Array.isArray(article.images) && article.images.length > 0 ? article.images : [article.image_url]}
        alt={article.titre}
        height="clamp(220px, 50vw, 420px)"
        style={{ marginBottom: 28 }}
      />

      <div
        className="ql-editor"
        style={{ padding: 0, fontSize: 16, lineHeight: 1.8, color: "#24292f" }}
        dangerouslySetInnerHTML={{ __html: article.contenu }}
      />
    </article>
  );
}