"use client";
import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";

export default function AdminSidebar({ permissions }) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const pathname = usePathname();

  var links = [];
  

  //Check des rôles pour affichage des liens dans la sidebar
  if (permissions) {
    if ( permissions.manage_spectacles ) {
      links.push({ href: "/admin", label: "Spectacles" });
    }
    if ( permissions.manage_salle ) {
      links.push({ href: "/admin/salles", label: "Gestion des salles" });
    }
    if ( permissions.manage_actualites ) {
      links.push({ href: "/admin/actualites", label: "Actualités" });
    }
    if ( permissions.manage_reservations ) {
      links.push({ href: "/admin/reservations", label: "Réservations" });
    }
    if ( permissions.scan_tickets ) {
      links.push({ href: "/admin/plan-salle", label: "Plan de salle" });
    }
    if ( permissions.manage_users ) {
      links.push({ href: "/admin/utilisateurs", label: "Utilisateurs" });
    }
    if ( permissions.manage_roles ) {
      links.push({ href: "/admin/roles", label: "Rôles et Permissions" });
    }
    if ( permissions.manage_contacts ) {
      links.push({ href: "/admin/contact", label: "Boîte de réception" });
    }
    if ( permissions.manage_settings ) {
      links.push({ href: "/admin/parametres-site", label: "Paramètres du site" });
    }
  }

  return (
    <>
      {/* Bouton Burger Mobile pour l'Admin */}
      <button 
        className="admin-mobile-toggle"
        onClick={() => setMobileOpen(!mobileOpen)}
        aria-label="Menu Admin"
      >
        {mobileOpen ? "✕ Fermer" : "☰ Menu Admin"}
      </button>

      {/* Sidebar */}
      <aside style={{ ...styles.sidebar, transform: mobileOpen ? "translateX(0)" : undefined }} className={`admin-sidebar ${mobileOpen ? "open" : ""}`}>
        <div style={styles.sidebarLogo}>Administration</div>
        <nav style={styles.sidenav}>
          {links.map((l) => {
            const isActive = pathname === l.href;
            return (
              <Link 
                key={l.href} 
                href={l.href} 
                onClick={() => setMobileOpen(false)}
                style={{ 
                  ...styles.sidelink, 
                  background: isActive ? "#2d3748" : "transparent", 
                  color: isActive ? "#fff" : "#d1d5db" 
                }}
              >
                {l.label}
              </Link>
            );
          })}
          <Link href="/" style={{ ...styles.sidelink, marginTop: "auto", color: "#9ca3af" }}>
            ← Site public
          </Link>
        </nav>
      </aside>

      {/* Fond sombre cliquable sur mobile quand le menu est ouvert */}
      {mobileOpen && (
        <div 
          onClick={() => setMobileOpen(false)}
          style={{
            position: "fixed", inset: 0, background: "rgba(0,0,0,0.5)", zIndex: 140, display: "none"
          }}
          className="admin-backdrop"
        />
      )}
    </>
  );
}

const styles = {
  sidebar: { width: 220, background: "#1f2328", display: "flex", flexDirection: "column", padding: "0 0 24px", flexShrink: 0 },
  sidebarLogo: { fontSize: 16, fontWeight: 800, color: "#fff", padding: "22px 20px 18px", borderBottom: "1px solid #374151" },
  sidenav: { display: "flex", flexDirection: "column", padding: "12px 12px", gap: 4, flex: 1 },
  sidelink: { padding: "9px 12px", borderRadius: 6, fontSize: 14, textDecoration: "none", fontWeight: 500, transition: "background .15s" },
};