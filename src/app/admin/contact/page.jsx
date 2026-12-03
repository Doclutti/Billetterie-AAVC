"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useAdminPermissions } from "@/components/AdminPermissionsProvider";

function formatDate(iso) {
  return new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Paris" });
}

export default function AdminContactPage() {
  const permissions = useAdminPermissions();
  const [tickets, setTickets] = useState([]);
  const [activeTicketId, setActiveTicketId] = useState(null);
  const [conversation, setConversation] = useState(null); // { ticket, messages }
  const [replyText, setReplyText] = useState("");
  const [isSending, setIsSending] = useState(false);


  // Charger la liste
  const fetchTickets = () => {
    fetch("/api/admin/contact")
      .then(r => r.json())
      .then(data => setTickets(Array.isArray(data) ? data : []))
      .catch(() => setTickets([]));
  };

  useEffect(() => { 
    if (permissions?.manage_contacts) {
    fetchTickets(); 
   }
   }, [permissions?.manage_contacts]);

  // Charger une conversation
  useEffect(() => {
    if (!permissions?.manage_contacts || !activeTicketId) return;
    fetch(`/api/admin/contact?ticket_id=${activeTicketId}`)
      .then(r => r.json())
      .then(data => setConversation(data.ticket ? data : null));
  }, [permissions?.manage_contacts, activeTicketId]);

  if (!permissions?.manage_contacts) {
    return (
      <div style={{ textAlign: "center", padding: "100px 20px" }}>
        <h1 style={{ fontSize: 24, fontWeight: 800, marginBottom: 16, color: "#dc2626" }}>
          Accès refusé 🛑
        </h1>
        <p style={{ color: "#57606a", marginBottom: 24 }}>
          Vous n'avez pas la permission de gérer les messages des contacts.
        </p>
        <Link href="/admin" className="btn btn-secondary">
          Retour au tableau de bord
        </Link>
      </div>
    );
  }

  // Envoyer une réponse
  const handleReply = async (e) => {
    e.preventDefault();
    if (!replyText.trim()) return;
    setIsSending(true);

    const res = await fetch("/api/admin/contact", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ticket_id: activeTicketId, message: replyText })
    });

    if (res.ok) {
      setReplyText("");
      // Recharger la conversation et la liste (pour maj le statut)
      fetch(`/api/admin/contact?ticket_id=${activeTicketId}`).then(r => r.json()).then(setConversation);
      fetchTickets();
    }
    setIsSending(false);
  };

  // Clôturer le ticket
  const handleCloseTicket = async () => {
    await fetch("/api/admin/contact", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ticket_id: activeTicketId, statut: "traite" })
    });
    fetch(`/api/admin/contact?ticket_id=${activeTicketId}`).then(r => r.json()).then(setConversation);
    fetchTickets();
  };

  return (
    <div style={{ display: "flex", height: "calc(100vh - 60px)", background: "#f3f4f6" }}>
      
      {/* ── COLONNE DE GAUCHE : LISTE DES TICKETS ── */}
      <div style={{ width: 350, background: "#fff", borderRight: "1px solid #e5e7eb", display: "flex", flexDirection: "column" }}>
        <div style={{ padding: 20, borderBottom: "1px solid #e5e7eb", background: "#f9fafb" }}>
          <h2 style={{ fontSize: 18, fontWeight: 700, margin: 0 }}>Boîte de réception</h2>
        </div>
        
        <div style={{ overflowY: "auto", flex: 1 }}>
          {tickets.map(t => (
            <div 
              key={t.id} 
              onClick={() => setActiveTicketId(t.id)}
              style={{ padding: "16px 20px", borderBottom: "1px solid #f3f4f6", cursor: "pointer", background: activeTicketId === t.id ? "#eff6ff" : "#fff", transition: "0.2s" }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 6 }}>
                <span style={{ fontWeight: 600, fontSize: 14 }}>{t.nom}</span>
                <span style={{ fontSize: 11, color: "#9ca3af" }}>{formatDate(t.created_at)}</span>
              </div>
              <div style={{ fontSize: 13, color: "#374151", fontWeight: t.statut === 'nouveau' ? 700 : 400, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                {t.sujet}
              </div>
              <div style={{ marginTop: 8 }}>
                {t.statut === 'nouveau' && <span style={badgeStyle("#fee2e2", "#dc2626")}>Nouveau</span>}
                {t.statut === 'repondu' && <span style={badgeStyle("#e0e7ff", "#4f46e5")}>En attente client</span>}
                {t.statut === 'traite'  && <span style={badgeStyle("#dcfce7", "#16a34a")}>Traité</span>}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* ── COLONNE DE DROITE : CONVERSATION ── */}
      <div style={{ flex: 1, display: "flex", flexDirection: "column", background: "#fff" }}>
        {conversation ? (
          <>
            {/* Header Conversation */}
            <div style={{ padding: "20px 24px", borderBottom: "1px solid #e5e7eb", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <div>
                <h3 style={{ margin: "0 0 4px", fontSize: 18, fontWeight: 700 }}>{conversation.ticket.sujet}</h3>
                <div style={{ fontSize: 13, color: "#57606a" }}>De : <strong>{conversation.ticket.nom}</strong> ({conversation.ticket.email})</div>
              </div>
              {conversation.ticket.statut !== 'traite' && (
                <button onClick={handleCloseTicket} className="btn btn-secondary" style={{ background: "#f3f4f6" }}>✅ Marquer comme traité</button>
              )}
            </div>

            {/* Historique des messages */}
            <div style={{ flex: 1, overflowY: "auto", padding: 24, display: "flex", flexDirection: "column", gap: 16, background: "#f9fafb" }}>
              {conversation.messages.map(m => {
                const isAdmin = m.expediteur === 'admin';
                return (
                  <div key={m.id} style={{ alignSelf: isAdmin ? "flex-end" : "flex-start", maxWidth: "70%" }}>
                    <div style={{ fontSize: 11, color: "#9ca3af", marginBottom: 4, textAlign: isAdmin ? "right" : "left" }}>
                      {isAdmin ? "Vous (Admin)" : conversation.ticket.nom} — {formatDate(m.created_at)}
                    </div>
                    <div style={{ background: isAdmin ? "#3b82d4" : "#fff", color: isAdmin ? "#fff" : "#1f2937", padding: "12px 16px", borderRadius: 12, border: isAdmin ? "none" : "1px solid #e5e7eb", whiteSpace: "pre-wrap", fontSize: 14, lineHeight: 1.5, boxShadow: "0 1px 2px rgba(0,0,0,0.05)" }}>
                      {m.contenu}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Zone de saisie */}
            {conversation.ticket.statut !== 'traite' ? (
              <form onSubmit={handleReply} style={{ padding: 20, borderTop: "1px solid #e5e7eb", background: "#fff", display: "flex", gap: 12 }}>
                <textarea 
                  value={replyText} 
                  onChange={e => setReplyText(e.target.value)} 
                  placeholder="Écrire votre réponse (un email sera envoyé au client)..." 
                  rows={3} 
                  style={{ flex: 1, padding: 12, borderRadius: 8, border: "1px solid #d1d5db", resize: "none" }}
                  required
                />
                <button type="submit" className="btn btn-primary" disabled={isSending}>
                  {isSending ? "..." : "Envoyer"}
                </button>
              </form>
            ) : (
              <div style={{ padding: 20, background: "#f3f4f6", textAlign: "center", color: "#6b7280", borderTop: "1px solid #e5e7eb" }}>
                Ce ticket est clôturé. Aucun message ne peut être envoyé.
              </div>
            )}
          </>
        ) : (
          <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", color: "#9ca3af", fontSize: 16 }}>
            Sélectionnez un ticket pour afficher la conversation
          </div>
        )}
      </div>
      
    </div>
  );
}

const badgeStyle = (bg, color) => ({
  background: bg, color: color, fontSize: 11, fontWeight: 700, padding: "2px 8px", borderRadius: 12, textTransform: "uppercase"
});