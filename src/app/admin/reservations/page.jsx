"use client";
import { useState, useEffect, useCallback, useRef  } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAdminPermissions } from "@/components/AdminPermissionsProvider";

const STATUT_OPTIONS = [
  { value: "payee", label: "Payée" },
  { value: "en_attente", label: "En attente" },
  { value: "annulee", label: "Annulée" },
  { value: "expiree", label: "Expirée" },
];

const DEFAULT_SELECTED_STATUTS = ["payee", "en_attente", "annulee"];

function AdminLayout({ children, active }) {
  return (
    <div style={S.page}>
      <main style={S.main}>{children}</main>
    </div>
  );
}

// ── Modale de confirmation remboursement ────────────────────
function RefundModal({ reservation, onConfirm, onCancel, loading }) {
  const hasStripe = !!reservation?.stripe_payment_intent;
  return (
    <div style={M.overlay}>
      <div style={M.box}>
        <h2 style={M.title}>⚠️ Confirmer l'annulation</h2>
        <p style={M.text}>
          Vous allez annuler la réservation de <strong>{reservation?.client_prenom} {reservation?.client_nom}</strong>.
        </p>
        {hasStripe ? (
          <div className="alert alert-error" style={{ textAlign: "left", marginBottom: 16 }}>
            <strong>Remboursement Stripe</strong><br />
            Le montant de <strong>{parseFloat(reservation?.montant_total || 0).toFixed(2)} €</strong> sera remboursé
            automatiquement sur la carte du client. Le client recevra un email de confirmation de remboursement.
          </div>
        ) : (
          <div className="alert alert-success" style={{ textAlign: "left", marginBottom: 16 }}>
            Réservation guichet — aucun remboursement Stripe. À gérer manuellement si nécessaire.
          </div>
        )}
        <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
          <button className="btn btn-secondary" onClick={onCancel} disabled={loading}>Annuler</button>
          <button
            className="btn btn-danger"
            onClick={onConfirm}
            disabled={loading}
            style={{ minWidth: 160, justifyContent: "center" }}
          >
            {loading ? "Traitement…" : hasStripe ? "Confirmer & rembourser" : "Confirmer l'annulation"}
          </button>
        </div>
      </div>
    </div>
  );
}

