// src/context/TarifsContext.js
"use client";
import { createContext, useContext, useEffect, useState } from "react";
import { logError } from "@/lib/logger";

const TarifsContext = createContext({
  prix_adulte: "10.00",
  prix_reduit: "8.00",
  prix_pmr: "10.00",
});

export function TarifsProvider({ children }) {
  const [tarifs, setTarifs] = useState({
  prix_adulte: "10.00",
  prix_reduit: "8.00",
  prix_pmr: "10.00",
  });

  useEffect(() => {
    fetch("/api/admin/tarifs")
      .then((res) => res.json())
      .then((data) => setTarifs(data))
      .catch((err) => logError("Erreur chargement tarifs globaux", err));
  }, []);

  return (
    <TarifsContext.Provider value={tarifs}>
      {children}
    </TarifsContext.Provider>
  );
}

export function useTarifs() {
  return useContext(TarifsContext);
}