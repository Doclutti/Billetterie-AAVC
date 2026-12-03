import { getSiteSettings } from "@/lib/settings";
import ContactForm from "./ContactForm"; // Le composant client (voir ci-dessous)

export const metadata = {
  title: "Contactez-nous | AAVC - Cie Les Imprévus",
};

export default async function ContactPage() {
  const settings = await getSiteSettings();

  return (
    <div style={{ background: "#f7f8fa", minHeight: "100vh", paddingBottom: 60 }}>
      <div style={{ background: "#1f2328", padding: "60px 0 40px", textAlign: "center" }}>
        <h1 style={{ fontSize: 36, fontWeight: 800, color: "#fff", margin: 0 }}>Contactez-nous</h1>
        <p style={{ color: "rgba(255,255,255,0.7)", marginTop: 12, fontSize: 16 }}>
          Une question sur un spectacle ou une réservation ? Notre équipe est là.
        </p>
      </div>

      <div style={{ maxWidth: 1000, margin: "-20px auto 0", padding: "0 24px", position: "relative", zIndex: 10, display: "flex", gap: 30, flexWrap: "wrap", alignItems: "flex-start" }}>
        
        {/* Colonne de gauche : Infos */}
        <div style={{ flex: "1 1 300px", background: "#fff", borderRadius: 12, padding: 32, border: "1px solid #e5e7eb", boxShadow: "0 4px 6px -1px rgba(0,0,0,0.05)" }}>
          <h2 style={{ fontSize: 20, fontWeight: 700, margin: "0 0 24px" }}>Nos coordonnées</h2>
          
          <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
            <div>
              <div style={{ fontSize: 12, fontWeight: 700, color: "#9ca3af", textTransform: "uppercase", letterSpacing: "0.05em" }}>Email</div>
              <a href={`mailto:${settings.contact_mail}`} style={{ fontSize: 16, color: "#3b82d4", textDecoration: "none", fontWeight: 500 }}>{settings.contact_mail || "contact@votresite.fr"}</a>
            </div>
            
            {settings.contact_numero && (
              <div>
                <div style={{ fontSize: 12, fontWeight: 700, color: "#9ca3af", textTransform: "uppercase", letterSpacing: "0.05em" }}>Téléphone</div>
                <div style={{ fontSize: 16, color: "#374151", fontWeight: 500 }}>{settings.contact_numero}</div>
              </div>
            )}

            <div>
              <div style={{ fontSize: 12, fontWeight: 700, color: "#9ca3af", textTransform: "uppercase", letterSpacing: "0.05em" }}>Organisation</div>
              <div style={{ fontSize: 15, color: "#57606a", lineHeight: 1.5 }}>
                {settings.contact_nom || "Association des arts vivants"}
              </div>
            </div>
          </div>
        </div>

        {/* Colonne de droite : Formulaire */}
        <div style={{ flex: "2 1 500px", background: "#fff", borderRadius: 12, padding: 32, border: "1px solid #e5e7eb", boxShadow: "0 4px 6px -1px rgba(0,0,0,0.05)" }}>
          <ContactForm />
        </div>

      </div>
    </div>
  );
}