const M = {
  overlay: { position: "fixed", inset: 0, background: "rgba(0,0,0,.55)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 1000 },
  box:     { background: "#fff", borderRadius: 10, padding: "32px 36px", maxWidth: 480, width: "90%", boxShadow: "0 20px 60px rgba(0,0,0,.3)" },
  title:   { fontSize: 18, fontWeight: 800, marginBottom: 14 },
  text:    { fontSize: 14, color: "#374151", marginBottom: 12 },
};

// ── Combobox à cases à cocher pour les statuts ────────────
function StatutMultiSelect({ options, selected, onChange, selectStyle }) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef(null);

  useEffect(() => {
    if (!open) return;
    function handleOutsideClick(e) {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", handleOutsideClick);
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, [open]);

  function toggleValue(val) {
    if (selected.includes(val)) {
      onChange(selected.filter((v) => v !== val));
    } else {
      onChange([...selected, val]);
    }
  }

  let summary = "Aucun statut";
  if (selected.length === options.length) {
    summary = "Tous les statuts";
  } else if (selected.length > 0) {
    summary = options
      .filter((o) => selected.includes(o.value))
      .map((o) => o.label)
      .join(", ");
  }

  return (
    <div ref={containerRef} style={{ position: "relative", flex: 1, minWidth: 190 }}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        style={{
          ...selectStyle,
          width: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8,
          cursor: "pointer",
          textAlign: "left",
        }}
      >
        <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
          {summary}
        </span>
        <span style={{ fontSize: 11, color: "#57606a", flexShrink: 0 }}>
          {open ? "▲" : "▼"}
        </span>
      </button>

      {open && (
        <div
          style={{
            position: "absolute",
            top: "calc(100% + 4px)",
            left: 0,
            right: 0,
            minWidth: 210,
            background: "#fff",
            border: "1px solid #d1d5db",
            borderRadius: 6,
            boxShadow: "0 10px 25px rgba(0,0,0,.12)",
            padding: "8px 0",
            zIndex: 50,
          }}
        >
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              padding: "4px 12px 8px",
              borderBottom: "1px solid #f3f4f6",
              fontSize: 12,
            }}
          >
            <button
              type="button"
              onClick={() => onChange(options.map((o) => o.value))}
              style={{ background: "none", border: "none", color: "#3b82d4", fontWeight: 600, cursor: "pointer", padding: 0 }}
            >
              Tout cocher
            </button>
            <button
              type="button"
              onClick={() => onChange([])}
              style={{ background: "none", border: "none", color: "#57606a", fontWeight: 600, cursor: "pointer", padding: 0 }}
            >
              Tout décocher
            </button>
          </div>

          {options.map((opt) => {
            const checked = selected.includes(opt.value);
            return (
              <label
                key={opt.value}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 8,
                  padding: "7px 12px",
                  fontSize: 14,
                  cursor: "pointer",
                  background: checked ? "#f9fafb" : "transparent",
                }}
              >
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => toggleValue(opt.value)}
                  style={{ cursor: "pointer" }}
                />
                <span>{opt.label}</span>
              </label>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default function AdminReservationsPage() {
  const permissions = useAdminPermissions();
  const router = useRouter();
  const [reservations, setReservations]     = useState([]);
  const [shows, setShows]                   = useState([]);
  const [filterShow, setFilterShow]         = useState("");
  const [filterSeance, setFilterSeance]     = useState("");
  const [selectedStatuts, setSelectedStatuts] = useState(DEFAULT_SELECTED_STATUTS);
  const [search, setSearch]                 = useState("");
  const [loading, setLoading]               = useState(true);
  const [msg, setMsg]                       = useState(null);
  // Modale remboursement
  const [refundTarget, setRefundTarget]     = useState(null); // réservation cible
  const [refundLoading, setRefundLoading]   = useState(false);

  // 🛑 BLOCAGE DE SÉCURITÉ : Si l'utilisateur tape l'URL sans avoir le droit
  if (!permissions?.manage_reservations) {
    return (
      <div style={{ textAlign: "center", padding: "100px 20px" }}>
        <h1 style={{ fontSize: 24, fontWeight: 800, marginBottom: 16, color: "#dc2626" }}>
          Accès refusé 🛑
        </h1>
        <p style={{ color: "#57606a", marginBottom: 24 }}>
          Vous n'avez pas la permission de gérer les réservations.
        </p>
        <Link href="/admin" className="btn btn-secondary">
          Retour au tableau de bord
        </Link>
      </div>
    );
  }

  useEffect(() => {
    fetch("/api/admin/spectacles")
      .then((r) => { if (r.status === 401) { router.push("/connexion"); throw new Error("401"); } return r.json(); })
      .then((d) => setShows(Array.isArray(d) ? d : []))
      .catch(() => {});
  }, [router]);

  // Séances du spectacle sélectionné (le filtre séance n'a de sens que pour un spectacle précis)
  const seancesDuSpectacle = shows.find((s) => String(s.id) === filterShow)?.seances || [];

  // Paramètres communs à la liste et aux exports
  function filtresQuery(extra = {}) {
    const p = new URLSearchParams(extra);
    if (filterShow) p.set("spectacle_id", filterShow);
    if (filterShow && filterSeance) p.set("seance_id", filterSeance);
    const s = p.toString();
    return s ? `?${s}` : "";
  }

  const loadReservations = useCallback(async () => {
    setLoading(true);
    const p = new URLSearchParams();
    if (filterShow) p.set("spectacle_id", filterShow);
    if (filterShow && filterSeance) p.set("seance_id", filterSeance);
    if (selectedStatuts.length > 0 && selectedStatuts.length < STATUT_OPTIONS.length) {
      p.set("statuts", selectedStatuts.join(","));
    }
    const qs = p.toString() ? `?${p.toString()}` : "";
    const res = await fetch(`/api/admin/reservations${qs}`);
    if (res.status === 401) { router.push("/connexion"); return; }
    const data = await res.json();
    setReservations(Array.isArray(data) ? data : []);
    setLoading(false);
  }, [filterShow, filterSeance, router]);

  useEffect(() => { loadReservations(); }, [loadReservations]);

  // ── Annulation simple (sans remboursement Stripe) ──────────
  async function handleSimpleCancel(reservation) {
    const payeeEnLigne = reservation.statut === "payee" && !!reservation.stripe_payment_intent;
    const question = payeeEnLigne
      ? "ATTENTION : cette réservation a été payée en ligne. L'annuler ici NE REMBOURSE PAS le client (utilisez « Rembourser » pour cela).\n\nAnnuler quand même, sans remboursement ? Un email sera envoyé au client."
      : "Annuler cette réservation ? Un email sera envoyé au client.";
    if (!confirm(question)) return;
    const res = await fetch(`/api/admin/reservations/${reservation.id}${payeeEnLigne ? "?sans_remboursement=1" : ""}`, { method: "DELETE" });
    if (res.ok) {
      setMsg({ type: "success", text: payeeEnLigne ? "Réservation annulée (sans remboursement)." : "Réservation annulée." });
      loadReservations();
    } else {
      setMsg({ type: "error", text: "Erreur lors de l'annulation." });
    }
  }

  // ── Remboursement Stripe + annulation ──────────────────────
  async function handleRefund() {
    if (!refundTarget) return;
    setRefundLoading(true);
    try {
      const res = await fetch(`/api/admin/reservations/${refundTarget.id}/rembourser`, { method: "POST" });
      const data = await res.json();
      if (data.success) {
        setMsg({ type: "success", text: data.message });
        setRefundTarget(null);
        loadReservations();
      } else {
        setMsg({ type: "error", text: data.error || "Erreur lors du remboursement." });
      }
    } catch {
      setMsg({ type: "error", text: "Erreur réseau." });
    } finally {
      setRefundLoading(false);
    }
  }

  function exportCSV() {
    window.location.href = `/api/admin/reservations${filtresQuery({ format: "csv" })}`;
  }

  function exportPlacementPDF() {
    if (!filterShow) {
      setMsg({ type: "error", text: "Sélectionnez un spectacle pour exporter le placement." });
      return;
    }
    window.location.href = `/api/admin/reservations${filtresQuery({ format: "pdf-placement" })}`;
  }

  function useIsMobile(breakpoint = 640) {
    const [isMobile, setIsMobile] = useState(false);

    useEffect(() => {
      const check = () => setIsMobile(window.innerWidth <= breakpoint);
      check();
      window.addEventListener("resize", check);
      return () => window.removeEventListener("resize", check);
    }, [breakpoint]);

    return isMobile;
  }

  function formatBreakdown(items, separator = " · ") {
    const parts = items
      .map(({ count, singular, plural }) => {
        if (count <= 0) return null;
        const word = count > 1 ? plural : singular;
        return `${count} ${word}`;
      })
      .filter(Boolean);

    return parts.length > 0 ? parts.join(separator) : "0";
  }

  const filtered = reservations.filter((r) => {
    const s = search.toLowerCase();
    const matchSearch = !s
      || r.client_nom.toLowerCase().includes(s)
      || r.client_prenom.toLowerCase().includes(s)
      || r.client_email.toLowerCase().includes(s)
      || (r.client_telephone || "").includes(s);
    // const matchStatut = !filterStatut || r.statut === filterStatut;
    const matchStatut = selectedStatuts.includes(r.statut);
    return matchSearch && matchStatut;
  });

  const totalMontant = filtered.filter((r) => r.statut === "payee").reduce((sum, r) => sum + parseFloat(r.montant_total), 0);
  const totalResPayee = filtered.filter((r) => r.statut === "payee");
  const totalResEnAtt = filtered.filter((r) => r.statut === "en_attente");
  const totalResAnnul = filtered.filter((r) => r.statut === "annulee");
  const totalResExpir = filtered.filter((r) => r.statut === "expiree");


  const statutColor = { payee: "badge-green", en_attente: "badge-orange", annulee: "badge-red", expiree: "badge-gray" };
  const statutLabel = { payee: "Payée", en_attente: "En attente", annulee: "Annulée", expiree: "Expirée" };

  const countPlaces = (list) =>
    list.reduce(
      (s, r) => s + (r.nb_adultes || 0) + (r.nb_reduits || 0) + (r.nb_pmr || 0),
      0
  );

  const isMobile = useIsMobile();

  return (
    <AdminLayout active="reservations">
      {/* Modale remboursement */}
      {refundTarget && (
        <RefundModal
          reservation={refundTarget}
          onConfirm={handleRefund}
          onCancel={() => setRefundTarget(null)}
          loading={refundLoading}
        />
      )}

      <div style={S.topbar}>
        <h1 style={S.pageTitle}>Réservations</h1>
        <div style={{ display: "flex", gap: 8 }}>
          <button
            className="btn btn-secondary"
            onClick={exportPlacementPDF}
            title={filterShow ? "Exporter le placement PDF" : "Sélectionnez un spectacle"}
            style={{ opacity: filterShow ? 1 : 0.5 }}
          >
            🖨 Placement PDF
          </button>
          <button className="btn btn-secondary" onClick={exportCSV}>⬇ Export CSV</button>
        </div>
      </div>

      {msg && (
        <div className={`alert alert-${msg.type}`} style={{ marginBottom: 16 }}>
          {msg.text}
          <button onClick={() => setMsg(null)} style={{ background: "none", border: "none", cursor: "pointer", marginLeft: 8, fontWeight: 700 }}>×</button>
        </div>
      )}

      {/* Filtres */}
      <div style={S.filters}>
        <input
          placeholder="Rechercher nom, prénom, email, téléphone…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          style={S.searchInput}
        />
        <select value={filterShow} onChange={(e) => { setFilterShow(e.target.value); setFilterSeance(""); }} style={S.select}>
          <option value="">Tous les spectacles</option>
          {shows.map((s) => <option key={s.id} value={s.id}>{s.titre}</option>)}
        </select>
        <select
          value={filterSeance}
          onChange={(e) => setFilterSeance(e.target.value)}
          style={{ ...S.select, opacity: filterShow ? 1 : 0.5 }}
          disabled={!filterShow}
          title={filterShow ? "Filtrer sur une séance" : "Sélectionnez d'abord un spectacle"}
        >
          <option value="">Toutes les séances</option>
          {seancesDuSpectacle.map((se) => (
            <option key={se.id} value={se.id}>
              {new Date(se.date_heure).toLocaleString("fr-FR", { weekday: "short", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" })}
            </option>
          ))}
        </select>
        <StatutMultiSelect
          options={STATUT_OPTIONS}
          selected={selectedStatuts}
          onChange={setSelectedStatuts}
          selectStyle={S.select}
        />
      </div>

      {/* Stats */}
      <div
        style={{
          ...S.stats,
          flexDirection: isMobile ? "column" : "row",
          gap: isMobile ? 10 : 16,
        }}
      >
        <div style={{ ...S.stat, padding: isMobile ? "12px 14px" : "14px 20px" }}>
          <div
            style={{
              ...S.statVal,
              fontSize: isMobile ? 15 : 20,
              whiteSpace: isMobile ? "pre-line" : "normal",
            }}
          >
            {formatBreakdown(
              [
                { count: totalResPayee.length, singular: "payée", plural: "payées" },
                { count: totalResEnAtt.length, singular: "en attente", plural: "en attente" },
                { count: totalResAnnul.length, singular: "annulée", plural: "annulées" },
                { count: totalResExpir.length, singular: "expirée", plural: "expirées" },
              ],
              isMobile ? "\n" : " · "
            )}
          </div>
          <div style={{ ...S.statLbl, fontSize: isMobile ? 11 : 12 }}>Réservations</div>
        </div>

        <div style={{ ...S.stat, padding: isMobile ? "12px 14px" : "14px 20px" }}>
          <div
            style={{
              ...S.statVal,
              fontSize: isMobile ? 15 : 20,
              whiteSpace: isMobile ? "pre-line" : "normal",
            }}
          >
            {formatBreakdown(
              [
                { count: countPlaces(totalResPayee), singular: "payée", plural: "payées" },
                { count: countPlaces(totalResEnAtt), singular: "en attente", plural: "en attente" },
                { count: countPlaces(totalResAnnul), singular: "annulée", plural: "annulées" },
                { count: countPlaces(totalResExpir), singular: "expirée", plural: "expirées" },
              ],
              isMobile ? "\n" : " · "
            )}
          </div>
          <div style={{ ...S.statLbl, fontSize: isMobile ? 11 : 12 }}>Places</div>
        </div>

        <div style={{ ...S.stat, padding: isMobile ? "12px 14px" : "14px 20px" }}>
          <div style={{ ...S.statVal, fontSize: isMobile ? 16 : 20 }}>
            {totalMontant.toFixed(2)} €
          </div>
          <div style={{ ...S.statLbl, fontSize: isMobile ? 11 : 12 }}>Encaissé (payées)</div>
        </div>
      </div>

      {/* Tableau */}
      {loading ? (
        <p style={{ color: "#57606a" }}>Chargement…</p>
      ) : filtered.length === 0 ? (
        <div style={S.empty}>Aucune réservation trouvée.</div>
      ) : (
        <div style={S.tableWrap}>
          <table style={S.table}>
            <thead>
              <tr>
                {["Client", "Contact", "Spectacle", "Places", "Total", "Statut", "Date", "Actions"].map((h) => (
                  <th key={h} style={S.th}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filtered.map((r) => (
                <tr key={r.id} style={{ ...S.tr, opacity: r.statut === "annulee" || r.statut === "expiree"  ? 0.55 : 1 }}>

                  {/* Client */}
                  <td style={S.td}>
                    <strong>{r.client_prenom} {r.client_nom}</strong>
                  </td>

                  {/* Contact : email + téléphone */}
                  <td style={S.td}>
                    <div style={{ fontSize: 12 }}>{r.client_email}</div>
                    {r.client_telephone && (
                      <div style={{ fontSize: 12, color: "#57606a", marginTop: 2 }}>📞 {r.client_telephone}</div>
                    )}
                  </td>

                  {/* Spectacle */}
                  <td style={S.td}>
                    {r.spectacle_titre}
                    <br />
                    <span style={{ fontSize: 11, color: "#9ca3af" }}>
                      {new Date(r.date_heure).toLocaleDateString("fr-FR")}
                    </span>
                  </td>

                  {/* Places */}
                  <td style={S.td}>
                    <span style={{ fontSize: 12 }}>
                      {r.nb_adultes > 0 && `${r.nb_adultes} Ad `}
                      {r.nb_reduits > 0 && `${r.nb_reduits} Rd `}
                      {r.nb_pmr > 0    && `${r.nb_pmr} PMR`}
                    </span>
                    <span style={{ fontSize: 11, color: "#9ca3af", display: "block" }}>
                      {r.nb_adultes + r.nb_reduits + r.nb_pmr} place(s)
                    </span>
                  </td>

                  {/* Total */}
                  <td style={S.td}>
                    <strong>{parseFloat(r.montant_total).toFixed(2)} €</strong>
                    {r.stripe_refund_id && (
                      <span style={{ display: "block", fontSize: 10, color: "#dc2626", marginTop: 2 }}>
                        Remboursé
                      </span>
                    )}
                  </td>

                  {/* Statut */}
                  <td style={S.td}>
                    <span className={`badge ${statutColor[r.statut] || "badge-blue"}`}>
                      {statutLabel[r.statut] || r.statut}
                    </span>
                  </td>

                  {/* Date création */}
                  <td style={S.td}>{new Date(r.created_at).toLocaleDateString("fr-FR")}</td>

                  {/* Actions */}
                  <td style={S.td}>
                    {r.statut !== "annulee" && r.statut !== "expiree" && (
                      <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                        {/* Remboursement Stripe (seulement si paiement en ligne) */}
                        {r.statut === "payee" && r.stripe_payment_intent && (
                          <button
                            className="btn btn-danger"
                            style={{ padding: "3px 9px", fontSize: 11 }}
                            onClick={() => setRefundTarget(r)}
                          >
                            💳 Rembourser
                          </button>
                        )}
                        {/* Annulation simple (guichet ou en attente) */}
                        <button
                          className="btn btn-secondary"
                          style={{ padding: "3px 9px", fontSize: 11 }}
                          onClick={() => handleSimpleCancel(r)}
                        >
                          {r.statut === "payee" && r.stripe_payment_intent ? "Annuler sans remb." : "Annuler"}
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </AdminLayout>
  );
}

const S = {
  page: { display: "flex", minHeight: "100vh", background: "#f7f8fa" },
  sidebar: { width: 220, background: "#1f2328", display: "flex", flexDirection: "column", padding: "0 0 24px", flexShrink: 0 },
  sidebarLogo: { fontSize: 16, fontWeight: 800, color: "#fff", padding: "22px 20px 18px", borderBottom: "1px solid #374151" },
  sidenav: { display: "flex", flexDirection: "column", padding: "12px 12px", gap: 4, flex: 1 },
  sidelink: { padding: "9px 12px", borderRadius: 6, fontSize: 14, color: "#d1d5db", textDecoration: "none", fontWeight: 500 },
  sidelinkActive: { padding: "9px 12px", borderRadius: 6, fontSize: 14, color: "#fff", textDecoration: "none", fontWeight: 600, background: "#374151" },
  main: { flex: 1, padding: "32px 40px", overflow: "auto" },
  topbar: { display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 20 },
  pageTitle: { fontSize: 22, fontWeight: 800 },
  filters: { display: "flex", gap: 12, marginBottom: 20, flexWrap: "wrap" },
  searchInput: { flex: 2, minWidth: 200, padding: "9px 13px", border: "1px solid #d1d5db", borderRadius: 5, fontSize: 14, outline: "none" },
  select: { flex: 1, minWidth: 160, padding: "9px 13px", border: "1px solid #d1d5db", borderRadius: 5, fontSize: 14, background: "#fff", outline: "none" },
  stats: { display: "flex", gap: 16, marginBottom: 20 },
  stat: { background: "#fff", border: "1px solid #e5e7eb", borderRadius: 8, padding: "14px 20px", flex: 1, textAlign: "center" },
  statVal: { fontSize: 20, fontWeight: 800, lineHeight: 1.3 },
  statLbl: { fontSize: 12, color: "#57606a", marginTop: 2 },
  tableWrap: { background: "#fff", border: "1px solid #e5e7eb", borderRadius: 10, overflow: "auto" },
  table: { width: "100%", borderCollapse: "collapse", fontSize: 13 },
  th: { background: "#f7f8fa", padding: "10px 12px", textAlign: "left", fontWeight: 600, fontSize: 11, letterSpacing: ".04em", textTransform: "uppercase", color: "#57606a", borderBottom: "1px solid #e5e7eb", whiteSpace: "nowrap" },
  tr: { borderBottom: "1px solid #f3f4f6" },
  td: { padding: "11px 12px", verticalAlign: "top" },
  empty: { background: "#fff", border: "1px solid #e5e7eb", borderRadius: 10, padding: "40px", textAlign: "center", color: "#57606a" },
};
