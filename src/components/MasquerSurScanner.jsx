"use client";
import { usePathname } from "next/navigation";

// Masque l'habillage du site public (barre de navigation, pied de page) sur l'application de scan
export default function MasquerSurScanner({ children }) {
  const pathname = usePathname();
  if (pathname?.startsWith("/scanner")) return null;
  return children;
}
