"use client";
import { useState, useEffect, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";

function ResetForm() {
  const searchParams = useSearchParams();
  const token = searchParams.get("token");

  const [checking, setChecking] = useState(true);
  const [tokenValid, setTokenValid] = useState(false);

  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState(false);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!token) {
      setChecking(false);
      setTokenValid(false);
      return;
    }

    fetch(`/api/auth/reset-password?token=${encodeURIComponent(token)}`)
      .then((res) => {
        setTokenValid(res.ok);
        setChecking(false);
      })
      .catch(() => {
        setTokenValid(false);
        setChecking(false);
      });
  }, [token]);

  if (checking) {
    return (
      <div style={S.box}>
        <p style={{ textAlign: "center", color: "#57606a", fontSize: 14 }}>
          Vérification du lien en cours…
        </p>
      </div>
    );
  }

  if (!tokenValid && !success) {
    return (
      <div style={S.box}>
        <div style={S.logo}>⏱️</div>
        <h1 style={S.title}>Lien invalide ou expiré</h1>
        <p style={S.sub}>
          Ce lien de réinitialisation n'est plus valable (durée de validité dépassée ou déjà utilisé).
        </p>
        <Link href="/forgot-password" className="btn btn-primary" style={S.btn}>
          Faire une nouvelle demande
        </Link>
      </div>
    );
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");

    if (password.length < 8) {
      return setError("Le mot de passe doit contenir au moins 8 caractères.");
    }
    if (password !== confirm) {
      return setError("Les mots de passe ne correspondent pas.");
    }

    setLoading(true);
    try {
      const res = await fetch("/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, password }),
      });
      const data = await res.json();
      if (data.success) {
        setSuccess(true);
      } else {
        setError(data.error || "Impossible de réinitialiser le mot de passe.");
      }
    } catch {
      setError("Erreur réseau.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div style={S.box}>
      <div style={S.logo}>🔒</div>
      <h1 style={S.title}>Nouveau mot de passe</h1>

      {success ? (
        <div style={{ textAlign: "center" }}>
          <p style={{ fontSize: 14, color: "#16a34a", marginBottom: 24 }}>
            Votre mot de passe a été modifié avec succès !
          </p>
          <Link href="/connexion" className="btn btn-primary" style={S.btn}>
            Se connecter
          </Link>
        </div>
      ) : (
        <>
          <p style={S.sub}>Choisissez votre nouveau mot de passe</p>
          {error && <div className="alert alert-error">{error}</div>}
          <form onSubmit={handleSubmit}>
            <div className="field">
              <label>Nouveau mot de passe (8 caractères min.)</label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                required
                autoFocus
              />
            </div>
            <div className="field">
              <label>Confirmer le mot de passe</label>
              <input
                type="password"
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                placeholder="••••••••"
                required
              />
            </div>
            <button type="submit" className="btn btn-primary" style={S.btn} disabled={loading}>
              {loading ? "Enregistrement…" : "Valider le mot de passe"}
            </button>
          </form>
        </>
      )}
    </div>
  );
}

export default function ResetPasswordPage() {
  return (
    <div style={S.page}>
      <Suspense fallback={<div style={{ minHeight: "60vh" }} />}>
        <ResetForm />
      </Suspense>
    </div>
  );
}

const S = {
  page:  { display: "flex", alignItems: "center", justifyContent: "center", minHeight: "70vh", padding: 24, background: "#f7f8fa" },
  box:   { background: "#fff", border: "1px solid #e5e7eb", borderRadius: 12, padding: "48px 40px", maxWidth: 420, width: "100%" },
  logo:  { fontSize: 40, textAlign: "center", marginBottom: 16 },
  title: { fontSize: 24, fontWeight: 800, textAlign: "center", marginBottom: 8 },
  sub:   { fontSize: 13, color: "#57606a", textAlign: "center", marginBottom: 24 },
  btn:   { width: "100%", justifyContent: "center", padding: "12px 0", marginTop: 4, display: "inline-flex", textDecoration: "none" },
};