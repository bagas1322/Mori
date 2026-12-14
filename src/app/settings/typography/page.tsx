"use client";

import React from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { useTranslations } from "next-intl";
import { PageTransition } from "@/components/layout/PageTransition";
import { BrutalCard } from "@/components/ui/BrutalCard";
import {
  useSettingsStore,
  type FontId,
  type TextScale,
} from "@/store/useSettingsStore";

const FONT_OPTIONS: Array<{ id: FontId; label: string; sample: string }> = [
  { id: "dm-sans", label: "DM Sans", sample: "Clean editorial geometric sans" },
  { id: "space-grotesk", label: "Space Grotesk", sample: "Technical neo-brutalist character" },
  { id: "syne", label: "Syne", sample: "Expressive display proportions" },
  { id: "jetbrains-mono", label: "JetBrains Mono", sample: "Crisp monospace utility" },
  { id: "outfit", label: "Outfit", sample: "Modern rounded clarity" },
  { id: "sora", label: "Sora", sample: "Balanced digital readability" },
];

const SCALE_OPTIONS: Array<{ id: TextScale; label: string }> = [
  { id: "compact", label: "Compact (14.5px)" },
  { id: "normal", label: "Normal (16px)" },
  { id: "large", label: "Large (17.5px)" },
];

export default function SettingsTypographyPage() {
  const t = useTranslations("settings");
  const { font, scale, setFont, setScale } = useSettingsStore();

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
            {t("fontTitle")}
          </h1>
          <p className="mt-1 text-sm text-[var(--text-muted)]">
            {t("fontDesc")}
          </p>
        </div>

        <BrutalCard padding="lg" className="space-y-3">
          <h2 className="text-base font-bold text-[var(--text)]">Font Family</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {FONT_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setFont(opt.id)}
                aria-pressed={font === opt.id}
                className={[
                  "p-3.5 rounded-[10px] border-2 border-[var(--border)] text-left cursor-pointer",
                  font === opt.id
                    ? "bg-[var(--accent)] text-[var(--on-accent)]"
                    : "bg-[var(--surface-muted)] text-[var(--text)]",
                ].join(" ")}
              >
                <p className="font-bold text-sm">{opt.label}</p>
                <p className="text-xs opacity-80 mt-0.5">{opt.sample}</p>
              </button>
            ))}
          </div>
        </BrutalCard>

        <BrutalCard padding="lg" className="space-y-3">
          <h2 className="text-base font-bold text-[var(--text)]">Text Scale</h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {SCALE_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setScale(opt.id)}
                aria-pressed={scale === opt.id}
                className={[
                  "px-4 min-h-[48px] rounded-[10px] border-2 border-[var(--border)] text-sm font-bold cursor-pointer",
                  scale === opt.id
                    ? "bg-[var(--accent)] text-[var(--on-accent)]"
                    : "bg-[var(--surface-muted)] text-[var(--text)]",
                ].join(" ")}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </BrutalCard>

        <BrutalCard padding="lg" className="space-y-2">
          <span className="text-xs font-mono uppercase text-[var(--text-muted)]">
            Live Typography Preview
          </span>
          <p className="text-xl font-bold text-[var(--text)]">
            Mori Workspace: Crafted for clarity and speed.
          </p>
          <p className="text-sm text-[var(--text-muted)] leading-relaxed">
            The quick brown fox jumps over the lazy dog. 0123456789 @mori.local
          </p>
        </BrutalCard>
      </div>
    </PageTransition>
  );
}
