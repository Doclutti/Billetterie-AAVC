"use client";
// src/components/ImagesEditor.jsx
// Éditeur de la liste d'images (admin) : import de plusieurs fichiers, ajout par URL https,
// réordonnancement et suppression. La première image sert de couverture dans les listes.

import { useState, useRef } from "react";

export const IMAGES_MAX = 10;

import { compresserImage, poidsImages as poids, TOTAL_MAX } from "@/lib/compressionImage";

export default function ImagesEditor({ images, onChange, label = "Images" }) {
  const liste = Array.isArray(images) ? images : [];
  const [url, setUrl] = useState("");
  const [chargement, setChargement] = useState(false);
  const [erreur, setErreur] = useState("");
  const fichierRef = useRef(null);

  const places = IMAGES_MAX - liste.length;

  async function ajouterFichiers(e) {
    const fichiers = Array.from(e.target.files || []);
    e.target.value = "";
    if (fichiers.length === 0) return;
    setErreur("");
    if (fichiers.length > places) {
      setErreur(`${IMAGES_MAX} images maximum : seules ${Math.max(places, 0)} image(s) peuvent encore être ajoutées.`);
    }
    setChargement(true);
    const ajoutees = [];
    let total = poids(liste);
    for (const f of fichiers.slice(0, Math.max(places, 0))) {
      if (!f.type.startsWith("image/")) { setErreur("Seuls les fichiers image sont acceptés."); continue; }
      try {
        const data = await compresserImage(f);
        if (total + data.length > TOTAL_MAX) {
          setErreur("Poids total des images importées trop élevé : retirez une image ou utilisez une URL https:// pour les suivantes.");
          break;
        }
        total += data.length;
        ajoutees.push(data);
      } catch {
        setErreur("Une image n'a pas pu être traitée.");
      }
    }
    setChargement(false);
    if (ajoutees.length > 0) onChange([...liste, ...ajoutees]);
  }

  function ajouterUrl() {
    const v = url.trim();
    if (!v) return;
    if (!/^https:\/\/[^\s"'<>]+$/i.test(v)) { setErreur("L'URL doit commencer par https://"); return; }
    if (places <= 0) { setErreur(`${IMAGES_MAX} images maximum.`); return; }
    if (liste.includes(v)) { setErreur("Cette image est déjà dans la liste."); return; }
    setErreur("");
    onChange([...liste, v]);
    setUrl("");
  }

  const retirer = (i) => onChange(liste.filter((_, idx) => idx !== i));
  const deplacer = (i, delta) => {
    const j = i + delta;
    if (j < 0 || j >= liste.length) return;
    const copie = [...liste];
    [copie[i], copie[j]] = [copie[j], copie[i]];
    onChange(copie);
  };

  return (
    <div>
      <label style={L}>{label} <span style={{ fontWeight: 400, color: "#57606a" }}>({liste.length}/{IMAGES_MAX} — la première sert de couverture)</span></label>

      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 8 }}>
        <button type="button" className="btn btn-secondary" style={{ whiteSpace: "nowrap" }} disabled={chargement || places <= 0} onClick={() => fichierRef.current?.click()}>
          {chargement ? "Chargement…" : "📁 Ajouter des fichiers"}
        </button>
        <input ref={fichierRef} type="file" accept="image/*" multiple style={{ display: "none" }} onChange={ajouterFichiers} />
        <input
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); ajouterUrl(); } }}
          placeholder="…ou une URL https://"
          style={{ flex: 1, minWidth: 160, padding: "8px 10px", borderRadius: 6, border: "1px solid #d1d5db", fontSize: 14 }}
        />
        <button type="button" className="btn btn-secondary" onClick={ajouterUrl} disabled={!url.trim()}>Ajouter l'URL</button>
      </div>

      {erreur && <div style={{ color: "#b91c1c", fontSize: 12, marginBottom: 8 }}>{erreur}</div>}

      {liste.length > 0 && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 10, marginBottom: 14 }}>
          {liste.map((src, i) => (
            <div key={`${i}-${src.slice(-24)}`} style={{ width: 130, border: "1px solid #e5e7eb", borderRadius: 8, overflow: "hidden", background: "#fff" }}>
              <div style={{ position: "relative" }}>
                <img src={src} alt={`Image ${i + 1}`} style={{ width: "100%", height: 80, objectFit: "cover", display: "block" }} onError={(e) => { e.target.style.opacity = 0.3; }} />
                {i === 0 && <span style={{ position: "absolute", top: 4, left: 4, background: "#1f2328", color: "#fff", fontSize: 10, fontWeight: 700, padding: "1px 6px", borderRadius: 3 }}>Couverture</span>}
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", padding: 4 }}>
                <button type="button" aria-label="Déplacer vers la gauche" disabled={i === 0} onClick={() => deplacer(i, -1)} style={M}>←</button>
                <button type="button" aria-label="Supprimer l'image" onClick={() => retirer(i)} style={{ ...M, color: "#b91c1c" }}>✕</button>
                <button type="button" aria-label="Déplacer vers la droite" disabled={i === liste.length - 1} onClick={() => deplacer(i, 1)} style={M}>→</button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

const L = { display: "block", fontSize: 13, fontWeight: 600, marginBottom: 6, color: "#1f2328" };
const M = { background: "#f7f8fa", border: "1px solid #e5e7eb", borderRadius: 4, padding: "2px 8px", cursor: "pointer", fontSize: 13 };
