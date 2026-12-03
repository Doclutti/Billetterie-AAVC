"use client";
// Indique si le visiteur connecté a un profil administrateur (accès à l'administration).
// Sert uniquement à l'AFFICHAGE : faux tant que la session n'est pas chargée, donc masqué par défaut.
// Les droits réels restent contrôlés côté serveur dans chaque route API.

import { useEffect, useState } from "react";

export function useEstAdmin() {
  const [estAdmin, setEstAdmin] = useState(false);

  useEffect(() => {
    let actif = true;
    fetch("/api/auth/me")
      .then((r) => r.json())
      .then((s) => { if (actif) setEstAdmin(s?.permissions?.access_admin === true); })
      .catch(() => { if (actif) setEstAdmin(false); });
    return () => { actif = false; };
  }, []);

  return estAdmin;
}
