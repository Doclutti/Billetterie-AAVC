"use client";
import { useEffect, useState, Suspense, useCallback } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";

// ─── Utilitaire : télécharge / imprime un PDF base64 ──────────
// Ouvre le PDF dans un nouvel onglet → le navigateur propose
// la boîte de dialogue d'impression (imprimante physique ou "Enregistrer en PDF").
function openPDFForPrint(base64, filename) {
  const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
  const blob = new Blob([bytes], { type: "application/pdf" });
  const url = URL.createObjectURL(blob);

  // Ouvrir dans un nouvel onglet — le navigateur affiche son lecteur PDF
  // avec les options imprimer / enregistrer intégrées
  const win = window.open(url, "_blank");
  if (win) {
    // Sur certains navigateurs, appeler print() directement après l'ouverture
    // déclenche la boîte d'impression sans que l'utilisateur ait à chercher le bouton
    win.addEventListener("load", () => {
      try { win.print(); } catch (_) { /* certains navigateurs bloquent le print() cross-origin */ }
    });
  } else {
    // Si le popup est bloqué, fallback : télécharger le fichier
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
  }
  // Révoquer après un délai raisonnable
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

// ─── Bouton "Imprimer les billets" ────────────────────────────
function PrintTicketsButton({ reservationId, sessionId }) {
  const [loading, setLoading] = useState(false);
  const [error, setError]     = useState(null);
  const [done, setDone]       = useState(false);

  const handlePrint = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const url = `/api/billets/${reservationId}?session_id=${encodeURIComponent(sessionId)}`;
      const res = await fetch(url);
      if (!res.ok) { setError("Impossible de récupérer les billets."); return; }
      const { pdfs } = await res.json();
      for (const pdf of pdfs) {
        openPDFForPrint(pdf.data, pdf.filename);
      }
      setDone(true);
    } catch {
      setError("Erreur réseau. Veuillez réessayer.");
    } finally {
      setLoading(false);
    }
  }, [reservationId, sessionId]);

  if (done) {
    return (
      <button
        className="btn btn-secondary"
        style={BTN.base}
        onClick={handlePrint}
      >
        🖨 Réimprimer les billets
      </button>
    );
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 6 }}>
      <button
        className="btn btn-primary"
        style={{ ...BTN.base, background: "#1f2328", border: "none" }}
        onClick={handlePrint}
        disabled={loading}
      >
        {loading ? "Génération en cours…" : "🖨 Imprimer / Enregistrer en PDF"}
      </button>
      {error && <p style={{ fontSize: 12, color: "#dc2626", margin: 0 }}>{error}</p>}
      <p style={{ fontSize: 11, color: "#9ca3af", margin: 0 }}>
        Ouvre chaque billet dans un nouvel onglet — imprimante ou "Enregistrer en PDF"
      </p>
    </div>
  );
}

const BTN = {
  base: { fontSize: 14, padding: "10px 20px", display: "inline-flex", alignItems: "center", gap: 8, justifyContent: "center", width: "100%" },
};

