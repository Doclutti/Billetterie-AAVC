// src/lib/placement.js
// Algorithme PUR de placement automatique (aucun accès base de données).
// Entrées : lignes de la table `places` { id, rang, bloc, numero, type_place }
//           + Set des place_id indisponibles pour la séance.

export class ErreurPlacement extends Error {}

const estPmr = (p) => (p.type_place ? p.type_place === "pmr" : p.rang === "G");
const idxRang = (rang) => rang.charCodeAt(0);

const comparer = (a, b) => {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] - b[i];
  return 0;
};

// Distance physique : écart de rangées + 2 x écart de colonnes
function distance(a, b) {
  const ecartCol = Math.max(0, Math.max(a.start, b.start) - Math.min(a.end, b.end));
  return Math.abs(idxRang(a.rang) - idxRang(b.rang)) + 2 * ecartCol;
}

// Suites de places libres, numéros consécutifs, dans un même rang ET un même bloc
// (deux blocs différents sont séparés par une allée : pas "côte à côte")
function segmentsLibres(places, libres, rangs) {
  const groupes = new Map();
  for (const p of places) {
    if (!rangs.includes(p.rang)) continue;
    const cle = `${p.rang}|${p.bloc}`;
    if (!groupes.has(cle)) groupes.set(cle, []);
    groupes.get(cle).push(p);
  }
  const segments = [];
  for (const sieges of groupes.values()) {
    sieges.sort((a, b) => a.numero - b.numero);
    let courant = [];
    const fermer = () => {
      if (courant.length) {
        segments.push({
          rang: courant[0].rang,
          start: courant[0].numero,
          end: courant[courant.length - 1].numero,
          len: courant.length,
          debutBloc: sieges[0].numero,
          finBloc: sieges[sieges.length - 1].numero,
          sieges: courant,
        });
      }
      courant = [];
    };
    for (const s of sieges) {
      const libre = libres.has(s.id);
      const suite = courant.length > 0 && s.numero === courant[courant.length - 1].numero + 1;
      if (!libre || (courant.length > 0 && !suite)) fermer();
      if (libre) courant.push(s);
    }
    fermer();
  }
  return segments;
}

/**
 * Choisit n places parmi `rangs` (les premiers rangs de la liste sont prioritaires) :
 *  1. un seul groupe côte à côte, sans créer de place isolée ;
 *  2. sinon plusieurs groupes (au moins 2 places côte à côte) les uns derrière les autres ;
 *  3. sinon toutes les places restantes, les plus proches possible.
 */
function choisirPlaces(places, libres, rangs, n, ancres = [], tolererExtremites = false) {
  const temp = new Set(libres);
  const morceaux = [];
  let reste = n;

  while (reste > 0) {
    let meilleur = null;

    for (const seg of segmentsLibres(places, temp, rangs)) {
      const options = [];
      if (seg.len >= reste) {
        for (let off = 0; off <= seg.len - reste; off++) {
          // Une place laissée seule est un "trou", sauf (si toléré) quand elle est à l'extrémité d'un bloc
          const trou = (nbLaissees, enExtremite, tolerer) => (nbLaissees === 1 && !(tolerer && enExtremite) ? 1 : 0);
          const gauche = [off, seg.start === seg.debutBloc];
          const droite = [seg.len - reste - off, seg.end === seg.finBloc];
          options.push({
            off,
            size: reste,
            trous: trou(...gauche, tolererExtremites) + trou(...droite, tolererExtremites),
            trousStricts: trou(...gauche, false) + trou(...droite, false),
          });
        }
      } else {
        options.push({ off: 0, size: seg.len, trous: 0, trousStricts: 0 });
      }

      for (const o of options) {
        const sieges = seg.sieges.slice(o.off, o.off + o.size);
        const complet = o.size === reste;
        // "mauvais" : laisse une place seule derrière soi, ou prend une place seule
        const mauvais = (!complet && reste - o.size === 1) || (n > 1 && o.size === 1) ? 1 : 0;
        const morceau = {
          rang: seg.rang,
          start: sieges[0].numero,
          end: sieges[sieges.length - 1].numero,
          size: o.size,
          trousStricts: o.trousStricts,
          sieges,
        };
        const idx = rangs.indexOf(seg.rang);
        const cle =
          ancres.length + morceaux.length === 0
            ? [complet ? 0 : 1, complet ? 0 : mauvais, idx, o.trous, -o.size, morceau.start]
            : [
                complet ? 0 : 1,
                mauvais,
                o.trous,
                Math.min(...[...ancres, ...morceaux].map((m) => distance(m, morceau))),
                o.trousStricts, // à proximité égale : on préfère ne laisser aucune place isolée
                idx,
                morceau.start,
              ];
        if (!meilleur || comparer(cle, meilleur.cle) < 0) meilleur = { cle, morceau };
      }
    }

    if (!meilleur) throw new ErreurPlacement("Plus assez de places disponibles.");
    meilleur.morceau.sieges.forEach((s) => temp.delete(s.id));
    morceaux.push(meilleur.morceau);
    reste -= meilleur.morceau.size;
  }
  return morceaux; // [{ rang, start, end, size, trousStricts, sieges }]
}

