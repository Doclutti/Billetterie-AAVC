"use client";
import { useState } from "react";
import Link from "next/link";

export default function MotDePasseOubliePage() {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const res = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      if (res.ok) {
        setSent(true);
      } else {
        const data = await res.json();
        setError(data.error || "Une erreur est survenue.");
      }
    } catch {
      setError("Erreur réseau.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div style={S.page}>
      <div style={S.box}>
        <div style={S.logo}>🔑</div>
        <h1 style={S.title}>Mot de passe oublié</h1>

        {sent ? (
          <div style={{ textAlign: "center" }}>
            <p style={{ fontSize: 14, color: "#374151", lineHeight: 1.6, marginBottom: 24 }}>
              Si un compte est associé à <strong>{email}</strong>, vous allez recevoir un email contenant un lien de réinitialisation (valable 1 heure).
            </p>
            <Link href="/connexion" className="btn btn-primary" style={S.btn}>
              Retour à la connexion
            </Link>
          </div>
        ) : (
          <>
            <p style={S.sub}>Saisissez votre email pour recevoir un lien de réinitialisation</p>
            {error && <div className="alert alert-error">{error}</div>}
            <form onSubmit={handleSubmit}>
              <div className="field">
                <label>Email</label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="marie@exemple.fr"
                  required
                  autoFocus
                />
              </div>
              <button type="submit" className="btn btn-primary" style={S.btn} disabled={loading}>
                {loading ? "Envoi en cours…" : "Envoyer le lien"}
              </button>
            </form>
            <div style={S.footer}>
              <Link href="/connexion" style={{ color: "#3b82d4", fontWeight: 600 }}>
                ← Retour à la connexion
              </Link>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

const S = {
  page:   { display: "flex", alignItems: "center", justifyContent: "center", minHeight: "70vh", padding: 24, background: "#f7f8fa" },
  box:    { background: "#fff", border: "1px solid #e5e7eb", borderRadius: 12, padding: "48px 40px", maxWidth: 420, width: "100%" },
  logo:   { fontSize: 40, textAlign: "center", marginBottom: 16 },
  title:  { fontSize: 24, fontWeight: 800, textAlign: "center", marginBottom: 8 },
  sub:    { fontSize: 13, color: "#57606a", textAlign: "center", marginBottom: 24 },
  btn:    { width: "100%", justifyContent: "center", padding: "12px 0", marginTop: 4, display: "inline-flex", textDecoration: "none" },
  footer: { textAlign: "center", marginTop: 20, fontSize: 13, color: "#57606a" },
};