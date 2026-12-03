// src/lib/salleConfig.js
// Validation des paramètres d'une salle + génération de ses places (lignes de la table `places`).
// Logique pure : aucun accès base de données.

export const LETTRES = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
export const MAX_RANGS = 25;          // A à Y : la lettre suivante sert au rang PMR dédié
export const MAX_BLOCS = 6;
export const MAX_PLACES_PAR_BLOC = 40;
export const MAX_RANG_PMR = 30;
export const MAX_PLACES_LIBRE = 5000;

// Noms de blocs (colonne places.bloc, 10 caractères max)
export function nomsBlocs(n) {
  if (n === 1) return ["central"];
  if (n === 2) return ["gauche", "droit"];
  if (n === 3) return ["gauche", "central", "droit"];
  return Array.from({ length: n }, (_, i) => `bloc_${i + 1}`);
}

const entier = (v) =>
  typeof v === "number" ? v : typeof v === "string" && /^\d+$/.test(v.trim()) ? Number(v.trim()) : NaN;

/**
 * Valide le corps d'une requête de création / modification de salle.
 * @returns { erreur } ou { donnees } (donnees normalisées, avec nombres de places calculés)
 */
export function validerSalle(body) {
  const nom = String(body?.nom ?? "").trim();
  if (!nom) return { erreur: "Le nom de la salle est obligatoire." };
  if (nom.length > 150) return { erreur: "Le nom de la salle est trop long (150 caractères max)." };

  // ── Placement libre : seulement une jauge ──
  if (body?.placement_automatique !== true) {
    const std = entier(body?.nb_places_standard);
    const pmr = entier(body?.nb_places_pmr);
    if (!Number.isInteger(std) || !Number.isInteger(pmr) || std < 0 || pmr < 0) {
      return { erreur: "Les nombres de places doivent être des entiers positifs ou nuls." };
    }
    if (std > MAX_PLACES_LIBRE || pmr > MAX_PLACES_LIBRE) {
      return { erreur: `Maximum ${MAX_PLACES_LIBRE} places par catégorie.` };
    }
    if (std + pmr < 1) return { erreur: "La salle doit avoir au moins une place." };
    return {
      donnees: { nom, placement_automatique: false, nb_places_standard: std, nb_places_pmr: pmr, plan: null },
    };
  }

  // ── Placement automatique : plan rangs x blocs ──
  const p = body?.plan;
  if (!p || typeof p !== "object") return { erreur: "Les paramètres du plan sont obligatoires." };

  const rangs = entier(p.rangs);
  if (!Number.isInteger(rangs) || rangs < 1 || rangs > MAX_RANGS) {
    return { erreur: `Le nombre de rangs doit être compris entre 1 et ${MAX_RANGS}.` };
  }
  if (!Array.isArray(p.blocs) || p.blocs.length < 1 || p.blocs.length > MAX_BLOCS) {
    return { erreur: `Le nombre de blocs doit être compris entre 1 et ${MAX_BLOCS}.` };
  }
  const blocs = [];
  for (const b of p.blocs) {
    const n = entier(b?.places);
    if (!Number.isInteger(n) || n < 1 || n > MAX_PLACES_PAR_BLOC) {
      return { erreur: `Chaque bloc doit avoir entre 1 et ${MAX_PLACES_PAR_BLOC} places par rang.` };
    }
    blocs.push({ places: n });
  }
  const rangPmr = p.rang_pmr === undefined || p.rang_pmr === "" ? 0 : entier(p.rang_pmr);
  if (!Number.isInteger(rangPmr) || rangPmr < 0 || rangPmr > MAX_RANG_PMR) {
    return { erreur: `Le rang PMR dédié doit avoir entre 0 et ${MAX_RANG_PMR} places.` };
  }

  const parRang = blocs.reduce((t, b) => t + b.places, 0);
  const pmrListe = Array.isArray(p.pmr) ? p.pmr : [];
  const pmr = [];
  for (const id of pmrListe) {
    const m = /^([A-Y])(\d{1,3})$/.exec(String(id));
    if (!m || LETTRES.indexOf(m[1]) >= rangs || Number(m[2]) < 1 || Number(m[2]) > parRang) {
      return { erreur: `Place PMR invalide : ${id}.` };
    }
    if (!pmr.includes(m[0])) pmr.push(m[0]);
  }
  pmr.sort((a, b) => a[0].localeCompare(b[0]) || Number(a.slice(1)) - Number(b.slice(1)));

  const grille = rangs * parRang;
  return {
    donnees: {
      nom,
      placement_automatique: true,
      nb_places_standard: grille - pmr.length,
      nb_places_pmr: pmr.length + rangPmr,
      plan: { rangs, blocs, rang_pmr: rangPmr, pmr },
    },
  };
}

/**
 * Génère les places (lignes de la table `places`, sans salle_id) à partir de données validées.
 *  - placement automatique : grille rangs x blocs (numérotation continue sur le rang, comme A1..A16),
 *    places PMR repérées dans la grille + éventuel rang PMR dédié (lettre suivante, bloc 'pmr') ;
 *  - placement libre : places virtuelles (rang A = standard, rang B = PMR, bloc 'libre'),
 *    ce qui permet de réutiliser tout le circuit de réservation (jauge = nombre de places).
 */
export function genererPlaces(donnees) {
  const places = [];

  if (!donnees.placement_automatique) {
    for (let n = 1; n <= donnees.nb_places_standard; n++) {
      places.push({ rang: "A", bloc: "libre", numero: n, type_place: "standard", coord_x: null, coord_y: null });
    }
    for (let n = 1; n <= donnees.nb_places_pmr; n++) {
      places.push({ rang: "B", bloc: "libre", numero: n, type_place: "pmr", coord_x: null, coord_y: null });
    }
    return places;
  }

  const { rangs, blocs, rang_pmr: rangPmr, pmr } = donnees.plan;
  const noms = nomsBlocs(blocs.length);
  const pmrSet = new Set(pmr);

  for (let r = 0; r < rangs; r++) {
    const rang = LETTRES[r];
    let numero = 0;
    blocs.forEach((bloc, b) => {
      for (let i = 0; i < bloc.places; i++) {
        numero += 1;
        places.push({
          rang,
          bloc: noms[b],
          numero,
          type_place: pmrSet.has(`${rang}${numero}`) ? "pmr" : "standard",
          coord_x: numero * 40,
          coord_y: (r + 1) * 60,
        });
      }
    });
  }
  for (let n = 1; n <= rangPmr; n++) {
    places.push({ rang: LETTRES[rangs], bloc: "pmr", numero: n, type_place: "pmr", coord_x: n * 80, coord_y: rangs * 60 + 80 });
  }
  return places;
}
