import { getSiteSettings } from "@/lib/settings";

// 1. On ajoute "async" devant la fonction du composant
export default async function Footer() {
  
  // 2. On récupère les paramètres depuis notre helper
  const settings = await getSiteSettings();

  return (
    <footer style={styles.footer}>
      <div style={styles.inner}>
        <div style={styles.brand}>
          {/* On utilise les valeurs récupérées, avec un fallback si vide */}
          <div style={styles.logo}>Informations générales</div>
          <p style={styles.tagline}>
            {settings.site_titre || "AAVC - Cie Les Imprévus"}<br />
            Réservation en ligne sécurisée
          </p>
        </div>

        <div style={styles.links}>
          <div style={styles.col}>
            <div style={styles.colTitle}>Navigation</div>
            <a href="/" style={styles.link}>Accueil</a>
            <a href="/spectacles" style={styles.link}>Spectacles</a>
            <a href="/actualites" style={styles.link}>Actualités</a>
            <a href="/contact" style={styles.link}>Contact</a>
          </div>
          <div style={styles.col}>
            <div style={styles.colTitle}>Informations</div>
            <a href="/mentions-legales" style={styles.link}>Mentions légales</a>
            <a href="/cgv" style={styles.link}>CGV</a>
            <a href="/confidentialite" style={styles.link}>Politique de confidentialité</a>
          </div>
          <div style={styles.col}>
            <div style={styles.colTitle}>Contactez-nous</div>
            {settings.contact_mail && (<a href={`mailto:${settings.contact_mail}`} style={styles.link}>Email: {settings.contact_mail}</a>)}
            {settings.contact_numero && (<a href={`tel:${settings.contact_numero.replace(/\s+/g, '')}`}  style={styles.link}>Téléphone :{" "} {settings.contact_numero}</a>)}
          </div>
        </div>
      </div>

      <div style={styles.bottom}>
        <span>© {new Date().getFullYear()} {settings.site_titre || "Association des Arts Vivants du Cambrésis"} — Association loi 1901</span>
        <span style={{ color: "#4b5563" }}>Paiement sécurisé par Stripe 🔒</span>
      </div>
    </footer>
  );
}

// ... (le haut du fichier reste identique jusqu'à l'objet styles)

const styles = {
  footer: {
    background: "#111",
    color: "#9ca3af",
    borderTop: "1px solid #222",
    marginTop: "auto",
  },
  inner: {
    maxWidth: 1100,
    margin: "0 auto",
    padding: "48px 24px 32px",
    display: "flex",
    // AJOUT : On centre les deux grands blocs (la marque à gauche, les liens à droite)
    justifyContent: "center", 
    gap: 48,
    flexWrap: "wrap",
  },
  // MODIFICATION : On donne une largeur un peu plus grande à la marque pour équilibrer
  brand: { 
    flex: "0 0 300px", 
    // Optionnel : si vous voulez vraiment que la marque soit collée aux liens au centre, 
    // vous pouvez enlever le flex basis et laisser la taille naturelle.
  },
  logo: { fontSize: 18, fontWeight: 800, color: "#fff", marginBottom: 10 },
  tagline: { fontSize: 13, lineHeight: 1.6 },
  
  // MODIFICATION : On empêche les liens de prendre "tout l'espace restant" (flex: 1)
  // On laisse le conteneur prendre juste la place dont il a besoin
  links: { 
    display: "flex", 
    gap: 48, 
    flexWrap: "wrap",
    // On s'assure que les colonnes de liens s'alignent bien à gauche les unes par rapport aux autres
    justifyContent: "flex-start" 
  },
  
  // Le reste ne change pas
  col: { display: "flex", flexDirection: "column", gap: 8, minWidth: 140 },
  colTitle: { fontSize: 12, fontWeight: 700, textTransform: "uppercase", letterSpacing: ".08em", color: "#fff", marginBottom: 4 },
  link: { fontSize: 13, color: "#9ca3af", textDecoration: "none", transition: "color .15s", margin: 0 },
  
  bottom: {
    maxWidth: 1100,
    margin: "0 auto",
    padding: "16px 24px",
    borderTop: "1px solid #222",
    display: "flex",
    // MODIFICATION : On centre aussi les éléments du bas
    justifyContent: "center", 
    // Et on ajoute un gap plus grand pour espacer le copyright de la mention Stripe
    gap: 32, 
    flexWrap: "wrap",
    fontSize: 12,
    textAlign: "center" // Sécurité pour les petits écrans où les éléments passent à la ligne
  },
};