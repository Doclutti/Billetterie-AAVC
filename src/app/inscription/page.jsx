"use client";
import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { Suspense } from "react";

function InscriptionForm() {
  const router       = useRouter();
  const searchParams = useSearchParams();
  const redirect     = searchParams.get("redirect") || "/";

  const [form, setForm]       = useState({ prenom: "", nom: "", email: "", telephone: "", password: "", passwordConfirm: "" });
  const [errors, setErrors]   = useState({});
  const [loading, setLoading] = useState(false);

  const change = (f) => (e) => setForm((p) => ({ ...p, [f]: e.target.value }));
  const strongPasswordRegex = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&#])[A-Za-z\d@$!%*?&#]{8,}$/;

  function validate() {
    const e = {};
    if (!form.prenom.trim())    e.prenom    = "Le prénom est requis.";
    if (!form.nom.trim())       e.nom       = "Le nom est requis.";
    if (!form.email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email))
      e.email = "Email invalide.";
    if (!form.telephone.trim() || !/^[\d\s\+\-\(\)\.]{6,20}$/.test(form.telephone))
      e.telephone = "Numéro de téléphone invalide (obligatoire).";
    if (form.password.length < 8)
      e.password = "Minimum 8 caractères.";
    if (!strongPasswordRegex.test(form.password)) {
      e.password = "Le mot de passe doit contenir au moins 8 caractères, une majuscule, une minuscule, un chiffre et un caractère spécial." 
    }
    if (form.password !== form.passwordConfirm)
      e.passwordConfirm = "Les mots de passe ne correspondent pas.";
    return e;
  }

  async function handleSubmit(e) {
    e.preventDefault();
    const errs = validate();
    if (Object.keys(errs).length > 0) { setErrors(errs); return; }
    setErrors({});
    setLoading(true);
    try {
      const res  = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prenom:    form.prenom.trim(),
          nom:       form.nom.trim(),
          email:     form.email.trim(),
          telephone: form.telephone.trim(),
          password:  form.password,
        }),
      });
      const data = await res.json();
      if (data.success) {
        router.push(redirect);
        router.refresh();
      } else {
        setErrors({ global: data.error || "Erreur lors de la création du compte." });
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
        <h1 style={S.title}>Créer un compte</h1>
        <p style={S.sub}>Réservez en quelques clics, retrouvez vos billets</p>

        {errors.global && <div className="alert alert-error">{errors.global}</div>}

        <form onSubmit={handleSubmit}>
          <div style={{ display: "flex", gap: 12 }}>
            <div className="field" style={{ flex: 1 }}>
              <label>Prénom *</label>
              <input value={form.prenom} onChange={change("prenom")} placeholder="Marie" required />
              {errors.prenom && <span className="error">{errors.prenom}</span>}
            </div>
            <div className="field" style={{ flex: 1 }}>
              <label>Nom *</label>
              <input value={form.nom} onChange={change("nom")} placeholder="Dupont" required />
              {errors.nom && <span className="error">{errors.nom}</span>}
            </div>
          </div>

          <div className="field">
            <label>Email *</label>
            <input type="email" value={form.email} onChange={change("email")} placeholder="marie@exemple.fr" required />
            {errors.email && <span className="error">{errors.email}</span>}
          </div>

          <div className="field">
            <label>Téléphone *</label>
            <input type="tel" value={form.telephone} onChange={change("telephone")} placeholder="+33 6 12 34 56 78" required />
            {errors.telephone && <span className="error">{errors.telephone}</span>}
          </div>

          <div className="field">
            <label>Mot de passe *</label>
            <input type="password" value={form.password} onChange={change("password")} placeholder="Minimum 8 caractères" required />
            {errors.password && <span className="error">{errors.password}</span>}
          </div>

          <div className="field">
            <label>Confirmer le mot de passe *</label>
            <input type="password" value={form.passwordConfirm} onChange={change("passwordConfirm")} placeholder="••••••••" required />
            {errors.passwordConfirm && <span className="error">{errors.passwordConfirm}</span>}
          </div>

          <button type="submit" className="btn btn-primary" style={S.btn} disabled={loading}>
            {loading ? "Création…" : "Créer mon compte"}
          </button>
        </form>

        <div style={S.footer}>
          Déjà un compte ?{" "}
          <Link href={`/connexion?redirect=${encodeURIComponent(redirect)}`} style={{ color: "#3b82d4", fontWeight: 600 }}>
            Se connecter
          </Link>
        </div>
      </div>
    </div>
  );
}

export default function InscriptionPage() {
  return (
    <Suspense fallback={<div style={{ minHeight: "60vh" }} />}>
      <InscriptionForm />
    </Suspense>
  );
}

const S = {
  page:  { display: "flex", alignItems: "center", justifyContent: "center", minHeight: "70vh", padding: 24, background: "#f7f8fa" },
  box:   { background: "#fff", border: "1px solid #e5e7eb", borderRadius: 12, padding: "48px 40px", maxWidth: 460, width: "100%" },
  logo:  { fontSize: 40, textAlign: "center", marginBottom: 16 },
  title: { fontSize: 24, fontWeight: 800, textAlign: "center", marginBottom: 4 },
  sub:   { fontSize: 13, color: "#57606a", textAlign: "center", marginBottom: 24 },
  btn:   { width: "100%", justifyContent: "center", padding: "12px 0", marginTop: 4 },
  footer:{ textAlign: "center", marginTop: 20, fontSize: 13, color: "#57606a" },
};
