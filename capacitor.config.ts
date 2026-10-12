import type { CapacitorConfig } from "@capacitor/cli";

// GalaxyCut AI — configuração do app Android (Capacitor 7).
// O app é o MESMO export estático do Next.js (pasta `out/`), rodando no WebView.
const config: CapacitorConfig = {
  appId: "ai.galaxycut.app",
  appName: "GalaxyCut AI",
  webDir: "out",
  android: {
    // WebView moderno exigido pelo motor de mídia (WebCodecs/WebGPU)
    minWebViewVersion: 94,
    allowMixedContent: false,
    captureInput: true,
    webContentsDebuggingEnabled: true,
  },
  server: {
    androidScheme: "https",
  },
};

export default config;
