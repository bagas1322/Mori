"use client";

import React from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import { ArrowLeft, Check } from "lucide-react";
import { useTranslations } from "next-intl";
import { PageTransition } from "@/components/layout/PageTransition";
import { BrutalCard } from "@/components/ui/BrutalCard";
import { useSettingsStore, type ThemeId } from "@/store/useSettingsStore";

const THEMES: Array<{
  id: ThemeId;
  name: string;
  mode: "Light" | "Dark";
  bg: string;
  accent: string;
  border: string;
}> = [
  { id: "warm-paper", name: "Warm Paper", mode: "Light", bg: "#F6F4EF", accent: "#D97757", border: "#1C1C1E" },
  { id: "dusty-blush", name: "Dusty Blush", mode: "Light", bg: "#FAF2F4", accent: "#D88C9A", border: "#2B1E22" },
  { id: "nordic-slate", name: "Nordic Slate", mode: "Light", bg: "#F0F4F8", accent: "#4E6E8B", border: "#16212E" },
  { id: "matcha-sage", name: "Matcha Sage", mode: "Light", bg: "#F2F5F1", accent: "#6E8B74", border: "#1D261F" },
  { id: "sandstone-clay", name: "Sandstone Clay", mode: "Light", bg: "#F5EFE6", accent: "#A45740", border: "#2C221E" },
  { id: "lavender-mist", name: "Lavender Mist", mode: "Light", bg: "#F4F2F7", accent: "#7D6B91", border: "#25202E" },
  { id: "olive-linen", name: "Olive Linen", mode: "Light", bg: "#F3F4EC", accent: "#5B6947", border: "#22261C" },
  { id: "graphite-mono", name: "Graphite Mono", mode: "Dark", bg: "#141416", accent: "#E4E4E7", border: "#3A3A40" },
  { id: "espresso-ink", name: "Espresso Ink", mode: "Dark", bg: "#191614", accent: "#C89B7B", border: "#453C36" },
  { id: "midnight-pine", name: "Midnight Pine", mode: "Dark", bg: "#111816", accent: "#84A98C", border: "#334741" },
];

export default function SettingsThemePage() {
  const t = useTranslations("settings");
  const { theme, setTheme } = useSettingsStore();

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
            {t("themeTitle")}
          </h1>
          <p className="mt-1 text-sm text-[var(--text-muted)]">
            {t("themeDesc")}
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {THEMES.map((item) => {
            const active = theme === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTheme(item.id)}
                aria-pressed={active}
                className="relative text-left p-4 min-h-[72px] rounded-[12px] border-2 border-[var(--border)] bg-[var(--surface)] shadow-[3px_3px_0px_var(--shadow)] brutal-interactive cursor-pointer flex items-center justify-between gap-3"
              >
                {active ? (
                  <motion.span
                    layoutId="theme-selection-ring"
                    className="absolute inset-0 rounded-[10px] ring-2 ring-[var(--accent)] pointer-events-none"
                  />
                ) : null}

                <div className="flex items-center gap-3">
                  <span
                    className="w-10 h-10 rounded-lg border-2 shrink-0 flex items-center justify-center"
                    style={{
                      backgroundColor: item.bg,
                      borderColor: item.border,
                    }}
                  >
                    <span
                      className="w-4 h-4 rounded-full"
                      style={{ backgroundColor: item.accent }}
                    />
                  </span>
                  <div>
                    <p className="font-bold text-sm text-[var(--text)]">
                      {item.name}
                    </p>
                    <p className="text-xs text-[var(--text-muted)]">
                      {item.mode}
                    </p>
                  </div>
                </div>

                {active ? (
                  <span className="w-7 h-7 rounded-full bg-[var(--accent)] text-[var(--on-accent)] flex items-center justify-center">
                    <Check className="w-4 h-4" aria-hidden="true" />
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>

        <BrutalCard padding="lg" className="space-y-2">
          <span className="text-xs font-mono uppercase text-[var(--text-muted)]">
            Live Theme Preview
          </span>
          <h2 className="text-lg font-bold text-[var(--text)]">
            Soft Neo-Brutalist Surface &amp; Contrast
          </h2>
          <p className="text-sm text-[var(--text-muted)]">
            Borders, offset shadows, and accent buttons update immediately across all Mori routes.
          </p>
          <div className="pt-2">
            <span className="inline-flex px-4 py-2 rounded-lg border-2 border-[var(--border)] bg-[var(--accent)] text-[var(--on-accent)] text-xs font-bold">
              Active Accent Pill
            </span>
          </div>
        </BrutalCard>
      </div>
    </PageTransition>
  );
}
