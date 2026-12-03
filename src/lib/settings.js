// src/lib/settings.js
import { query } from "@/lib/db";
import { cache } from "react";
import { logError } from "@/lib/logger";

// 'cache' mémorise le résultat de la fonction pour la durée de la requête utilisateur
export const getSiteSettings = cache(async () => {
  try {
    const result = await query("SELECT type, valeur FROM settings");
    
    // On transforme le tableau : [{ type: "site_titre", valeur: "Théâtre" }, ...]
    // en un objet simple : { site_titre: "Théâtre", contact_mail: "..." }
    // Ce sera beaucoup plus simple à utiliser dans vos composants !
    const settingsObject = {};
    result.rows.forEach((row) => {
      settingsObject[row.type] = row.valeur;
    });

    return settingsObject;
  } catch (error) {
    logError("Erreur lors de la récupération des paramètres globaux:", error);
    return {}; // Retourne un objet vide en cas d'erreur pour ne pas faire crasher le site
  }
});