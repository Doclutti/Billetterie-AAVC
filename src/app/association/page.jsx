// src/app/association/page.jsx
import { query } from "@/lib/db";
import { sanitizeRichHtml } from "@/lib/sanitize";

// Optionnel : Permet de revalider le cache toutes les 60 secondes 
// pour afficher les modifications sans avoir à relancer le serveur
export const revalidate = 60;

export default async function AssociationPage() {
  // 1. Récupération des données dans la table settings
  const result = await query(
    `SELECT type, valeur FROM settings WHERE type IN ('association_titre', 'association_texte')`
  );

  // 2. Transformation du résultat en un objet simple { type: valeur }
  const settings = result.rows.reduce((acc, row) => {
    acc[row.type] = row.valeur;
    return acc;
  }, {});

  // 3. Valeurs par défaut au cas où les champs seraient vides dans la BDD
  const titre = settings.association_titre || "L'association";
  // Le HTML est nettoyé à l'affichage (il est injecté avec dangerouslySetInnerHTML)
  const texte = sanitizeRichHtml(settings.association_texte) || "Les informations concernant l'association seront bientôt disponibles.";

return (
    <div style={styles.container}>
      <main style={styles.main}>
        <h1 style={styles.title}>{titre}</h1>
        
        <div 
          style={styles.content}
          dangerouslySetInnerHTML={{ __html: texte }} 
        />
      </main>
    </div>
  );
}

// Styles basiques pour un rendu propre (à adapter selon votre design system)
const styles = {
  container: { 
    minHeight: "70vh", 
    backgroundColor: "#f7f8fa", 
    padding: "60px 20px" 
  },
  main: { 
    maxWidth: 800, 
    margin: "0 auto", 
    backgroundColor: "#ffffff", 
    padding: "40px", 
    borderRadius: 12, 
    boxShadow: "0 4px 6px -1px rgba(0, 0, 0, 0.1), 0 2px 4px -1px rgba(0, 0, 0, 0.06)" 
  },
  title: { 
    fontSize: 32, 
    fontWeight: 800, 
    color: "#1f2328", 
    marginBottom: 24, 
    textAlign: "center" 
  },
  content: { 
    fontSize: 16, 
    lineHeight: 1.7, 
    color: "#374151" 
  },
};