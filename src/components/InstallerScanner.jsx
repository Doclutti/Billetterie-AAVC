// src/components/InstallerScanner.jsx
// Bannière d'installation de l'application de scan (PWA) : bouton « Installer » quand le navigateur le
// permet, sinon rappel de la marche à suivre (Safari/iPhone et navigateurs sans invite d'installation).
"use client";

import { useEffect, useState } from "react";

export default function InstallerScanner({ style }) {
  const [prompt, setPrompt] = useState(null);
  const [installe, setInstalle] = useState(false);

  useEffect(() => {
    setInstalle(
      window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true
    );
    const lire = () => setPrompt(window.__scannerInstallPrompt || null);
    lire(); // l'événement a pu être émis avant l'affichage de cette page
    window.addEventListener("scanner-install-ready", lire);
    return () => window.removeEventListener("scanner-install-ready", lire);
  }, []);

  if (installe) return null;

  async function installer() {
    if (!prompt) return;
    prompt.prompt();
    await prompt.userChoice.catch(() => {});
    window.__scannerInstallPrompt = null; // un événement ne sert qu'une fois
    setPrompt(null);
  }

  const base = {
    background: "#1e1b4b",
    border: "1px solid #4338ca",
    borderRadius: 10,
    padding: "10px 14px",
    display: "flex",
    alignItems: "center",
    gap: 10,
    color: "#e0e7ff",
    fontSize: 13,
    ...style,
  };

  if (prompt) {
    return (
      <div style={base}>
        <div style={{ flex: 1 }}>
          📱 <strong>Installer l'application</strong> pour un accès direct plein écran
        </div>
        <button
          onClick={installer}
          style={{ background: "#6366f1", color: "#fff", border: "none", borderRadius: 6, padding: "8px 14px", fontWeight: 700, fontSize: 12, cursor: "pointer" }}
        >
          Installer
        </button>
      </div>
    );
  }

  return (
    <div style={base}>
      <div style={{ flex: 1 }}>
        📱 <strong>Installer l'application :</strong> menu du navigateur, puis « Installer l'application »
        (Chrome, Edge) ou « Ajouter à l'écran d'accueil » (Safari, iPhone).
      </div>
    </div>
  );
}
