import type { Metadata, Viewport } from "next";
import React, { Suspense } from "react";
import {
  DM_Sans,
  Space_Grotesk,
  Syne,
  JetBrains_Mono,
  Outfit,
  Sora,
} from "next/font/google";
import "./globals.css";
import { AppProviders } from "@/components/layout/AppProviders";
import { FloatingDock } from "@/components/layout/FloatingDock";

const dmSans = DM_Sans({
  subsets: ["latin"],
  variable: "--font-dm-sans",
  weight: ["400", "500", "600", "700"],
});

const spaceGrotesk = Space_Grotesk({
  subsets: ["latin"],
  variable: "--font-space-grotesk",
  weight: ["400", "500", "600", "700"],
});

const syne = Syne({
  subsets: ["latin"],
  variable: "--font-syne",
  weight: ["500", "600", "700", "800"],
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-jetbrains-mono",
  weight: ["400", "500", "600", "700"],
});

const outfit = Outfit({
  subsets: ["latin"],
  variable: "--font-outfit",
  weight: ["400", "500", "600", "700"],
});

const sora = Sora({
  subsets: ["latin"],
  variable: "--font-sora",
  weight: ["400", "500", "600", "700"],
});

export const metadata: Metadata = {
  title: "Mori | Creative Utility Hub & Multi-Platform Downloader",
  description:
    "Local-first creative utility workspace for social media downloading, Alight Motion preset extraction, WhatsApp sticker creation, and custom QR codes.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="id"
      data-theme="warm-paper"
      data-font="dm-sans"
      data-scale="normal"
      data-bg="sakura-drift"
      suppressHydrationWarning
      className={`${dmSans.variable} ${spaceGrotesk.variable} ${syne.variable} ${jetbrainsMono.variable} ${outfit.variable} ${sora.variable}`}
    >
      <body className="antialiased">
        <AppProviders>
          <Suspense fallback={null}>
            <FloatingDock />
          </Suspense>
          <main className="w-full max-w-5xl mx-auto px-3.5 sm:px-6 pt-4 md:pt-24 pb-28 md:pb-12 flex-1">
            {children}
          </main>
        </AppProviders>
      </body>
    </html>
  );
}
