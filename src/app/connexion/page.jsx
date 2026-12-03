"use client";
import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { Suspense } from "react";

function ConnexionForm() {
  const router       = useRouter();
  const searchParams = useSearchParams();
  const redirect     = searchParams.get("redirect") || "/";

  const [form, setForm]       = useState({ email: "", password: "" });
  const [errors, setErrors]   = useState({});
  const [loading, setLoading] = useState(false);

  const change = (f) => (e) => setForm((p) => ({ ...p, [f]: e.target.value }));

  async function handleSubmit(e) {
    e.preventDefault();
    setErrors({});
    setLoading(true);
    try {
      const res  = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const data = await res.json();
      if (data.success) {
        router.push(redirect);
        router.refresh();
      } else {
        setErrors({ global: data.error || "Identifiants incorrects." });
      }
    } catch {
      setErrors({ global: "Erreur réseau." });
    } finally {
      setLoading(false);
    }
  }

  return (
    <div style={S.page}>
      <div style={S.box}>
        <div style={S.logo}>🎭</div>
        <h1 style={S.title}>Se connecter</h1>
        <p style={S.sub}>Accédez à votre espace pour réserver</p>

        {errors.global && <div className="alert alert-error">{errors.global}</div>}

        <form onSubmit={handleSubmit}>
          <div className="field">
            <label>Email</label>
            <input type="email" value={form.email} onChange={change("email")} placeholder="marie@exemple.fr" required autoFocus />
          </div>
          <div className="field">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <label>Mot de passe</label>
              <Link href="/forgot-password" style={{ fontSize: 12, color: "#3b82d4", textDecoration: "none" }}>
                Mot de passe oublié ?
              </Link>
            </div>
            <input type="password" value={form.password} onChange={change("password")} placeholder="••••••••" required />
          </div>
          <button type="submit" className="btn btn-primary" style={S.btn} disabled={loading}>
            {loading ? "Connexion…" : "Se connecter"}
          </button>
        </form>

        <div style={S.footer}>
          Pas encore de compte ?{" "}
          <Link href={`/inscription?redirect=${encodeURIComponent(redirect)}`} style={{ color: "#3b82d4", fontWeight: 600 }}>
            Créer un compte
          </Link>
        </div>
      </div>
    </div>
  );
}

export default function ConnexionPage() {
  return (
    <Suspense fallback={<div style={{ minHeight: "60vh" }} />}>
      <ConnexionForm />
    </Suspense>
  );
}

const S = {
  page:  { display: "flex", alignItems: "center", justifyContent: "center", minHeight: "70vh", padding: 24, background: "#f7f8fa" },
  box:   { background: "#fff", border: "1px solid #e5e7eb", borderRadius: 12, padding: "48px 40px", maxWidth: 420, width: "100%" },
  logo:  { fontSize: 40, textAlign: "center", marginBottom: 16 },
  title: { fontSize: 24, fontWeight: 800, textAlign: "center", marginBottom: 4 },
  sub:   { fontSize: 13, color: "#57606a", textAlign: "center", marginBottom: 24 },
  btn:   { width: "100%", justifyContent: "center", padding: "12px 0", marginTop: 4 },
  footer:{ textAlign: "center", marginTop: 20, fontSize: 13, color: "#57606a" },
};
