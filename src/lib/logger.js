// src/lib/logger.js

export function logError(arg1, arg2) {
  // 1. Déduction intelligente des paramètres
  const isSingleArg = arg2 === undefined;
  const routeContext = isSingleArg ? "Erreur inconnue" : arg1;
  const error = isSingleArg ? arg1 : arg2;

  // 2. Sécurité : on s'assure que 'error' existe bien
  const errorMessage = error?.message || error || "Erreur sans détail";

  if (process.env.NODE_ENV === "production") {
    // Production : message générique
    console.error(`[ERROR] ${routeContext} : Erreur système interceptée.`);
  } else {
    // Développement : détails complets
    console.error(`[ERROR] ${routeContext} :`, errorMessage);
    if (error?.stack) {
      console.error(error.stack);
    }
  }
}