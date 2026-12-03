"use client";
import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";

export default function SessionManager() {
  const pathname = usePathname();
  // On l'initialise à 0 pour forcer le rafraîchissement au tout premier chargement de la page
  const lastRefreshRef = useRef(0); 

  const triggerRefresh = () => {
    const now = Date.now();
    const fiveMinutes = 5 * 60 * 1000; // Bouclier anti-spam : max 1 appel toutes les 5 minutes

    if (now - lastRefreshRef.current > fiveMinutes) {
      // On met à jour la ref tout de suite pour bloquer les requêtes simultanées
      lastRefreshRef.current = Date.now(); 
      
      fetch("/api/auth/refresh", { method: "POST" })
        .catch(() => {}); // On ignore les erreurs réseau en silence
    }
  };

  // 1. Déclenchement à chaque navigation (changement d'URL dans Next.js)
  useEffect(() => {
    triggerRefresh();
  }, [pathname]);

  // 2. Déclenchement au retour sur l'onglet (Focus) + Tâche de fond
  useEffect(() => {
    // Si l'utilisateur revient sur l'onglet après avoir regardé ses mails
    window.addEventListener("focus", triggerRefresh);
    
    // Tâche de fond pure (toutes les 5 minutes) si l'utilisateur lit une longue page sans bouger
    const interval = setInterval(triggerRefresh, 5 * 60 * 1000);
    
    return () => {
      window.removeEventListener("focus", triggerRefresh);
      clearInterval(interval);
    };
  }, []);

  return null;
}