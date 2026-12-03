// src/app/scanner/layout.jsx
// Application de contrôle des billets (PWA) : métadonnées d'installation et enregistrement du service worker.

import ServiceWorkerRegistration from "@/components/ServiceWorkerRegistration";

export const metadata = {
  title: "Contrôle des billets",
  description: "Application de contrôle des billets à l'entrée des spectacles.",
  manifest: "/scanner.webmanifest",
  robots: { index: false, follow: false },
  appleWebApp: { capable: true, statusBarStyle: "black-translucent", title: "Scanner" },
};

export const viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#0a0e17",
  viewportFit: "cover",
};

export default function ScannerLayout({ children }) {
  return (
    <>
      <ServiceWorkerRegistration />
      {children}
    </>
  );
}
