// src/lib/reglement.js
// Modes de règlement des réservations.
// Les ventes guichet / plan de salle choisissent parmi MODES_REGLEMENT ;
// "stripe" est posé uniquement par le webhook pour les paiements en ligne.

export const MODES_REGLEMENT = ["especes", "cb", "cheque", "offert"];

const LIBELLES = {
  especes: "Espèces",
  cb: "CB",
  cheque: "Chèque",
  offert: "Offert",
  stripe: "Stripe",
};

export function estModeReglement(valeur) {
  return MODES_REGLEMENT.includes(valeur);
}

// Libellé affiché dans les exports. Les réservations Stripe antérieures à l'enregistrement
// du mode n'ont que stripe_payment_intent : elles s'affichent aussi "Stripe".
export function libelleReglement(modeReglement, stripePaymentIntent) {
  if (modeReglement && LIBELLES[modeReglement]) return LIBELLES[modeReglement];
  if (stripePaymentIntent) return LIBELLES.stripe;
  return "—";
}
