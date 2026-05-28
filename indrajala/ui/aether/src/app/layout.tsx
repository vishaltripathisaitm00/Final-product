import type { Metadata, Viewport } from "next";
import "./globals.css";

import { Providers } from "@/components/providers";
import { inter } from "@/lib/fonts";

export const metadata: Metadata = {
  title: {
    default: "INDRAJĀLA",
    template: "%s · INDRAJĀLA",
  },
  description:
    "Autonomous incident command, agentic remediation, and verifiable healing for cloud-native infrastructure.",
  applicationName: "INDRAJĀLA",
  keywords: [
    "infrastructure",
    "autonomous",
    "agentic ai",
    "incident response",
    "kubernetes",
    "indrajala",
  ],
  authors: [{ name: "Indrajāla Labs" }],
  manifest: "/manifest.json",
  icons: {
    icon: [{ url: "/favicon.png", type: "image/png", sizes: "32x32" }],
    shortcut: "/favicon.png",
    apple: "/favicon.png",
  },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#EEF1F8" },
    { media: "(prefers-color-scheme: dark)",  color: "#0a0d14" },
  ],
  width: "device-width",
  initialScale: 1,
};

/* Blocking init script — runs synchronously BEFORE React hydrates.
   Reads the persisted theme (or system pref) and sets the .dark class
   on <html> and a matching background-color so the first paint is the
   correct color. Eliminates the white-flash on reload / back / forward. */
const themeInit = `
(function(){
  try {
    var stored = localStorage.getItem('aether.theme');
    var theme = stored || 'dark';
    var resolved = theme === 'system'
      ? (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')
      : theme;
    var root = document.documentElement;
    if (resolved === 'dark') root.classList.add('dark');
    else root.classList.remove('dark');
    root.style.colorScheme = resolved;
    root.style.backgroundColor = resolved === 'dark' ? '#0a0d14' : '#EEF1F8';
  } catch (e) {
    document.documentElement.classList.add('dark');
    document.documentElement.style.backgroundColor = '#0a0d14';
  }
})();
`;

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="en"
      className={`${inter.variable} antialiased`}
      suppressHydrationWarning
      style={{ backgroundColor: "#0a0d14" }}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInit }} />
      </head>
      <body className={inter.className} style={{ backgroundColor: "inherit" }}>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
