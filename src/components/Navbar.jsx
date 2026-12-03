"use client";
import { useState, useEffect, useRef } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";

export default function Navbar({ settings }) {
  const [open, setOpen]       = useState(false);
  const [session, setSession] = useState(null); // null=loading, {role,nom,...}|{role:null}
  const [dropOpen, setDropOpen] = useState(false);
  const pathname = usePathname();
  const router   = useRouter();
  const dropRef  = useRef(null);

  const links = [
    { href: "/", label: "Accueil" },
    { href: "/spectacles", label: "Spectacles" },
    { href: "/actualites", label: "Actualités" },
    { href: "/association", label: "L'association" },
    { href: "/contact", label: "Contact" },
  ];

  // Charger la session à chaque changement de page
  useEffect(() => {
    fetch("/api/auth/me")
      .then((r) => r.json())
      .then(setSession)
      .catch(() => setSession({ role: null }));
  }, [pathname]);

  // Fermer le dropdown quand on clique ailleurs
  useEffect(() => {
    function onClickOutside(e) {
      if (dropRef.current && !dropRef.current.contains(e.target)) setDropOpen(false);
    }
    document.addEventListener("mousedown", onClickOutside);
    return () => document.removeEventListener("mousedown", onClickOutside);
  }, []);

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    setSession({ role: null });
    setDropOpen(false);
    router.push("/");
    router.refresh();
  }

  const isConnected = !!session?.role; 
  const canAccessAdmin = session?.permissions?.access_admin === true; 
  const displayName = session?.prenom ? `${session.prenom}` : session?.nom ?? "";

  return (
    <header style={styles.header}>
      <div style={styles.inner}>
        {/* Logo */}
        <Link href="/" style={styles.logo} className="hide-on-mobile">🎭 {settings.site_titre || "AAVC - Cie Les Imprévus"}</Link>

        {/* Liens desktop */}
        <nav style={styles.nav} className="hide-on-mobile">
          {links.map((l) => (
            <Link key={l.href} href={l.href} style={{ ...styles.navLink, color: pathname === l.href ? "#fff" : "#9ca3af" }}>
              {l.label}
            </Link>
          ))}
        </nav>

        {/* Zone session */}
        <div style={styles.sessionZone} className="hide-on-mobile">
          {session === null ? null /* loading silencieux */ : isConnected ? (
            // ── Utilisateur connecté ──────────────────────────────
            <div ref={dropRef} style={{ position: "relative" }}>
              <button style={styles.avatarBtn} onClick={() => setDropOpen((v) => !v)}>
                <span style={styles.avatar}>{displayName.charAt(0).toUpperCase()}</span>
                <span style={styles.avatarName}>{displayName}</span>
                  {canAccessAdmin && <span style={styles.adminPill}>admin</span>}
                <span style={{ fontSize: 10, color: "#9ca3af", marginLeft: 2 }}>▾</span>
              </button>

              {dropOpen && (
                <div style={styles.dropdown}>
                  <div style={styles.dropHeader}>
                    <div style={{ fontWeight: 700, fontSize: 14 }}>{session.prenom} {session.nom}</div>
                    <div style={{ fontSize: 12, color: "#9ca3af" }}>{session.email}</div>
                  </div>
                  {canAccessAdmin && (
                    <Link href="/admin" style={styles.dropItem} onClick={() => setDropOpen(false)}>
                      ⚙️ Administration
                    </Link>
                  )}
                  <Link href="/mon-compte" style={styles.dropItem} onClick={() => setDropOpen(false)}>
                    👤 Mon compte
                  </Link>
                  <button style={{ ...styles.dropItem, ...styles.dropLogout }} onClick={handleLogout}>
                    Déconnexion
                  </button>
                </div>
              )}
            </div>
          ) : (
            // ── Non connecté ──────────────────────────────────────
            <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
              <Link href="/connexion" style={styles.loginLink}>Se connecter</Link>
              <Link href="/inscription" className="btn btn-primary" style={{ fontSize: 13, padding: "7px 16px" }}>
                Créer un compte
              </Link>
            </div>
          )}

          {/* Bouton Réserver (toujours visible) */}
          <Link href="/spectacles" className="btn btn-primary" style={{ fontSize: 13, marginLeft: 8 }}>
            Réserver
          </Link>
        </div>

        {/* Burger mobile */}
        <div className="show-on-mobile" style={{ width: '100%', justifyContent: 'flex-end' }}>
          <button style={styles.burger} onClick={() => setOpen(!open)} aria-label="Menu">
            <span style={styles.burgerBar} />
            <span style={styles.burgerBar} />
            <span style={styles.burgerBar} />
          </button>
        </div>
      </div>

      {/* Menu mobile */}
      {open && (
        <div style={styles.mobileMenu}>
          {links.map((l) => (
            <Link key={l.href} href={l.href} style={styles.mobileLink} onClick={() => setOpen(false)}>{l.label}</Link>
          ))}
          <div style={{ borderTop: "1px solid #333", paddingTop: 12, marginTop: 4, display: "flex", flexDirection: "column", gap: 8 }}>
            {isConnected ? (
              <>
                <span style={{ fontSize: 13, color: "#9ca3af" }}>Connecté : {displayName}</span>
                {canAccessAdmin && <Link href="/admin" style={styles.mobileLink} onClick={() => setOpen(false)}>⚙️ Administration</Link>}
                <Link href="/mon-compte" style={styles.mobileLink} onClick={() => setOpen(false)}>👤 Mon compte</Link>
                <button style={{ ...styles.mobileLink, background: "none", border: "none", textAlign: "left", cursor: "pointer", color: "#dc2626" }} onClick={() => { handleLogout(); setOpen(false); }}>Déconnexion</button>
              </>
            ) : (
              <>
                <Link href="/connexion" style={styles.mobileLink} onClick={() => setOpen(false)}>Se connecter</Link>
                <Link href="/inscription" style={{ ...styles.mobileLink, color: "#3b82d4" }} onClick={() => setOpen(false)}>Créer un compte</Link>
              </>
            )}
            <Link href="/spectacles" className="btn btn-primary" style={{ width: "100%", marginTop: 4 }} onClick={() => setOpen(false)}>Réserver</Link>
          </div>
        </div>
      )}
    </header>
  );
}

