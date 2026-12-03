// src/app/api/admin/reservations/route.js
import { query } from "@/lib/db";
import { NextResponse } from "next/server";
import { stringify } from "csv-stringify/sync";
import PDFDocument from "pdfkit";
import { logError } from "@/lib/logger";
import { checkPermission } from "@/lib/auth";
import { codePlace } from "@/lib/placementLibre";
import { libelleReglement } from "@/lib/reglement";


export async function GET(request) {
  // scan_tickets : la page "Plan de salle" recherche une réservation par nom
  const { error } = await checkPermission(["manage_reservations", "scan_tickets"]);
  if (error) return error;

  const { searchParams } = new URL(request.url);
  const format      = searchParams.get("format");       // csv | pdf-placement | json
  const spectacleId = searchParams.get("spectacle_id");
  const q           = searchParams.get("q");            // recherche nom/prénom/email
  const seanceBrute = searchParams.get("seance_id");    // filtre sur une séance (optionnel)
  const seanceId    = seanceBrute && /^\d+$/.test(seanceBrute) ? Number.parseInt(seanceBrute, 10) : null;
  if (seanceBrute && !(seanceId > 0)) {
    return NextResponse.json({ error: "Séance invalide" }, { status: 400 });
  }

  try {
    // ── Requête principale ──────────────────────────────────
    let sql = `
      SELECT r.id, r.client_nom, r.client_prenom, r.client_email,
             r.client_telephone,
             r.nb_adultes, r.nb_reduits, r.nb_pmr, r.montant_total,
             r.statut, r.created_at, r.stripe_payment_intent, r.stripe_refund_id, r.mode_reglement,
             s.titre AS spectacle_titre, se.date_heure, s.lieu
      FROM reservations r
      JOIN spectacles s ON s.id = r.spectacle_id
      JOIN seances se ON se.id = r.seance_id
    `;
    const params = [];
    const conditions = [];
    if (spectacleId) { params.push(spectacleId); conditions.push(`r.spectacle_id = $${params.length}`); }
    if (seanceId)    { params.push(seanceId);    conditions.push(`r.seance_id = $${params.length}`); }
    if (q)           { params.push(`%${q.toLowerCase()}%`); conditions.push(`(LOWER(r.client_nom) LIKE $${params.length} OR LOWER(r.client_prenom) LIKE $${params.length} OR LOWER(r.client_email) LIKE $${params.length})`); }
    if (conditions.length) sql += ` WHERE ${conditions.join(" AND ")}`;
    sql += ` ORDER BY r.created_at DESC`;

    const result = await query(sql, params);

    // ── Export CSV ──────────────────────────────────────────
    if (format === "csv") {
      const formattedRows = result.rows.map((row) => {
        
        // Fonction pour formater les dates en format français lisible
        const formatDate = (dateValue) => {
          if (!dateValue) return "";
          const d = new Date(dateValue);
          return d.toLocaleString("fr-FR", {
            day: "2-digit", month: "2-digit", year: "numeric",
            hour: "2-digit", minute: "2-digit"
          });
        };

        // Fonction pour forcer le téléphone en texte pour Excel
        const formatPhone = (phone) => {
          if (!phone) return "";
          return `="${phone}"`; 
        };

        return {
          ...row,
          reglement: libelleReglement(row.mode_reglement, row.stripe_payment_intent),
          date_heure: formatDate(row.date_heure),
          created_at: formatDate(row.created_at),
          client_telephone: formatPhone(row.client_telephone),
        };
      });
      
      const csvData = stringify(formattedRows, {
        header: true,
        delimiter: ";",
        columns: {
          id:               "ID",
          client_prenom:    "Prénom",
          client_nom:       "Nom",
          client_email:     "Email",
          client_telephone: "Téléphone",
          spectacle_titre:  "Spectacle",
          date_heure:       "Date spectacle",
          nb_adultes:       "Adultes",
          nb_reduits:       "Réduits",
          nb_pmr:           "PMR",
          montant_total:    "Total (€)",
          reglement:        "Mode de règlement",
          statut:           "Statut",
          created_at:       "Réservé le",
        },
      });

      const csvAvecBom = "\uFEFF" + csvData;

      return new NextResponse(csvAvecBom, {
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="reservations-${Date.now()}.csv"`,
        },
      });
    }

    // ── Export PDF placement ────────────────────────────────
    if (format === "pdf-placement" && spectacleId) {
      return await buildPlacementPDF(result.rows, spectacleId, seanceId);
    }

    return NextResponse.json(result.rows);
  } catch (err) {
    logError("GET /api/admin/reservations", err.message);
    return NextResponse.json({ error: "Erreur serveur" }, { status: 500 });
  }
}

// ═══════════════════════════════════════════════════════════
// PDF placement : liste triée rang A→G, siège 1→N
// Colonnes : Rang/Siège | Tarif | Nom | Email | Téléphone | Nb places
// ═══════════════════════════════════════════════════════════
export async function buildPlacementPDF(reservations, spectacleId, seanceId = null) {
  // Récupérer tous les billets + places pour ce spectacle (réservations payées), incluant la séance
  const billetsResult = await query(
    `SELECT
       b.type_tarif, b.numero_libre,
       p.rang, p.numero, p.bloc, p.type_place,
       r.client_nom, r.client_prenom, r.client_email, r.client_telephone,
       r.nb_adultes, r.nb_reduits, r.nb_pmr,
       r.mode_reglement, r.stripe_payment_intent,
       r.id AS reservation_id,
       se.id AS seance_id, se.date_heure AS seance_date_heure
     FROM billets b
     JOIN places p ON p.id = b.place_id
     JOIN reservations r ON r.id = b.reservation_id
     JOIN seances se ON se.id = r.seance_id
     WHERE r.spectacle_id = $1 AND r.statut = 'payee' AND ($2::int IS NULL OR r.seance_id = $2::int)
     ORDER BY se.date_heure ASC, r.client_nom ASC, r.client_prenom ASC, p.rang ASC, b.numero_libre ASC NULLS LAST, p.numero ASC`,
    [spectacleId, seanceId]
  );
  const lignes = billetsResult.rows;

  // Infos du spectacle
  const specResult = await query(
    `SELECT titre, lieu FROM spectacles WHERE id = $1`,
    [spectacleId]
  );
  const spec = specResult.rows[0] || {};

  // Grouper les billets par séance
  const lignesParSeance = lignes.reduce((acc, ligne) => {
    const seanceId = ligne.seance_id;
    if (!acc[seanceId]) {
      acc[seanceId] = {
        date_heure: ligne.seance_date_heure,
        billets: []
      };
    }
    acc[seanceId].billets.push(ligne);
    return acc;
  }, {});

  const pdfBuffer = await new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", margin: 40, autoFirstPage: true });
    const chunks = [];
    doc.on("data", (c) => chunks.push(c));
    doc.on("end",  () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    const W = 515; // Largeur totale disponible (595 - 2×40)
    const HDR = ["Client", "Rang/Siège", "Tarif", "Règlement", "Email", "Téléphone", "Places"];

    // ── 1. PREMIÈRE PASSE : CALCUL DES LARGEURS OPTIMALES DE COLONNES ──
    doc.fontSize(9).font("Helvetica");
    
    const minWidths = [60, 50, 60, 60, 130, 80, 45];
    const maxTextWidths = [...minWidths];

    lignes.forEach((l) => {
      const siege = codePlace({ ...l, numero_libre: l.numero_libre });
      const tarifLabel = { adulte: "Adulte", reduit: "Réduit", pmr: "PMR" }[l.type_tarif] || l.type_tarif;
      const client = `${l.client_prenom} ${l.client_nom}`;
      const reglement = libelleReglement(l.mode_reglement, l.stripe_payment_intent);
      const email = l.client_email || "—";
      const tel = l.client_telephone || "—";
      const nbTotal = String((l.nb_adultes || 0) + (l.nb_reduits || 0) + (l.nb_pmr || 0));

      const cells = [client, siege, tarifLabel, reglement, email, tel, nbTotal];
      
      cells.forEach((text, i) => {
        const textWidth = doc.widthOfString(text) + 12;
        if (textWidth > maxTextWidths[i]) {
          maxTextWidths[i] = textWidth;
        }
      });
    });

    const totalDesLargeursDemandees = maxTextWidths.reduce((a, b) => a + b, 0);
    const widths = maxTextWidths.map(w => (w / totalDesLargeursDemandees) * W);

    const COL = [40];
    for (let i = 0; i < widths.length; i++) {
      COL.push(COL[i] + widths[i]);
    }

    // Fonction utilitaire pour dessiner le fond d'une ligne
    const drawRowBg = (yy, hg, fill) => doc.rect(40, yy, W, hg).fill(fill);

    // Fonction pour dessiner l'en-tête de colonne
    const drawTableHeader = (currentY) => {
      doc.fontSize(9).font("Helvetica-Bold");
      let maxHeaderHeight = 16;
      
      HDR.forEach((h, i) => {
        const headerHeight = doc.heightOfString(h, { width: widths[i] - 6, lineBreak: true });
        if (headerHeight > maxHeaderHeight) {
          maxHeaderHeight = headerHeight;
        }
      });

      const headerRowHeight = maxHeaderHeight + 10;
      drawRowBg(currentY, headerRowHeight, "#f7f8fa");
      doc.fillColor("#374151");
      HDR.forEach((h, i) => {
        doc.text(h, COL[i] + 4, currentY + 6, { 
          width: widths[i] - 6,
          lineBreak: true 
        });
      });
      return currentY + headerRowHeight;
    };

    let y = 40;
    let isFirstSeance = true;

    // ── 2. DESSIN DU CONTENU (Par Séance) ──────────────────────────────────
    for (const seanceId in lignesParSeance) {
      const seanceData = lignesParSeance[seanceId];
      const seanceBillets = seanceData.billets;
      
      // Nouvelle page pour chaque séance (sauf la première)
      if (!isFirstSeance) {
        doc.addPage();
        y = 40;
      }
      isFirstSeance = false;

      // En-tête principal de la séance
      doc.rect(40, y, W, 50).fill("#1f2328");
      doc.fontSize(15).font("Helvetica-Bold").fillColor("#fff")
         .text("THEATRE & CO — Placement salle", 50, y + 10, { width: W - 20 });

      const dateStr = seanceData.date_heure
        ? new Date(seanceData.date_heure).toLocaleDateString("fr-FR", {
            weekday: "long", day: "numeric", month: "long", year: "numeric",
            hour: "2-digit", minute: "2-digit",
          })
        : "";
      doc.fontSize(10).font("Helvetica").fillColor("rgba(255,255,255,0.75)")
         .text(`${spec.titre || ""} — Séance du ${dateStr}${spec.lieu ? " — " + spec.lieu : ""}`, 50, y + 30, { width: W - 20 });

      y += 70;

      // En-tête du tableau pour cette séance
      y = drawTableHeader(y);

      // Lignes de données de la séance
      let prevRang = null;
      let rowIndex = 0;

      for (const l of seanceBillets) {
        const siege = codePlace(l);
        const tarifLabel = { adulte: "Adulte", reduit: "Réduit", pmr: "PMR" }[l.type_tarif] || l.type_tarif;
        const client = `${l.client_prenom} ${l.client_nom}`;
        const reglement = libelleReglement(l.mode_reglement, l.stripe_payment_intent);
        const email = l.client_email || "—";
        const tel = l.client_telephone || "—";
        const nbTotal = String((l.nb_adultes || 0) + (l.nb_reduits || 0) + (l.nb_pmr || 0));

        const cells = [client, siege, tarifLabel, reglement, email, tel, nbTotal];

        doc.fontSize(9).font("Helvetica");
        let maxHeightNeeded = 18; 

        cells.forEach((val, i) => {
          const cellHeight = doc.heightOfString(val, { width: widths[i] - 6, lineBreak: true });
          if (cellHeight > maxHeightNeeded) {
            maxHeightNeeded = cellHeight;
          }
        });

        const rowHeight = maxHeightNeeded + 10; 

        // Saut de page pendant la même séance
        if (y + rowHeight > 760) {
          doc.addPage();
          y = 40;
          y = drawTableHeader(y);
          rowIndex = 0;
        }

        // Séparateur de rang
        const groupe = l.bloc === "libre" ? "libre" : l.rang;
        if (groupe !== prevRang) {
          doc.rect(40, y, W, 16).fill("#e5e7eb");
          doc.fontSize(8).font("Helvetica-Bold").fillColor("#57606a")
             .text(l.bloc === "libre" ? "PLACEMENT LIBRE" : `RANG ${l.rang}`, 44, y + 4);
          y += 16;
          prevRang = groupe;
          rowIndex = 0;
        }

        // Rendu de la ligne
        const bg = rowIndex % 2 === 0 ? "#ffffff" : "#f9fafb";
        drawRowBg(y, rowHeight, bg);

        doc.fontSize(9).font("Helvetica").fillColor("#1f2328");
        cells.forEach((val, i) => {
          doc.text(val, COL[i] + 4, y + 5, {
            width: widths[i] - 6,
            lineBreak: true
          });
        });

        y += rowHeight;
        rowIndex++;
      }

      // Pied de page de la séance
      doc.fontSize(9).font("Helvetica-Bold").fillColor("#374151")
         .text(`Total pour la séance : ${seanceBillets.length} billet(s)`, 40, y + 15);
      
      // Mise à jour de Y pour éviter que le texte global n'écrase le texte de la séance
      y += 35;
    }

    // Pied de page global (dernière page)
    const total = lignes.length;
    // Vérification de l'espace restant pour le pied de page global
    if (y + 20 > 780) {
      doc.addPage();
      y = 40;
    }
    
    doc.fontSize(9).font("Helvetica").fillColor("#9ca3af")
       .text(`Total général : ${total} billet(s) — Généré le ${new Date().toLocaleString("fr-FR")}`, 40, y);

    doc.end();
  });

  return new NextResponse(pdfBuffer, {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="placement-salle-${spectacleId}-${Date.now()}.pdf"`,
    },
  });
}