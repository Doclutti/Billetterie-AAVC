"use client";
// src/components/ImageCarousel.jsx
// Carrousel d'images : flèches, points, balayage tactile et clavier (← →).
// Une seule image : affichage simple, sans commandes.

import { useState, useRef } from "react";

export default function ImageCarousel({ images, alt = "", height = 420, radius = 10, style }) {
  const liste = Array.isArray(images) ? images.filter(Boolean) : [];
  const [index, setIndex] = useState(0);
  const toucheX = useRef(null);

  if (liste.length === 0) return null;

  const courant = Math.min(index, liste.length - 1);
  const aller = (i) => setIndex((i + liste.length) % liste.length);
  const multiple = liste.length > 1;

  const onTouchStart = (e) => { toucheX.current = e.touches[0].clientX; };
  const onTouchEnd = (e) => {
    if (toucheX.current === null) return;
    const dx = e.changedTouches[0].clientX - toucheX.current;
    toucheX.current = null;
    if (Math.abs(dx) > 40) aller(courant + (dx < 0 ? 1 : -1));
  };
  const onKeyDown = (e) => {
    if (!multiple) return;
    if (e.key === "ArrowLeft") { e.preventDefault(); aller(courant - 1); }
    if (e.key === "ArrowRight") { e.preventDefault(); aller(courant + 1); }
  };

  return (
    <div
      role="region"
      aria-roledescription="carrousel"
      aria-label={alt || "Images"}
      tabIndex={multiple ? 0 : undefined}
      onKeyDown={onKeyDown}
      onTouchStart={onTouchStart}
      onTouchEnd={onTouchEnd}
      style={{ position: "relative", width: "100%", height, borderRadius: radius, overflow: "hidden", background: "#f3f4f6", ...style }}
    >
      <div
        style={{
          display: "flex", height: "100%",
          transform: `translateX(-${courant * 100}%)`,
          transition: "transform .35s ease",
        }}
      >
        {liste.map((src, i) => (
          <img
            key={i}
            src={src}
            alt={alt ? `${alt} (${i + 1}/${liste.length})` : ""}
            loading={i === 0 ? "eager" : "lazy"}
            draggable={false}
            style={{ flex: "0 0 100%", width: "100%", height: "100%", objectFit: "contain", display: "block" }}
          />
        ))}
      </div>

      {multiple && (
        <>
          <button type="button" aria-label="Image précédente" onClick={() => aller(courant - 1)} style={{ ...B, left: 10 }}>‹</button>
          <button type="button" aria-label="Image suivante" onClick={() => aller(courant + 1)} style={{ ...B, right: 10 }}>›</button>
          <div style={{ position: "absolute", bottom: 10, left: 0, right: 0, display: "flex", justifyContent: "center", gap: 6 }}>
            {liste.map((_, i) => (
              <button
                key={i}
                type="button"
                aria-label={`Afficher l'image ${i + 1}`}
                aria-current={i === courant}
                onClick={() => aller(i)}
                style={{
                  width: 9, height: 9, borderRadius: "50%", padding: 0, cursor: "pointer",
                  border: "1px solid rgba(255,255,255,.9)",
                  background: i === courant ? "#fff" : "rgba(0,0,0,.35)",
                }}
              />
            ))}
          </div>
        </>
      )}
    </div>
  );
}

const B = {
  position: "absolute", top: "50%", transform: "translateY(-50%)",
  width: 38, height: 38, borderRadius: "50%", border: "none", cursor: "pointer",
  background: "rgba(0,0,0,.5)", color: "#fff", fontSize: 24, lineHeight: "36px", padding: 0,
};