const styles = {
  header: { position: "sticky", top: 0, zIndex: 100, background: "#111", borderBottom: "1px solid #222" },
  inner: { maxWidth: 1100, margin: "0 auto", padding: "0 24px", height: 64, display: "flex", alignItems: "center", gap: 24, width: "100%",},
  logo: { fontSize: 18, fontWeight: 800, color: "#fff", letterSpacing: ".02em", textDecoration: "none", whiteSpace: "normal", maxWidth: "25vw", lineHeight: 1.2, flexShrink: 0 },
  nav: { display: "flex", gap: 24, flex: 1 },
  navLink: { fontSize: 14, fontWeight: 500, textDecoration: "none", transition: "color .15s" },
  sessionZone: { display: "flex", alignItems: "center", gap: 0, flexShrink: 0 },
  loginLink: { fontSize: 13, color: "#9ca3af", fontWeight: 500, padding: "6px 10px", textDecoration: "none" },
  avatarBtn: { display: "flex", alignItems: "center", gap: 7, background: "none", border: "none", cursor: "pointer", padding: "4px 8px", borderRadius: 6 },
  avatar: { width: 30, height: 30, borderRadius: "50%", background: "#3b82d4", color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 13, fontWeight: 700, flexShrink: 0 },
  avatarName: { fontSize: 13, color: "#e5e7eb", fontWeight: 500, maxWidth: 80, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
  adminPill: { fontSize: 10, background: "#7c5cd8", color: "#fff", padding: "1px 6px", borderRadius: 10, fontWeight: 700, letterSpacing: ".04em" },
  dropdown: { position: "absolute", top: "calc(100% + 8px)", right: 0, background: "#fff", border: "1px solid #e5e7eb", borderRadius: 8, minWidth: 200, boxShadow: "0 8px 32px rgba(0,0,0,.18)", overflow: "hidden", zIndex: 200 },
  dropHeader: { padding: "14px 16px", borderBottom: "1px solid #f3f4f6", background: "#f7f8fa" },
  dropItem: { display: "block", padding: "10px 16px", fontSize: 14, color: "#1f2328", textDecoration: "none", border: "none", background: "none", width: "100%", textAlign: "left", cursor: "pointer", fontFamily: "inherit" },
  dropLogout: { color: "#dc2626", borderTop: "1px solid #f3f4f6" },
  burger: { display: "flex", flexDirection: "column", gap: 5, background: "none", border: "none", cursor: "pointer", padding: 4, marginLeft: "auto" },
  burgerBar: { display: "block", width: 22, height: 2, background: "#fff", borderRadius: 2 },
  mobileMenu: { display: "flex", flexDirection: "column", background: "#111", padding: "12px 24px 20px", borderTop: "1px solid #222" },
  mobileLink: { color: "#d1d5db", padding: "11px 0", fontSize: 15, fontWeight: 500, borderBottom: "1px solid #222", textDecoration: "none", display: "block" },
};