// ─────────────────────────────────────────────────────────────
// PLACES ISOLÉES : à remplir avant toute chose
// Place isolée = place libre dont les voisines (dans son bloc) sont prises.
// ─────────────────────────────────────────────────────────────

// Place le reste d'une commande d'un seul tenant (en ligne), dans les rangs DERRIÈRE `rangR`,
// au plus près des places déjà choisies. Jamais une personne seule sur une ligne.
// Laisser une place isolée à l'extrémité d'un bloc n'est pas gênant : la proximité prime alors.
function placerDerriere(places, libres, rangs, rangR, m, ancres) {
  const derriere = rangs.filter((r) => idxRang(r) > idxRang(rangR));
  if (derriere.length === 0) return null;
  try {
    const morceaux = choisirPlaces(places, libres, derriere, m, ancres, true);
    if (morceaux.length !== 1) return null; // le reste doit tenir sur une seule ligne
    return morceaux[0];
  } catch (err) {
    if (err instanceof ErreurPlacement) return null;
    throw err;
  }
}

/**
 * Règles (dans l'ordre) :
 *  - 1 place : on prend une place isolée (rangée la plus proche de la scène).
 *  - 2 places : deux places isolées de part et d'autre d'une allée (ex. A11 + A12).
 *    Cette règle ne s'applique QU'aux commandes de 2 places.
 *  - 3 places et plus : une place isolée en bout de bloc, les autres en ligne juste derrière
 *    (ex. A11 + B10 + B11), ce qui complète le bloc sans laisser de place isolée.
 * Ces règles ne concernent que la rangée la plus en avant qui a encore des places libres.
 * Retourne null si aucune ne s'applique : on retombe alors sur l'algorithme standard.
 */
function remplirPlacesIsolees(places, libres, rangs, n) {
  // On remplit d'abord le plus en avant : seules comptent les places isolées de la première
  // rangée qui a encore des places libres.
  const rangAvant = rangs.find((r) => segmentsLibres(places, libres, [r]).length > 0);
  const isolees = segmentsLibres(places, libres, rangs)
    .filter((seg) => seg.len === 1 && seg.rang === rangAvant)
    .sort((a, b) => idxRang(a.rang) - idxRang(b.rang) || a.start - b.start);
  if (isolees.length === 0) return null;

  if (n === 1) return [isolees[0].sieges[0]];

  if (n === 2) {
    for (const a of isolees) {
      const b = isolees.find(
        (x) => x.rang === a.rang && x.start === a.end + 1 && a.end === a.finBloc && x.start === x.debutBloc
      );
      if (b) return [a.sieges[0], b.sieges[0]];
    }
  }

  if (n >= 3) {
    for (const seg of isolees) {
      const enBout = seg.start === seg.debutBloc || seg.end === seg.finBloc;
      if (!enBout) continue;
      const ancre = { rang: seg.rang, start: seg.start, end: seg.end, size: 1 };
      const suite = placerDerriere(places, libres, rangs, seg.rang, n - 1, [ancre]);
      if (suite) return [seg.sieges[0], ...suite.sieges];
    }
  }

  return null;
}

