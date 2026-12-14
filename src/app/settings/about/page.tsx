"use client";

import React, { useState } from "react";
import Link from "next/link";
import { ArrowLeft, ChevronDown } from "lucide-react";
import { useTranslations } from "next-intl";
import { PageTransition } from "@/components/layout/PageTransition";
import { BrutalCard } from "@/components/ui/BrutalCard";

const MORI_FAQS = [
  {
    q: "Where are my profile, banner, sticker queue, and history stored?",
    a: "Everything is stored locally in your browser via IndexedDB (Dexie.js). Nothing is uploaded to an external account server.",
  },
  {
    q: "How do I enable live yt-dlp extraction for TikTok, Instagram, X, and YouTube?",
    a: "Set DOWNLOADER_API_URL to your Python FastAPI + yt-dlp service. Without it, Mori runs an interactive demo mode so you can test the progress bar and aspect-ratio preview.",
  },
  {
    q: "How does the WhatsApp Sticker Studio deliver 1:1 audio stickers?",
    a: "You can queue 1:1 trimmed stickers locally and download them as packages, or connect an optional persistent Node.js E2EE wa-backend via NEXT_PUBLIC_WA_BACKEND_URL in the Koneksi WA tab.",
  },
  {
    q: "Does Mori respect prefers-reduced-motion?",
    a: "Yes. Falling Petals (Sakura Drift), Grid Drift, and Framer Motion transitions automatically pause or simplify when prefers-reduced-motion is enabled.",
  },
];

export default function SettingsAboutPage() {
  const t = useTranslations("settings");
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  return (
    <PageTransition>
      <div className="space-y-6 py-4 sm:py-6">
        <Link
          href="/settings"
          className="inline-flex items-center gap-2 px-3.5 min-h-[44px] rounded-[10px] border-2 border-[var(--border)] bg-[var(--surface)] text-sm font-semibold text-[var(--text)] brutal-interactive"
        >
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          <span>{t("backSettings")}</span>
        </Link>

        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-[var(--text)]">
            {t("aboutTitle")}
          </h1>
          <p className="mt-1 text-sm text-[var(--text-muted)]">
            {t("aboutDesc")}
          </p>
        </div>

        <BrutalCard padding="lg" className="space-y-4">
          <p className="text-sm text-[var(--text)] leading-relaxed">
            {t("aboutText")}
          </p>

          <div className="space-y-2.5 pt-2">
            {MORI_FAQS.map((faq, idx) => {
              const isOpen = openFaq === idx;
              return (
                <div
                  key={faq.q}
                  className="rounded-[10px] border-2 border-[var(--border)] bg-[var(--surface-muted)] overflow-hidden"
                >
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => setOpenFaq(isOpen ? null : idx)}
                    className="w-full flex items-center justify-between gap-3 px-4 py-3 min-h-[48px] text-left font-bold text-sm text-[var(--text)] cursor-pointer"
                  >
                    <span>{faq.q}</span>
                    <ChevronDown
                      className={[
                        "w-4 h-4 shrink-0 transition-transform",
                        isOpen ? "rotate-180" : "",
                      ].join(" ")}
                      aria-hidden="true"
                    />
                  </button>
                  {isOpen ? (
                    <div className="px-4 pb-3.5 text-xs sm:text-sm text-[var(--text-muted)] leading-relaxed border-t border-[var(--border)] pt-2.5 bg-[var(--surface)]">
                      {faq.a}
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        </BrutalCard>
      </div>
    </PageTransition>
  );
}
