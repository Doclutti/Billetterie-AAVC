import "@/styles/globals.css";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import SessionManager from "@/components/SessionManager";
import MasquerSurScanner from "@/components/MasquerSurScanner";
import { TarifsProvider } from "@/context/TarifsContext";
import { getSiteSettings } from "@/lib/settings";

export async function generateMetadata() {
  // On récupère les paramètres depuis la BDD (très rapide grâce au cache)
  const settings = await getSiteSettings();

  return {
    // On utilise la valeur de la BDD, avec une valeur par défaut au cas où (si la BDD est vide)
    title: settings.site_onglet || "AAVC-Cie Les Imprévus – Réservation en ligne",
    
    // Bonus : vous pouvez aussi dynamiser la description pour le SEO !
    description: "Réservez vos places pour les spectacles de l'association AAVC - Cie Les Imprévus. Paiement sécurisé, billets électroniques.",
  };
}

export default async function RootLayout({ children }) {
  const settings = await getSiteSettings();

  return (
    <html lang="fr">
      <body style={{ display: "flex", flexDirection: "column", minHeight: "100vh" }}>
        <MasquerSurScanner><Navbar settings={settings} /></MasquerSurScanner>
        <main style={{ flex: 1 }}>
          <SessionManager />
          {children}
        </main>
        <MasquerSurScanner><Footer /></MasquerSurScanner>
      </body>
    </html>
  );
}