// Clé de comparaison d'une solution : [rangée la plus en avant, trous créés, nombre de morceaux]
const cleSolution = (rangs, morceaux) => [
  Math.min(...morceaux.map((m) => rangs.indexOf(m.rang))),
  morceaux.reduce((t, m) => t + m.trousStricts, 0),
  morceaux.length,
];

/**
 * "Reste de bloc" : suite de places libres (2 ou plus) collée à une extrémité de bloc et fermée
 * de l'autre côté par une place prise (ex. C3 à C5, avec C2 prise). On la remplit en premier,
 * puis le reste du groupe est placé en ligne juste derrière, dans le prolongement (ex. D4, D5).
 * Retourne la meilleure solution { cle, sieges }, ou null.
 */
function resteDeBlocEtSuite(places, libres, rangs, n) {
  let meilleur = null;
  for (const seg of segmentsLibres(places, libres, rangs)) {
    const toucheUneExtremite = (seg.start === seg.debutBloc) !== (seg.end === seg.finBloc);
    const m = n - seg.len;
    if (!toucheUneExtremite || seg.len < 2 || m < 2) continue; // m >= 2 : jamais une personne seule derrière
    const ancre = { rang: seg.rang, start: seg.start, end: seg.end, size: seg.len };
    const suite = placerDerriere(places, libres, rangs, seg.rang, m, [ancre]);
    if (!suite) continue;
    const cle = cleSolution(rangs, [{ rang: seg.rang, trousStricts: 0 }, suite]);
    if (!meilleur || comparer(cle, meilleur.cle) < 0) meilleur = { cle, sieges: [...seg.sieges, ...suite.sieges] };
  }
  return meilleur;
}

/**
 * @param places        lignes de la table places
 * @param indisponibles Set des place_id déjà prises / bloquées / en attente
 * @param quantite      nombre TOTAL de places (adultes + réduits + PMR)
 * @param nbPmr         dont nombre de places PMR
 * @returns places choisies, triées : [{ id, rang, bloc, numero, type_place }]
 */
