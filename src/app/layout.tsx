import type { Metadata, Viewport } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import "./globals.css";
import { ThemedToaster } from "@/components/common/ThemedToaster";

// Clean Harness: Inter (UI neutra e legível) + JetBrains Mono (código,
// timecodes e terminal). Estilo DeepSeek: simples, organizado, funcional.
const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
});

const jetbrainsMono = JetBrains_Mono({
  variable: "--font-jetbrains",
  subsets: ["latin"],
});

const DESCRIPTION =
  "GalaxyCut AI — Autonomous Agentic Video Editor for creators, powered by Sub-Agents, Remotion TSX, and MCP tools.";

export const metadata: Metadata = {
  title: "GalaxyCut AI — Autonomous Agentic Video Editor",
  description: DESCRIPTION,
  applicationName: "GalaxyCut AI",
  keywords: ["video editor", "ai video editor", "agentic video editor", "remotion", "galaxycut ai"],
  icons: {
    icon: [{ url: "favicon.svg", type: "image/svg+xml" }, { url: "icon-192.png", sizes: "192x192", type: "image/png" }],
    apple: [{ url: "icon-192.png" }],
  },
  manifest: undefined,
  openGraph: {
    title: "GalaxyCut AI — Autonomous Agentic Video Editor",
    description: DESCRIPTION,
    type: "website",
    siteName: "GalaxyCut AI",
  },
  twitter: {
    card: "summary_large_image",
    title: "GalaxyCut AI — Autonomous Agentic Video Editor",
    description: DESCRIPTION,
  },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#1c1d1f" },
  ],
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="pt-BR" suppressHydrationWarning>
      <head>
        {/* aplica o tema salvo antes da hidratação (sem flash) — padrão ESCURO:
            só fica claro se a pessoa tiver escolhido e salvo 'light' */}
        <script
          dangerouslySetInnerHTML={{
            __html: `try{if(localStorage.getItem('galaxycut_theme')!=='light'){document.documentElement.classList.add('dark')}}catch(e){document.documentElement.classList.add('dark')}`,
          }}
        />
      </head>
      <body
        className={`${inter.variable} ${jetbrainsMono.variable} antialiased bg-[var(--s0)] text-[var(--t1)]`}
      >
        {/* [t94] fontes de legenda/thumbnail (Anton, Bangers, Luckiest Guy, Bebas Neue) —
         * React 19 sobe pro <head>. São LOCAIS agora (public/fonts): o boot não
         * espera o Google Fonts (1,3 s medidos) e funciona offline. */}
        <link rel="preload" href="/fonts/anton.woff2" as="font" type="font/woff2" crossOrigin="anonymous" />
        <link rel="preload" href="/fonts/bangers.woff2" as="font" type="font/woff2" crossOrigin="anonymous" />
        {children}
        <ThemedToaster />
      </body>
    </html>
  );
}
