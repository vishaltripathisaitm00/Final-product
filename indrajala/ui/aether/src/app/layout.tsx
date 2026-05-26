import type { Metadata, Viewport } from "next";
import "./globals.css";

import { Providers } from "@/components/providers";
import { inter } from "@/lib/fonts";

export const metadata: Metadata = {
  title: {
    default: "INDRAJĀLA Aether",
    template: "%s · INDRAJĀLA Aether",
  },
  description:
    "Autonomous incident command, agentic remediation, and verifiable healing for cloud-native infrastructure.",
  applicationName: "INDRAJĀLA Aether",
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
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#0a0d14" },
  ],
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className={`${inter.variable} antialiased`} suppressHydrationWarning>
      <body className={inter.className}>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
