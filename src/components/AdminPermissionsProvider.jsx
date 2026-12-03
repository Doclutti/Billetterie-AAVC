"use client";
import { createContext, useContext } from "react";

// Création du contexte
const PermissionsContext = createContext(null);

// Le Provider va envelopper nos pages
export function AdminPermissionsProvider({ permissions, children }) {
  return (
    <PermissionsContext.Provider value={permissions}>
      {children}
    </PermissionsContext.Provider>
  );
}

// Un Hook personnalisé pour lire facilement les permissions dans vos pages
export function useAdminPermissions() {
  return useContext(PermissionsContext);
}