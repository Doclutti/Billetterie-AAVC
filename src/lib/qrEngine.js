// src/lib/qrEngine.js
// Lecture des QR codes par la caméra (iOS & Android).
// Priorité 1 : API native BarcodeDetector (accélération matérielle).
// Priorité 2 : ponyfill "barcode-detector" (ZXing en WebAssembly), servi par le site lui-même
// (/zxing/zxing_reader.wasm, copié au build) : aucun script ni binaire externe, compatible avec la CSP.

let detecteurPromise = null;

/** Crée (une seule fois) un détecteur de QR code, natif si disponible. */
export function getDetecteur() {
  if (typeof window === "undefined") return Promise.resolve(null);
  if (detecteurPromise) return detecteurPromise;

  detecteurPromise = (async () => {
    try {
      if ("BarcodeDetector" in window) {
        const formats = await window.BarcodeDetector.getSupportedFormats?.();
        if (!formats || formats.includes("qr_code")) {
          return new window.BarcodeDetector({ formats: ["qr_code"] });
        }
      }
    } catch {
      // On bascule sur le ponyfill
    }
    const { BarcodeDetector, prepareZXingModule } = await import("barcode-detector/ponyfill");
    prepareZXingModule({
      overrides: {
        locateFile: (chemin, prefixe) => (chemin.endsWith(".wasm") ? `/zxing/${chemin}` : prefixe + chemin),
      },
    });
    return new BarcodeDetector({ formats: ["qr_code"] });
  })().catch((err) => {
    detecteurPromise = null; // permet de réessayer
    throw err;
  });

  return detecteurPromise;
}

/** Précharge le détecteur (et le .wasm) dès l'ouverture de la page. */
export function prechargerDetecteur() {
  return getDetecteur().catch(() => null);
}

/**
 * Analyse l'image courante de la vidéo et retourne le contenu du QR code, ou null.
 * @param {HTMLVideoElement} video
 */
export async function scanVideoFrame(video) {
  if (!video || video.readyState < video.HAVE_CURRENT_DATA) return null;
  const detecteur = await getDetecteur();
  if (!detecteur) return null;
  try {
    const codes = await detecteur.detect(video);
    return codes?.[0]?.rawValue || null;
  } catch {
    return null; // image inexploitable : on réessaie à la suivante
  }
}

/** Bip de succès ou d'erreur via Web Audio (aucun fichier audio nécessaire). */
let audioCtx = null;
export function playSound(type = "success") {
  if (typeof window === "undefined") return;
  try {
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (!AudioContext) return;
    audioCtx = audioCtx || new AudioContext();
    if (audioCtx.state === "suspended") audioCtx.resume();

    const now = audioCtx.currentTime;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    if (type === "success") {
      osc.type = "sine";
      osc.frequency.setValueAtTime(880, now);
      osc.frequency.exponentialRampToValueAtTime(1320, now + 0.12);
      gain.gain.setValueAtTime(0.3, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
      osc.stop(now + 0.22);
    } else {
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(220, now);
      osc.frequency.setValueAtTime(160, now + 0.1);
      gain.gain.setValueAtTime(0.4, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
      osc.stop(now + 0.35);
    }
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start(now);
  } catch {
    // Web Audio non supporté ou bloqué
  }
}

/** Vibration haptique sur smartphone. */
export function triggerHaptic(type = "success") {
  if (typeof navigator === "undefined" || !("vibrate" in navigator)) return;
  try {
    navigator.vibrate(type === "success" ? 80 : [150, 80, 150]);
  } catch {
    // Vibration non supportée
  }
}
