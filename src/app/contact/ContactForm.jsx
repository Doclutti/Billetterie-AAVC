"use client";
import { useState } from "react";

export default function ContactForm() {
  const [form, setForm] = useState({ nom: "", email: "", sujet: "", message: "" });
  const [status, setStatus] = useState(null); // 'loading', 'success', 'error'

  const handleSubmit = async (e) => {
    e.preventDefault();
    setStatus("loading");
    try {
      const res = await fetch("/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      if (res.ok) {
        setStatus("success");
        setForm({ nom: "", email: "", sujet: "", message: "" });
      } else {
        setStatus("error");
      }
    } catch {
      setStatus("error");
    }
  };

  if (status === "success") {
    return (
      <div style={{ textAlign: "center", padding: "40px 0" }}>
        <div style={{ fontSize: 48, marginBottom: 16 }}>✅</div>
        <h2 style={{ fontSize: 24, fontWeight: 800, margin: "0 0 10px" }}>Message envoyé !</h2>
        <p style={{ color: "#57606a" }}>Nous avons bien reçu votre demande. Nous vous répondrons par email dans les plus brefs délais.</p>
        <button className="btn btn-secondary" onClick={() => setStatus(null)} style={{ marginTop: 20 }}>Envoyer un autre message</button>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <h2 style={{ fontSize: 20, fontWeight: 700, margin: "0 0 8px" }}>Envoyez-nous un message</h2>
      
      {status === "error" && <div className="alert alert-error">Une erreur est survenue, veuillez réessayer.</div>}

      <div style={{ display: "flex", gap: 16, flexWrap: "wrap" }}>
        <div className="field" style={{ flex: 1 }}>
          <label>Votre nom *</label>
          <input required value={form.nom} onChange={e => setForm({...form, nom: e.target.value})} placeholder="Jean Dupont" />
        </div>
        <div className="field" style={{ flex: 1 }}>
          <label>Votre email *</label>
          <input required type="email" value={form.email} onChange={e => setForm({...form, email: e.target.value})} placeholder="jean@exemple.fr" />
        </div>
      </div>

      <div className="field">
        <label>Sujet *</label>
        <input required value={form.sujet} onChange={e => setForm({...form, sujet: e.target.value})} placeholder="Ex: Question sur un spectacle" />
      </div>

      <div className="field">
        <label>Message *</label>
        <textarea required rows={5} value={form.message} onChange={e => setForm({...form, message: e.target.value})} placeholder="Comment pouvons-nous vous aider ?" style={{ width: "100%", padding: 10, borderRadius: 6, border: "1px solid #d1d5db" }} />
      </div>

      <button type="submit" className="btn btn-primary" disabled={status === "loading"} style={{ alignSelf: "flex-start", padding: "12px 24px" }}>
        {status === "loading" ? "Envoi en cours..." : "✉️ Envoyer le message"}
      </button>
    </form>
  );
}