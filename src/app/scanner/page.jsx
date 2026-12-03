// src/app/scanner/page.jsx
"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import { useRouter } from "next/navigation";
import { scanVideoFrame, playSound, triggerHaptic, prechargerDetecteur } from "@/lib/qrEngine";
import InstallerScanner from "@/components/InstallerScanner";

// Le jeton de session du site dure 15 min : sur un 401, on le renouvelle (refresh token) puis on retente une fois
async function fetchSession(url, options) {
  let res = await fetch(url, options);
  if (res.status === 401) {
    const renouvele = await fetch("/api/auth/refresh", { method: "POST" });
    if (renouvele.ok) res = await fetch(url, options);
  }
  return res;
}

export default function TicketScannerPWA() {
  const router = useRouter();

  // ── États Utilisateur & Session ────────────────────────────
  const [user, setUser] = useState(null);
  const [authChecking, setAuthChecking] = useState(true);
  const [accesRefuse, setAccesRefuse] = useState(null); // message si le compte n'a pas le droit de scanner

  // ── États Caméra & Scanner ────────────────────────────────
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraFacing, setCameraFacing] = useState("environment"); // 'environment' | 'user'
  const [hasTorch, setHasTorch] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [cameraError, setCameraError] = useState(null);
  const [scanningPaused, setScanningPaused] = useState(false);

  // ── Références DOM ─────────────────────────────────────────
  const videoRef = useRef(null);
  // (la lecture se fait directement sur la vidéo : aucun canvas nécessaire)
  const streamRef = useRef(null);
  const animFrameRef = useRef(null);
  const isProcessingRef = useRef(false);
  const lastScannedCodeRef = useRef("");
  const lastScannedTimeRef = useRef(0);

  // ── Options du Scanner ─────────────────────────────────────
  const [continuousMode, setContinuousMode] = useState(true);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [vibrateEnabled, setVibrateEnabled] = useState(true);

  // ── Résultat de validation ─────────────────────────────────
  const [scanResult, setScanResult] = useState(null); // { valid, status, message, billet, scanned_at }
  const [isValidating, setIsValidating] = useState(false);

  // ── Statistiques & Historique ──────────────────────────────
  const [stats, setStats] = useState({ validCount: 0, invalidCount: 0, totalCount: 0 });
  const [history, setHistory] = useState([]);
  const [showHistory, setShowHistory] = useState(false);
  const [showManualModal, setShowManualModal] = useState(false);
  const [manualCode, setManualCode] = useState("");
  const [spectaclesStats, setSpectaclesStats] = useState(null);

  // ───────────────────────────────────────────────────────────
  // 1. Vérification de l'authentification
  // ───────────────────────────────────────────────────────────
  useEffect(() => {
    checkAuth();
    prechargerDetecteur();

    return () => {
      stopCamera();
    };
  }, []);

  async function checkAuth() {
    try {
      const res = await fetchSession("/api/scanner/auth/me");
      if (res.ok) {
        const data = await res.json();
        setUser(data.user);
        loadStats();
      } else if (res.status === 403) {
        const data = await res.json().catch(() => ({}));
        setAccesRefuse(data.error || "Vous n'avez pas les droits pour accéder à l'application de scan.");
      } else {
        router.push("/scanner/login");
      }
    } catch {
      router.push("/scanner/login");
    } finally {
      setAuthChecking(false);
    }
  }

  async function loadStats() {
    try {
      const res = await fetchSession("/api/scanner/stats");
      if (res.ok) {
        const data = await res.json();
        setSpectaclesStats(data);
      }
    } catch {
      // Ignorer
    }
  }

  async function handleLogout() {
    stopCamera();
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/scanner/login");
  }

  // ───────────────────────────────────────────────────────────
  // 2. Gestion du flux vidéo et Caméra
  // ───────────────────────────────────────────────────────────
  const startCamera = useCallback(async () => {
    setCameraError(null);
    stopCamera();

    try {
      const constraints = {
        audio: false,
        video: {
          facingMode: { ideal: cameraFacing },
          width: { ideal: 1920 },
          height: { ideal: 1080 },
        },
      };

      const stream = await navigator.mediaDevices.getUserMedia(constraints);
      streamRef.current = stream;

      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
        setCameraActive(true);

        // Vérifier support torche
        const track = stream.getVideoTracks()[0];
        if (track) {
          const capabilities = track.getCapabilities ? track.getCapabilities() : {};
          setHasTorch(Boolean(capabilities.torch));
        }

        // Démarrer la boucle de scan
        startScanLoop();
      }
    } catch (err) {
      console.error("Erreur caméra:", err);
      setCameraError(
        "Impossible d'accéder à la caméra. Vérifiez les autorisations de votre navigateur."
      );
      setCameraActive(false);
    }
  }, [cameraFacing]);

  function stopCamera() {
    if (animFrameRef.current) {
      cancelAnimationFrame(animFrameRef.current);
      animFrameRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
    setTorchOn(false);
  }

  // Démarrer la caméra dès que l'auth est validée
  useEffect(() => {
    if (!authChecking && user) {
      startCamera();
    }
  }, [authChecking, user, startCamera]);

  async function toggleTorch() {
    if (!streamRef.current || !hasTorch) return;
    const track = streamRef.current.getVideoTracks()[0];
    if (track) {
      try {
        const nextState = !torchOn;
        await track.applyConstraints({
          advanced: [{ torch: nextState }],
        });
        setTorchOn(nextState);
      } catch (err) {
        console.warn("Échec activation torche:", err);
      }
    }
  }

  function toggleCameraFacing() {
    setCameraFacing((prev) => (prev === "environment" ? "user" : "environment"));
  }

  // ───────────────────────────────────────────────────────────
  // 3. Boucle de scan temps réel (60 FPS)
  // ───────────────────────────────────────────────────────────
  function startScanLoop() {
    if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);

    const loop = async () => {
      if (!isProcessingRef.current && videoRef.current && !scanningPaused) {
        try {
          const rawCode = await scanVideoFrame(videoRef.current);

          if (rawCode) {
            const now = Date.now();
            // Éviter de relancer la même requête dans un délai de 2.5s pour le même QR
            const isSameCode = rawCode === lastScannedCodeRef.current;
            const isRecent = now - lastScannedTimeRef.current < 2500;

            if (!isSameCode || !isRecent) {
              lastScannedCodeRef.current = rawCode;
              lastScannedTimeRef.current = now;
              handleValidateQr(rawCode);
            }
          }
        } catch (e) {
          // Erreur mineure de frame
        }
      }

      animFrameRef.current = requestAnimationFrame(loop);
    };

    animFrameRef.current = requestAnimationFrame(loop);
  }

  // ───────────────────────────────────────────────────────────
  // 4. Validation du billet (Appel API Sécurisée)
  // ───────────────────────────────────────────────────────────
  async function handleValidateQr(qrString) {
    if (isProcessingRef.current) return;
    isProcessingRef.current = true;
    setIsValidating(true);

    try {
      const res = await fetchSession("/api/scanner/validate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ qr_data: qrString }),
      });

      // Session expirée (même après renouvellement) : retour à la connexion
      if (res.status === 401) {
        router.push("/scanner/login");
        return;
      }

      const data = await res.json();
      if (res.status === 403) {
        data.valid = false;
        data.status = "FORBIDDEN";
        data.message = data.error || "Vous n'avez pas les droits pour scanner.";
      }

      setScanResult(data);

      // Feedback sonore et haptique
      if (data.valid) {
        if (soundEnabled) playSound("success");
        if (vibrateEnabled) triggerHaptic("success");

        setStats((prev) => ({
          ...prev,
          validCount: prev.validCount + 1,
          totalCount: prev.totalCount + 1,
        }));
      } else {
        if (soundEnabled) playSound("error");
        if (vibrateEnabled) triggerHaptic("error");

        setStats((prev) => ({
          ...prev,
          invalidCount: prev.invalidCount + 1,
          totalCount: prev.totalCount + 1,
        }));
      }

      // Ajouter à l'historique local
      setHistory((prev) => [
        {
          id: Date.now(),
          time: new Date().toLocaleTimeString("fr-FR"),
          valid: data.valid,
          status: data.status,
          message: data.message,
          place: data.billet?.place || "—",
          client: data.billet?.client || "Inconnu",
          spectacle: data.billet?.spectacle || "—",
        },
        ...prev.slice(0, 49), // Garder les 50 derniers
      ]);

      // Mode continu : réinitialise l'affichage après 2.2 secondes pour enchaîner
      if (continuousMode) {
        setTimeout(() => {
          setScanResult(null);
          isProcessingRef.current = false;
          setIsValidating(false);
        }, 2200);
      } else {
        setScanningPaused(true);
      }
    } catch (err) {
      console.error("Erreur validation QR:", err);
      setScanResult({
        valid: false,
        status: "NETWORK_ERROR",
        message: "Erreur de connexion au serveur",
      });
      if (soundEnabled) playSound("error");
      if (vibrateEnabled) triggerHaptic("error");

      if (continuousMode) {
        setTimeout(() => {
          setScanResult(null);
          isProcessingRef.current = false;
          setIsValidating(false);
        }, 2500);
      }
    } finally {
      if (!continuousMode) {
        isProcessingRef.current = false;
        setIsValidating(false);
      }
    }
  }

  function handleResumeScan() {
    setScanResult(null);
    setScanningPaused(false);
    isProcessingRef.current = false;
    setIsValidating(false);
  }

  function handleManualSubmit(e) {
    e.preventDefault();
    if (!manualCode.trim()) return;
    setShowManualModal(false);
    handleValidateQr(manualCode.trim());
    setManualCode("");
  }

  if (authChecking) {
    return (
      <div style={S.loadingPage}>
        <div style={S.spinner}></div>
        <p style={{ marginTop: 16, color: "#9ca3af" }}>Chargement du scanner…</p>
      </div>
    );
  }

  if (accesRefuse) {
    return (
      <div style={S.loadingPage}>
        <div style={{ fontSize: 42 }}>🚫</div>
        <p style={{ margin: "16px 24px 24px", color: "#fca5a5", textAlign: "center", maxWidth: 360 }}>{accesRefuse}</p>
        <button onClick={handleLogout} style={S.modalSubmitBtn}>Se déconnecter</button>
      </div>
    );
  }

  return (
    <div style={S.container}>
      {/* ── Top Bar ─────────────────────────────────────────── */}
      <header style={S.topbar}>
        <div style={S.userInfo}>
          <span style={S.userBadge}>👤 {user?.prenom || user?.nom || "Ouvreur"}</span>
          <span style={S.roleBadge}>CONTRÔLE</span>
        </div>

        <div style={S.topActions}>
          <button
            onClick={() => setSoundEnabled(!soundEnabled)}
            style={{ ...S.iconBtn, opacity: soundEnabled ? 1 : 0.4 }}
            title={soundEnabled ? "Son activé" : "Son désactivé"}
          >
            {soundEnabled ? "🔊" : "🔇"}
          </button>
          <button
            onClick={() => setVibrateEnabled(!vibrateEnabled)}
            style={{ ...S.iconBtn, opacity: vibrateEnabled ? 1 : 0.4 }}
            title={vibrateEnabled ? "Vibration activée" : "Vibration désactivée"}
          >
            📳
          </button>
          <button onClick={handleLogout} style={S.logoutBtn} title="Déconnexion">
            🚪
          </button>
        </div>
      </header>

      {/* ── Compteur de Scans en Direct ─────────────────────── */}
      <div style={S.statsBar}>
        <div style={{ ...S.statItem, color: "#10b981" }}>
          <span style={S.statNumber}>{stats.validCount}</span>
          <span style={S.statLabel}>Validés</span>
        </div>
        <div style={S.statDivider} />
        <div style={{ ...S.statItem, color: "#ef4444" }}>
          <span style={S.statNumber}>{stats.invalidCount}</span>
          <span style={S.statLabel}>Refusés</span>
        </div>
        <div style={S.statDivider} />
        <div style={{ ...S.statItem, color: "#9ca3af" }}>
          <span style={S.statNumber}>{stats.totalCount}</span>
          <span style={S.statLabel}>Total</span>
        </div>
      </div>

      {/* ── Zone Vidéo & Viseur ──────────────────────────────── */}
      <div style={S.viewfinderWrapper}>
        <video
          ref={videoRef}
          playsInline
          muted
          autoPlay
          style={S.videoElement}
        />

        {/* Cadre de visée avec coins lumineux */}
        <div style={S.reticle}>
          <div style={{ ...S.corner, ...S.topLeft }} />
          <div style={{ ...S.corner, ...S.topRight }} />
          <div style={{ ...S.corner, ...S.bottomLeft }} />
          <div style={{ ...S.corner, ...S.bottomRight }} />
          
          {/* Ligne laser animée */}
          {!scanResult && cameraActive && <div style={S.laserLine} />}
        </div>

        {/* Message si caméra en erreur */}
        {cameraError && (
          <div style={S.cameraOverlayError}>
            <p style={{ margin: "0 0 12px", fontSize: 14 }}>{cameraError}</p>
            <button onClick={startCamera} style={S.retryBtn}>
              🔄 Réessayer la caméra
            </button>
          </div>
        )}

        {/* ── ÉCRAN DE RÉSULTAT PLEIN ÉCRAN (Vert / Rouge) ──── */}
        {scanResult && (
          <div
            style={{
              ...S.resultOverlay,
              background: scanResult.valid
                ? "linear-gradient(180deg, rgba(16, 185, 129, 0.95) 0%, rgba(6, 95, 70, 0.98) 100%)"
                : "linear-gradient(180deg, rgba(239, 68, 68, 0.95) 0%, rgba(153, 27, 27, 0.98) 100%)",
            }}
          >
            {/* Icône Géante */}
            <div style={S.resultIcon}>
              {scanResult.valid ? "✓" : "✗"}
            </div>

            {/* Titre État */}
            <div style={S.resultTitle}>
              {scanResult.valid ? "BILLET VALIDE" : "BILLET INVALIDE"}
            </div>

            {/* Message détaillé */}
            <div style={S.resultMessage}>
              {scanResult.message}
            </div>

            {/* Informations Place et Client */}
            {scanResult.valid && scanResult.billet && (
              <div style={S.ticketDetailsBox}>
                <div style={S.seatHighlight}>
                  {scanResult.billet.place}
                </div>
                {scanResult.billet.pmr && (
                  <div style={S.blocBadge}>PMR</div>
                )}
                <div style={S.clientHighlight}>
                  👤 {scanResult.billet.client}
                </div>
                <div style={S.showHighlight}>
                  🎭 {scanResult.billet.spectacle}
                </div>
                <div style={S.tarifHighlight}>
                  🏷️ {scanResult.billet.tarif} ({scanResult.billet.prix})
                </div>
              </div>
            )}

            {/* Cas Billet Déjà Utilisé avec détails */}
            {!scanResult.valid && scanResult.billet && (
              <div style={{ ...S.ticketDetailsBox, background: "rgba(0,0,0,0.4)" }}>
                <div style={{ ...S.seatHighlight, fontSize: 18, color: "#fca5a5" }}>
                  {scanResult.billet.place}
                </div>
                <div style={S.clientHighlight}>
                  👤 Titulaire : {scanResult.billet.client}
                </div>
              </div>
            )}

            {/* Bouton Suivant si mode manuel */}
            {!continuousMode && (
              <button onClick={handleResumeScan} style={S.nextScanBtn}>
                Scanner le billet suivant →
              </button>
            )}
          </div>
        )}
      </div>

      {/* ── Boutons d'Action Rapide ──────────────────────────── */}
      <div style={S.actionRow}>
        {hasTorch && (
          <button
            onClick={toggleTorch}
            style={{
              ...S.actionBtn,
              background: torchOn ? "#f59e0b" : "#1f2937",
              color: torchOn ? "#000" : "#fff",
            }}
          >
            {torchOn ? "🔦 Torche ON" : "🔦 Torche"}
          </button>
        )}

        <button onClick={toggleCameraFacing} style={S.actionBtn}>
          🔄 Caméra
        </button>

        <button
          onClick={() => setShowManualModal(true)}
          style={{ ...S.actionBtn, background: "#374151" }}
        >
          ⌨️ Code manuel
        </button>

        <button
          onClick={() => setShowHistory(!showHistory)}
          style={{ ...S.actionBtn, background: "#1f2937" }}
        >
          📋 Historique ({history.length})
        </button>
      </div>

      {/* ── Mode Continu Toggle ─────────────────────────────── */}
      <div style={S.modeToggleRow}>
        <label style={S.toggleLabel}>
          <input
            type="checkbox"
            checked={continuousMode}
            onChange={(e) => setContinuousMode(e.target.checked)}
            style={{ marginRight: 8, transform: "scale(1.2)" }}
          />
          Scan continu automatique (enchaînement rapide)
        </label>
      </div>

      {/* ── Bannière Installation PWA ───────────────────────── */}
      <InstallerScanner style={{ margin: "8px 14px" }} />

      {/* ── Modal Saisie Manuelle de Code ────────────────────── */}
      {showManualModal && (
        <div style={S.modalBackdrop}>
          <div style={S.modalCard}>
            <h3 style={S.modalTitle}>Saisie manuelle du Billet</h3>
            <p style={S.modalDesc}>
              En cas de QR code endommagé ou illisible : saisissez la « Réf. » imprimée sur le billet (8 caractères).
            </p>
            <form onSubmit={handleManualSubmit}>
              <input
                type="text"
                autoFocus
                value={manualCode}
                onChange={(e) => setManualCode(e.target.value)}
                placeholder="Réf. du billet (ex. 3F2A9C1B)"
                style={S.modalInput}
              />
              <div style={S.modalBtnRow}>
                <button
                  type="button"
                  onClick={() => setShowManualModal(false)}
                  style={S.modalCancelBtn}
                >
                  Annuler
                </button>
                <button type="submit" style={S.modalSubmitBtn}>
                  Valider le billet
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── Tiroir Historique des Scans Récents ──────────────── */}
      {showHistory && (
        <div style={S.historyDrawer}>
          <div style={S.historyHeader}>
            <h3 style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>
              Derniers Scans ({history.length})
            </h3>
            <button
              onClick={() => setShowHistory(false)}
              style={S.historyCloseBtn}
            >
              ✕
            </button>
          </div>
          <div style={S.historyList}>
            {history.length === 0 ? (
              <p style={{ color: "#6b7280", textAlign: "center", padding: 20 }}>
                Aucun scan enregistré durant cette session.
              </p>
            ) : (
              history.map((item) => (
                <div
                  key={item.id}
                  style={{
                    ...S.historyItem,
                    borderLeft: `4px solid ${item.valid ? "#10b981" : "#ef4444"}`,
                  }}
                >
                  <div style={S.historyItemTop}>
                    <span
                      style={{
                        fontWeight: 700,
                        color: item.valid ? "#10b981" : "#ef4444",
                      }}
                    >
                      {item.valid ? "✓ VALIDE" : "✗ REFUSÉ"}
                    </span>
                    <span style={{ fontSize: 12, color: "#9ca3af" }}>{item.time}</span>
                  </div>
                  <div style={{ fontSize: 14, fontWeight: 600, color: "#f3f4f6" }}>
                    {item.place} — {item.client}
                  </div>
                  <div style={{ fontSize: 12, color: "#9ca3af" }}>
                    {item.message}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// STYLES : DARK ROOM UI POUR SALLE DE SPECTACLE
// ─────────────────────────────────────────────────────────────
const S = {
  container: {
    minHeight: "100vh",
    background: "#0a0e17",
    color: "#ffffff",
    fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
    display: "flex",
    flexDirection: "column",
    padding: "0 0 16px",
    userSelect: "none",
  },
  loadingPage: {
    minHeight: "100vh",
    background: "#0a0e17",
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
  },
  spinner: {
    width: 44,
    height: 44,
    border: "4px solid rgba(255,255,255,0.1)",
    borderTopColor: "#c0392b",
    borderRadius: "50%",
    animation: "spin 1s linear infinite",
  },
  topbar: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    padding: "12px 16px",
    background: "#111827",
    borderBottom: "1px solid #1f2937",
  },
  userInfo: {
    display: "flex",
    alignItems: "center",
    gap: 8,
  },
  userBadge: {
    fontSize: 14,
    fontWeight: 700,
    color: "#f3f4f6",
  },
  roleBadge: {
    fontSize: 10,
    fontWeight: 800,
    background: "#374151",
    color: "#e28743",
    padding: "2px 6px",
    borderRadius: 4,
    letterSpacing: "0.05em",
  },
  topActions: {
    display: "flex",
    alignItems: "center",
    gap: 8,
  },
  iconBtn: {
    background: "#1f2937",
    border: "1px solid #374151",
    color: "#ffffff",
    borderRadius: 8,
    width: 36,
    height: 36,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    fontSize: 16,
    cursor: "pointer",
  },
  logoutBtn: {
    background: "#371b1b",
    border: "1px solid #7f1d1d",
    color: "#fca5a5",
    borderRadius: 8,
    width: 36,
    height: 36,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    fontSize: 16,
    cursor: "pointer",
  },
  statsBar: {
    display: "flex",
    justifyContent: "space-around",
    alignItems: "center",
    background: "#0f172a",
    padding: "10px 16px",
    borderBottom: "1px solid #1e293b",
  },
  statItem: {
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
  },
  statNumber: {
    fontSize: 20,
    fontWeight: 800,
    lineHeight: 1,
  },
  statLabel: {
    fontSize: 11,
    textTransform: "uppercase",
    fontWeight: 600,
    letterSpacing: "0.04em",
    marginTop: 2,
    color: "#9ca3af",
  },
  statDivider: {
    width: 1,
    height: 24,
    background: "#334155",
  },
  viewfinderWrapper: {
    position: "relative",
    flex: 1,
    minHeight: 340,
    maxHeight: 520,
    background: "#000000",
    overflow: "hidden",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
  },
  videoElement: {
    width: "100%",
    height: "100%",
    objectFit: "cover",
  },
  reticle: {
    position: "absolute",
    width: 250,
    height: 250,
    pointerEvents: "none",
  },
  corner: {
    position: "absolute",
    width: 32,
    height: 32,
    borderColor: "#10b981",
  },
  topLeft: {
    top: 0,
    left: 0,
    borderTop: "4px solid #10b981",
    borderLeft: "4px solid #10b981",
  },
  topRight: {
    top: 0,
    right: 0,
    borderTop: "4px solid #10b981",
    borderRight: "4px solid #10b981",
  },
  bottomLeft: {
    bottom: 0,
    left: 0,
    borderBottom: "4px solid #10b981",
    borderLeft: "4px solid #10b981",
  },
  bottomRight: {
    bottom: 0,
    right: 0,
    borderBottom: "4px solid #10b981",
    borderRight: "4px solid #10b981",
  },
  laserLine: {
    position: "absolute",
    left: 0,
    right: 0,
    height: 2,
    background: "#10b981",
    boxShadow: "0 0 12px 2px #10b981",
    top: "50%",
  },
  cameraOverlayError: {
    position: "absolute",
    inset: 0,
    background: "rgba(10, 14, 23, 0.92)",
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
    textAlign: "center",
  },
  retryBtn: {
    background: "#c0392b",
    color: "#fff",
    border: "none",
    padding: "10px 20px",
    borderRadius: 8,
    fontWeight: 700,
    cursor: "pointer",
  },
  resultOverlay: {
    position: "absolute",
    inset: 0,
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
    padding: "24px 20px",
    textAlign: "center",
    zIndex: 50,
  },
  resultIcon: {
    width: 80,
    height: 80,
    borderRadius: "50%",
    background: "#ffffff",
    color: "#111827",
    fontSize: 48,
    fontWeight: 900,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 12,
    boxShadow: "0 8px 24px rgba(0,0,0,0.3)",
  },
  resultTitle: {
    fontSize: 26,
    fontWeight: 900,
    letterSpacing: "-0.02em",
    marginBottom: 6,
    textShadow: "0 2px 8px rgba(0,0,0,0.4)",
  },
  resultMessage: {
    fontSize: 14,
    fontWeight: 600,
    opacity: 0.95,
    marginBottom: 16,
  },
  ticketDetailsBox: {
    background: "rgba(0, 0, 0, 0.35)",
    backdropFilter: "blur(8px)",
    borderRadius: 14,
    padding: "16px 20px",
    width: "100%",
    maxWidth: 340,
    boxShadow: "0 4px 16px rgba(0,0,0,0.2)",
  },
  seatHighlight: {
    fontSize: 24,
    fontWeight: 900,
    color: "#ffffff",
    letterSpacing: "-0.01em",
    marginBottom: 4,
    textShadow: "0 2px 6px rgba(0,0,0,0.5)",
  },
  blocBadge: {
    display: "inline-block",
    fontSize: 11,
    fontWeight: 700,
    background: "rgba(255,255,255,0.2)",
    padding: "2px 8px",
    borderRadius: 20,
    marginBottom: 8,
  },
  clientHighlight: {
    fontSize: 15,
    fontWeight: 700,
    color: "#e2e8f0",
    marginBottom: 4,
  },
  showHighlight: {
    fontSize: 13,
    color: "#cbd5e1",
    marginBottom: 4,
  },
  tarifHighlight: {
    fontSize: 12,
    color: "#94a3b8",
    fontWeight: 600,
  },
  nextScanBtn: {
    marginTop: 20,
    background: "#ffffff",
    color: "#111827",
    border: "none",
    borderRadius: 10,
    padding: "14px 28px",
    fontSize: 16,
    fontWeight: 800,
    cursor: "pointer",
    boxShadow: "0 4px 16px rgba(0,0,0,0.4)",
  },
  actionRow: {
    display: "flex",
    gap: 8,
    padding: "12px 14px 6px",
    overflowX: "auto",
  },
  actionBtn: {
    flex: 1,
    background: "#1f2937",
    border: "1px solid #374151",
    color: "#ffffff",
    borderRadius: 10,
    padding: "12px 10px",
    fontSize: 13,
    fontWeight: 700,
    cursor: "pointer",
    whiteSpace: "nowrap",
    textAlign: "center",
  },
  modeToggleRow: {
    padding: "8px 16px",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
  },
  toggleLabel: {
    fontSize: 12,
    color: "#9ca3af",
    display: "flex",
    alignItems: "center",
    cursor: "pointer",
  },
  modalBackdrop: {
    position: "fixed",
    inset: 0,
    background: "rgba(0,0,0,0.8)",
    backdropFilter: "blur(4px)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    padding: 16,
    zIndex: 100,
  },
  modalCard: {
    background: "#111827",
    border: "1px solid #1f2937",
    borderRadius: 16,
    padding: "24px 20px",
    width: "100%",
    maxWidth: 380,
  },
  modalTitle: {
    margin: "0 0 6px",
    fontSize: 18,
    fontWeight: 800,
  },
  modalDesc: {
    fontSize: 12,
    color: "#9ca3af",
    margin: "0 0 16px",
  },
  modalInput: {
    width: "100%",
    background: "#1f2937",
    border: "1px solid #374151",
    borderRadius: 8,
    padding: "14px",
    color: "#fff",
    fontSize: 16,
    outline: "none",
    boxSizing: "border-box",
  },
  modalBtnRow: {
    display: "flex",
    gap: 10,
    marginTop: 16,
  },
  modalCancelBtn: {
    flex: 1,
    background: "#374151",
    color: "#fff",
    border: "none",
    padding: "12px",
    borderRadius: 8,
    fontWeight: 700,
    cursor: "pointer",
  },
  modalSubmitBtn: {
    flex: 2,
    background: "#c0392b",
    color: "#fff",
    border: "none",
    padding: "12px",
    borderRadius: 8,
    fontWeight: 700,
    cursor: "pointer",
  },
  historyDrawer: {
    position: "fixed",
    bottom: 0,
    left: 0,
    right: 0,
    maxHeight: "70vh",
    background: "#111827",
    borderTop: "2px solid #374151",
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    zIndex: 90,
    display: "flex",
    flexDirection: "column",
    boxShadow: "0 -8px 30px rgba(0,0,0,0.8)",
  },
  historyHeader: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    padding: "16px 20px",
    borderBottom: "1px solid #1f2937",
  },
  historyCloseBtn: {
    background: "#1f2937",
    border: "none",
    color: "#9ca3af",
    borderRadius: "50%",
    width: 28,
    height: 28,
    cursor: "pointer",
    fontSize: 14,
    fontWeight: 700,
  },
  historyList: {
    overflowY: "auto",
    padding: "12px 16px 32px",
    display: "flex",
    flexDirection: "column",
    gap: 10,
  },
  historyItem: {
    background: "#1f2937",
    borderRadius: 8,
    padding: "10px 14px",
    display: "flex",
    flexDirection: "column",
    gap: 2,
  },
  historyItemTop: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 2,
  },
};
