"use client";

import React from "react";
import Link from "next/link";
import { ArrowLeft, Check } from "lucide-react";
import { useTranslations } from "next-intl";
import { PageTransition } from "@/components/layout/PageTransition";
import { useSettingsStore, type BgPattern } from "@/store/useSettingsStore";

const BG_OPTIONS: Array<{
  id: BgPattern;
  label: string;
  desc: string;
}> = [
  {
    id: "sakura-drift",
    label: "Falling Petals (Sakura Drift)",
    desc: "Gentle theme-tinted petals drifting diagonally like the hero showcase.",
  },
  {
    id: "static-clean",
    label: "Static Clean",
    desc: "Pure solid canvas with zero background texture.",
  },
  {
    id: "dot-matrix",
    label: "Subtle Dot Matrix",
    desc: "Low-opacity editorial dot grid.",
  },
  {
    id: "grid-drift",
    label: "Soft Grid Drift",
    desc: "Slowly drifting architectural blueprint lines.",
  },
  {
    id: "paper-grain",
    label: "Fine Paper Grain",
    desc: "Organic subtle paper texture across the viewport.",
  },
  {
    id: "geometric-dust",
    label: "Floating Geometric Dust",
    desc: "Minimal slow-rising geometric motes on canvas.",
  },
  {
    id: "diagonal-scanlines",
    label: "Soft Diagonal Scanlines",
    desc: "45-degree subtle diagonal drift lines.",
  },
];

export default function SettingsBackgroundPage() {
  const t = useTranslations("settings");
  const { bgPattern, setBgPattern } = useSettingsStore();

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
            {t("bgTitle")}
          </h1>
          <p className="mt-1 text-sm text-[var(--text-muted)]">
            {t("bgDesc")}
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {BG_OPTIONS.map((opt) => {
            const active = bgPattern === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => setBgPattern(opt.id)}
                aria-pressed={active}
                className={[
                  "p-4 rounded-[12px] border-2 border-[var(--border)] text-left brutal-interactive cursor-pointer flex items-start justify-between gap-3",
                  active
                    ? "bg-[var(--accent)] text-[var(--on-accent)] shadow-[3px_3px_0px_var(--shadow)]"
                    : "bg-[var(--surface)] text-[var(--text)] shadow-[3px_3px_0px_var(--shadow)]",
                ].join(" ")}
              >
                <div>
                  <p className="font-bold text-sm sm:text-base">{opt.label}</p>
                  <p
                    className={[
                      "mt-1 text-xs leading-relaxed",
                      active ? "opacity-90" : "text-[var(--text-muted)]",
                    ].join(" ")}
                  >
                    {opt.desc}
                  </p>
                </div>
                {active ? <Check className="w-5 h-5 shrink-0" /> : null}
              </button>
            );
          })}
        </div>
      </div>
    </PageTransition>
  );
}