// ─── Contenu principal ────────────────────────────────────────
function ConfirmationContent() {
  const params    = useSearchParams();
  const sessionId = params.get("session_id");
  const [status, setStatus] = useState("loading");
  const [data, setData]     = useState(null);

  useEffect(() => {
    if (!sessionId) { setStatus("error"); return; }

    let attempts = 0;
    const poll = async () => {
      try {
        const res = await fetch(`/api/paiement/status?session_id=${sessionId}`);
        const d   = await res.json();
        if (d.statut === "payee") {
          setData(d);
          setStatus("success");
        } else if (attempts < 8) {
          attempts++;
          setTimeout(poll, 1500);
        } else {
          setData(d);
          setStatus("pending");
        }
      } catch {
        setStatus("success");
      }
    };
    poll();
  }, [sessionId]);

  if (status === "loading") {
    return (
      <div style={S.page}>
        <div style={S.box}>
          <div style={S.icon}>⏳</div>
          <h1 style={S.title}>Confirmation en cours…</h1>
          <p style={S.text}>Nous vérifions votre paiement, veuillez patienter.</p>
          <div style={S.loader} />
        </div>
      </div>
    );
  }

  // ── Grouper les places par rang (placement libre : un seul groupe, repéré par le numéro du billet) ──
  const byRang = {};
  for (const p of data?.places || []) {
    const groupe = p.bloc === "libre" ? "Placement libre" : `Rang ${p.rang}`;
    if (!byRang[groupe]) byRang[groupe] = [];
    byRang[groupe].push(p);
  }

  return (
    <div style={S.page}>
      <div style={S.box}>
        {status === "success" ? (
          <>
            <div style={S.icon}>🎉</div>
            <h1 style={S.title}>Réservation confirmée !</h1>
            <p style={S.text}>
              {data?.client_prenom ? `Bonjour ${data.client_prenom}, votre` : "Votre"} paiement a bien été enregistré.
            </p>

            {/* Places attribuées */}
            {Object.keys(byRang).length > 0 && (
              <div style={S.placesWrap}>
                <div style={S.placesTitle}>🎭 Vos places attribuées</div>
                {Object.entries(byRang).sort(([a], [b]) => a.localeCompare(b)).map(([rang, seats]) => (
                  <div key={rang} style={S.rangLine}>
                    <span style={S.rangLabel}>{rang}</span>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                      {seats.map((s, i) => (
                        <span key={i} style={S.seatBadge}>
                          {s.bloc === "libre" ? `N° ${s.numero_libre ?? "?"}` : `Siège ${s.numero}`}
                          <span style={{ fontSize: 10, opacity: .7, marginLeft: 4 }}>{s.type_tarif}</span>
                        </span>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Email envoyé */}
            <div className="alert alert-success" style={{ textAlign: "left", marginTop: 16 }}>
              📧 Vos billets PDF avec QR code ont été envoyés par email. Vérifiez vos spams si nécessaire.
            </div>

            {/* Bouton impression — uniquement si on a bien l'ID de réservation */}
            {data?.reservation_id && sessionId && (
              <div style={S.printSection}>
                <div style={S.printDivider}>
                  <span style={S.printDividerText}>ou</span>
                </div>
                <PrintTicketsButton
                  reservationId={data.reservation_id}
                  sessionId={sessionId}
                />
              </div>
            )}
          </>
        ) : (
          <>
            <div style={S.icon}>⏳</div>
            <h1 style={S.title}>Paiement en cours…</h1>
            <p style={S.text}>
              Votre paiement est en cours de traitement. Vous recevrez une confirmation par email dans quelques minutes.
            </p>
          </>
        )}

        <div style={S.actions}>
          <Link href="/" className="btn btn-primary">← Retour à l'accueil</Link>
          <Link href="/spectacles" className="btn btn-secondary">Voir d'autres spectacles</Link>
        </div>
      </div>
    </div>
  );
}

export default function ConfirmationPage() {
  return (
    <Suspense fallback={<div style={{ display: "flex", alignItems: "center", justifyContent: "center", minHeight: "50vh" }}>Chargement…</div>}>
      <ConfirmationContent />
    </Suspense>
  );
}

const S = {
  page:        { display: "flex", alignItems: "center", justifyContent: "center", minHeight: "70vh", padding: 24, background: "#f7f8fa" },
  box:         { background: "#fff", border: "1px solid #e5e7eb", borderRadius: 12, padding: "48px 40px", maxWidth: 560, width: "100%", textAlign: "center" },
  icon:        { fontSize: 56, marginBottom: 16 },
  title:       { fontSize: 26, fontWeight: 800, marginBottom: 10 },
  text:        { fontSize: 15, color: "#57606a", lineHeight: 1.7, marginBottom: 4 },
  loader:      { width: 36, height: 36, border: "3px solid #e5e7eb", borderTopColor: "#3b82d4", borderRadius: "50%", animation: "spin 1s linear infinite", margin: "20px auto" },
  placesWrap:  { background: "#f7f8fa", border: "1px solid #e5e7eb", borderRadius: 8, padding: "14px 18px", marginTop: 20, textAlign: "left" },
  placesTitle: { fontSize: 12, fontWeight: 700, textTransform: "uppercase", letterSpacing: ".07em", color: "#57606a", marginBottom: 12 },
  rangLine:    { display: "flex", alignItems: "center", gap: 12, marginBottom: 8, flexWrap: "wrap" },
  rangLabel:   { fontSize: 13, fontWeight: 700, minWidth: 60 },
  seatBadge:   { display: "inline-flex", alignItems: "center", background: "#1f2328", color: "#fff", fontSize: 12, fontWeight: 600, padding: "3px 10px", borderRadius: 20 },
  printSection: { marginTop: 20 },
  printDivider: { position: "relative", textAlign: "center", marginBottom: 16 },
  printDividerText: { background: "#fff", padding: "0 12px", fontSize: 12, color: "#9ca3af", position: "relative", zIndex: 1 },
  actions:     { display: "flex", gap: 12, justifyContent: "center", marginTop: 24, flexWrap: "wrap" },
};
