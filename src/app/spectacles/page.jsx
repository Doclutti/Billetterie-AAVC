"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { logError } from "@/lib/logger";

export default function SpectaclesPage() {
  const [spectacles, setSpectacles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const fallbackImage = "https://images.unsplash.com/photo-1514306191717-452ec28c7814?q=80&w=1169&auto=format&fit=crop&ixlib=rb-4.1.0&ixid=M3wxMjA3fDB8MHxwaG90by1wYWdlfHx8fGVufDB8fHx8fA%3D%3D";

  useEffect(() => {
    async function fetchSpectacles() {
      try {
        const res = await fetch("/api/spectacles");
        if (!res.ok) throw new Error("Impossible de récupérer les spectacles.");
        const data = await res.json();
        
        // // Affiche la structure exacte dans votre console F12 pour vérification

        const listeSpectacles = Array.isArray(data) ? data : data.spectacles || [];
        setSpectacles(listeSpectacles);
      } catch (err) {
        logError(err);
        setError("Une erreur est survenue lors du chargement.");
      } finally {
        setLoading(false);
      }
    }
    fetchSpectacles();
  }, []);

  if (loading) {
    return (
      <div style={{ display: "flex", justifyContent: "center", alignItems: "center", minHeight: "50vh" }}>
        <p style={{ fontWeight: "bold", fontFamily: "sans-serif" }}>Chargement des spectacles...</p>
      </div>
    );
  }

  return (
    <div style={{ maxWidth: "1280px", margin: "0 auto", padding: "40px 5%", fontFamily: "sans-serif" }}>
      
      {/* En-tête */}
      <div style={{ borderBottom: "1px solid #e5e7eb", paddingBottom: "24px", marginBottom: "40px" }}>
        <h1 style={{ fontSize: "32px", fontWeight: "bold", color: "#1a1a2e", margin: "0 0 8px 0" }}>
          Tous nos spectacles
        </h1>
        <p style={{ color: "#6b7280", margin: 0 }}>
          Réservez vos places en ligne, paiement sécurisé
        </p>
      </div>

      {error && <p style={{ color: "#dc2626", textAlign: "center" }}>{error}</p>}

      {spectacles.length === 0 ? (
        <p style={{ textAlign: "center", color: "#9ca3af", padding: "40px 0" }}>
          Aucun spectacle programmé pour le moment.
        </p>
      ) : (
        <div style={{ display: "flex", flexWrap: "wrap", gap: "32px", justifyContent: "flex-start" }}>
          {spectacles.map((spectacle) => {
            
            // 🔥 ALIGNEMENT SUR L'ACCUEIL : Test de toutes les variantes possibles de clés d'objets pour PostgreSQL
            const dateBrute = spectacle.prochaine_seance;
            let dateFormatee = "Date à venir";
            
            if (dateBrute) {
              const d = new Date(dateBrute);
              if (!isNaN(d.getTime())) {
                dateFormatee = d.toLocaleDateString("fr-FR", {
                  weekday: "long",
                  day: "numeric",
                  month: "long",
                  year: "numeric",
                }) + ` à ${d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}`;
              } else {
                dateFormatee = "Invalid Date";
              }
            }
            const imageUrl = spectacle.image_url || spectacle.image || fallbackImage;

            return (
              <div 
                key={spectacle.id} 
                style={{ 
                  boxSizing: "border-box",
                  width: "calc(33.333% - 22px)", 
                  minWidth: "280px",             
                  backgroundColor: "#ffffff", 
                  borderRadius: "12px", 
                  border: "1px solid #e5e7eb", 
                  boxShadow: "0 1px 3px rgba(0,0,0,0.1)",
                  overflow: "hidden",
                  display: "flex",
                  flexDirection: "column",
                }}
              >
                {/* Zone Image */}
                <div style={{ width: "100%", height: "240px", backgroundColor: "#f3f4f6" }}>
                  <img
                    src={imageUrl}
                    alt={spectacle.titre}
                    style={{ width: "100%", height: "100%", objectFit: "contain" }}
                    onError={(e) => { e.target.src = fallbackImage; }} // Sécurité si l'image en BDD est un lien mort
                  />
                </div>

                <div style={{ height: "4px", width: "100%", backgroundColor: "#e0e7ff" }}></div>

                {/* Infos textuelles */}
                <div style={{ padding: "20px", display: "flex", flexDirection: "column", gap: "12px", flexGrow: 1 }}>
                  <h3 style={{ fontSize: "20px", fontWeight: "bold", color: "#111827", margin: 0 }}>
                    {spectacle.titre}
                  </h3>
                  
                  <p style={{ fontSize: "14px", color: "#6b7280", margin: 0, display: "flex", alignItems: "center" }}>
                    <span style={{ marginRight: "8px" }}>📅</span> {dateFormatee}
                  </p>

                  <p style={{ fontSize: "14px", color: "#4b5563", margin: "0 0 12px 0", lineHeight: "1.5" }}>
                    {spectacle.description || "Aucune description disponible pour ce spectacle."}
                  </p>

                  {/* Boutons */}
                  <div style={{ display: "flex", gap: "12px", marginTop: "auto" }}>
                    <Link
                      href={`/spectacles/${spectacle.id}`}
                      style={{ 
                        flex: 1, textAlign: "center", backgroundColor: "#f9fafb", 
                        color: "#374151", border: "1px solid #d1d5db", padding: "10px", 
                        borderRadius: "8px", textDecoration: "none", fontWeight: "500", fontSize: "14px" 
                      }}
                    >
                      Détails
                    </Link>
                    <Link
                      href={`/spectacles/${spectacle.id}`}
                      style={{ 
                        flex: 1, textAlign: "center", backgroundColor: "#1a1a2e", 
                        color: "#ffffff", padding: "10px", borderRadius: "8px", 
                        textDecoration: "none", fontWeight: "500", fontSize: "14px" 
                      }}
                    >
                      Réserver
                    </Link>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
