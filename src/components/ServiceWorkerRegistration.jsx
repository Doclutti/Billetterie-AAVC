"use client";
import { useEffect } from "react";

// Enregistre le service worker du scanner (HTTPS uniquement, ou localhost en développement)
// et capte l'événement d'installation de la PWA.
// Le navigateur n'émet "beforeinstallprompt" qu'une fois par chargement : on le garde ici (le layout reste
// monté entre /scanner/login et /scanner) pour que le bouton « Installer » puisse l'utiliser plus tard.
export default function ServiceWorkerRegistration() {
  useEffect(() => {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js", { scope: "/scanner" }).catch(() => {});
    }

    const onInstallPrompt = (e) => {
      e.preventDefault();
      window.__scannerInstallPrompt = e;
      window.dispatchEvent(new Event("scanner-install-ready"));
    };
    const onInstalled = () => {
      window.__scannerInstallPrompt = null;
      window.dispatchEvent(new Event("scanner-install-ready"));
    };
    window.addEventListener("beforeinstallprompt", onInstallPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onInstallPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);
  return null;
}
