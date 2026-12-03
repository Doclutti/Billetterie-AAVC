// src/app/scanner/login/page.jsx
// Même authentification que le site : les comptes sont ceux de la table "users".
// L'accès au scan dépend de la permission "scan_tickets" du rôle ; sinon un message d'erreur s'affiche.
"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import InstallerScanner from "@/components/InstallerScanner";

export default function ScannerLoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  async function handleSubmit(e) {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });

      const data = await res.json();

      if (!(res.ok && data.success)) {
        setError(data.error || "Email ou mot de passe incorrect.");
        return;
      }

      // Identifiants valides : le compte a-t-il le droit de scanner ?
      const droit = await fetch("/api/scanner/auth/me");
      if (droit.ok) {
        router.push("/scanner");
      } else {
        const d = await droit.json().catch(() => ({}));
        await fetch("/api/auth/logout", { method: "POST" });
        setError(d.error || "Vous n'avez pas les droits pour accéder à l'application de scan.");
      }
    } catch {
      setError("Erreur de connexion au serveur.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div style={S.container}>
      <div style={S.card}>
        <div style={S.header}>
          <div style={S.logoBadge}>🎟️</div>
          <h1 style={S.title}>Contrôle des Billets</h1>
          <p style={S.subtitle}>Application Ouvreur & Contrôleur PWA</p>
        </div>

        {error && <div style={S.errorBox}>{error}</div>}

        <form onSubmit={handleSubmit} style={S.form}>
          <div style={S.inputGroup}>
            <label style={S.label}>Email professionnel</label>
            <input
              type="email"
              required
              autoCapitalize="none"
              autoCorrect="off"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="ouvreur@exemple.fr"
              style={S.input}
            />
          </div>

          <div style={S.inputGroup}>
            <label style={S.label}>Mot de passe</label>
            <input
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              style={S.input}
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            style={{
              ...S.submitBtn,
              opacity: loading ? 0.7 : 1,
              cursor: loading ? "wait" : "pointer",
            }}
          >
            {loading ? "Connexion en cours…" : "Ouvrir le Scanner"}
          </button>
        </form>

        <div style={S.footer}>
          <p style={S.helpText}>
            Utilisez votre compte du site. Accès réservé aux membres de l'organisation autorisés à scanner.
          </p>
          <InstallerScanner style={{ textAlign: "left", marginTop: 12 }} />
        </div>
      </div>
    </div>
  );
}

const S = {
  container: {
    minHeight: "100vh",
    background: "#0a0e17",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    padding: "20px 16px",
    fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
    color: "#f3f4f6",
  },
  card: {
    width: "100%",
    maxWidth: 420,
    background: "#111827",
    border: "1px solid #1f2937",
    borderRadius: 16,
    padding: "32px 24px",
    boxShadow: "0 20px 40px rgba(0,0,0,0.6)",
  },
  header: {
    textAlign: "center",
    marginBottom: 24,
  },
  logoBadge: {
    fontSize: 42,
    marginBottom: 10,
    filter: "drop-shadow(0 0 12px rgba(192, 57, 43, 0.4))",
  },
  title: {
    fontSize: 22,
    fontWeight: 800,
    color: "#ffffff",
    letterSpacing: "-0.02em",
    margin: "0 0 4px",
  },
  subtitle: {
    fontSize: 13,
    color: "#9ca3af",
    margin: 0,
  },
  errorBox: {
    background: "rgba(239, 68, 68, 0.15)",
    border: "1px solid #ef4444",
    color: "#fca5a5",
    padding: "12px 14px",
    borderRadius: 8,
    fontSize: 13,
    marginBottom: 20,
    textAlign: "center",
  },
  form: {
    display: "flex",
    flexDirection: "column",
    gap: 18,
  },
  inputGroup: {
    display: "flex",
    flexDirection: "column",
    gap: 6,
  },
  label: {
    fontSize: 13,
    fontWeight: 600,
    color: "#d1d5db",
  },
  input: {
    background: "#1f2937",
    border: "1px solid #374151",
    borderRadius: 10,
    padding: "14px 16px",
    color: "#ffffff",
    fontSize: 16, // Évite le zoom auto sur iPhone Safari
    outline: "none",
  },
  submitBtn: {
    background: "#c0392b",
    color: "#ffffff",
    border: "none",
    borderRadius: 10,
    padding: "16px",
    fontSize: 16,
    fontWeight: 700,
    marginTop: 8,
    boxShadow: "0 4px 14px rgba(192, 57, 43, 0.4)",
    transition: "background 0.2s",
  },
  footer: {
    marginTop: 28,
    textAlign: "center",
    borderTop: "1px solid #1f2937",
    paddingTop: 18,
  },
  helpText: {
    fontSize: 12,
    color: "#6b7280",
    margin: "0 0 8px",
  },
  adminLink: {
    fontSize: 13,
    color: "#e28743",
    textDecoration: "none",
    fontWeight: 600,
  },
};