export function allouerPlaces(places, indisponibles, quantite, nbPmr = 0) {
  if (!Number.isInteger(quantite) || quantite < 1) throw new ErreurPlacement("Quantité invalide.");
  if (!Number.isInteger(nbPmr) || nbPmr < 0 || nbPmr > quantite) {
    throw new ErreurPlacement("Nombre de places PMR invalide.");
  }

  const libres = new Set(places.filter((p) => !indisponibles.has(p.id)).map((p) => p.id));
  // Places libres séparées par catégorie : une place PMR au milieu d'une rangée standard
  // n'est jamais attribuée à un client standard, et coupe la suite de places libres.
  const ensPmr = new Set(places.filter((p) => estPmr(p) && libres.has(p.id)).map((p) => p.id));
  const ensStd = new Set(places.filter((p) => !estPmr(p) && libres.has(p.id)).map((p) => p.id));
  const rangsPmr = [...new Set(places.filter(estPmr).map((p) => p.rang))].sort();
  const rangsNormaux = [...new Set(places.filter((p) => !estPmr(p)).map((p) => p.rang))].sort();

  let choisies = [];
  let reste = quantite;

  if (nbPmr > 0) {
    const libresPmr = ensPmr.size;
    if (libresPmr < nbPmr) throw new ErreurPlacement("Plus assez de places PMR disponibles.");

    let nbG;
    if (libresPmr >= quantite) {
      nbG = quantite; // toute la commande tient sur le rang PMR
    } else {
      // PMR conservées + 1 accompagnant à côté si possible ;
      // les autres accompagnants sont placés selon les règles classiques (rang A -> F)
      nbG = Math.min(libresPmr, nbPmr + (quantite > nbPmr ? 1 : 0));
    }
    const pmr = choisirPlaces(places, ensPmr, rangsPmr, nbG).flatMap((m) => m.sieges);
    pmr.forEach((p) => ensPmr.delete(p.id));
    choisies = choisies.concat(pmr);
    reste -= nbG;
  }

  if (reste > 0) {
    const dispo = ensStd.size;
    if (dispo < reste) throw new ErreurPlacement("Plus assez de places disponibles.");
    // Règles classiques : places isolées d'abord, puis côte à côte / sans trou, rangs A -> F
    let sieges = remplirPlacesIsolees(places, ensStd, rangsNormaux, reste);
    if (!sieges) {
      const standard = choisirPlaces(places, ensStd, rangsNormaux, reste);
      // Un reste de bloc + le groupe derrière l'emporte sur la solution standard s'il est plus en
      // avant, ou à rangée égale s'il évite de créer une place isolée (à égalité : le standard).
      const resteBloc = resteDeBlocEtSuite(places, ensStd, rangsNormaux, reste);
      const fragmentGagne = resteBloc && comparer(resteBloc.cle, cleSolution(rangsNormaux, standard)) < 0;
      sieges = fragmentGagne ? resteBloc.sieges : standard.flatMap((m) => m.sieges);
    }
    choisies = choisies.concat(sieges);
  }

  return choisies.sort((a, b) => idxRang(a.rang) - idxRang(b.rang) || a.numero - b.numero);
}

/**
 * Salle en PLACEMENT LIBRE : pas de plan, seule la capacité compte.
 * On prend les premières places libres de chaque catégorie ; si la salle est pleine, la vente est refusée.
 */
export function allouerPlacesLibres(places, indisponibles, quantite, nbPmr = 0) {
  if (!Number.isInteger(quantite) || quantite < 1) throw new ErreurPlacement("Quantité invalide.");
  if (!Number.isInteger(nbPmr) || nbPmr < 0 || nbPmr > quantite) {
    throw new ErreurPlacement("Nombre de places PMR invalide.");
  }
  const ordre = (a, b) => idxRang(a.rang) - idxRang(b.rang) || a.numero - b.numero;
  const libres = places.filter((p) => !indisponibles.has(p.id)).sort(ordre);

  const pmr = libres.filter(estPmr).slice(0, nbPmr);
  if (pmr.length < nbPmr) throw new ErreurPlacement("Plus assez de places PMR disponibles.");
  const standard = libres.filter((p) => !estPmr(p)).slice(0, quantite - nbPmr);
  if (standard.length < quantite - nbPmr) throw new ErreurPlacement("Plus assez de places disponibles.");

  return [...pmr, ...standard].sort(ordre);
}

/**
 * Associe chaque place à un tarif de billet.
 *  - les billets "pmr" prennent les places PMR ;
 *  - les adultes / réduits prennent le reste (places PMR restantes en premier : elles sont à côté des PMR).
 * @returns [{ place, typeTarif }]
 */
export function affecterTarifs(places, { nb_adultes = 0, nb_reduits = 0, nb_pmr = 0 }) {
  const pmrSieges = places.filter(estPmr).sort((a, b) => a.numero - b.numero);
  const pourPmr = pmrSieges.slice(0, nb_pmr);
  const reste = places
    .filter((p) => !pourPmr.includes(p))
    .sort((a, b) => Number(estPmr(b)) - Number(estPmr(a)) || idxRang(a.rang) - idxRang(b.rang) || a.numero - b.numero);

  const types = [...Array(nb_adultes).fill("adulte"), ...Array(nb_reduits).fill("reduit")];
  return [
    ...pourPmr.map((place) => ({ place, typeTarif: "pmr" })),
    ...reste.map((place, i) => ({ place, typeTarif: types[i] })),
  ];
}
