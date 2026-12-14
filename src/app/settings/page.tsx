"use client";

import React from "react";
import Link from "next/link";
import {
  ChevronRight,
  Palette,
  Sparkles,
  Type,
  Languages,
  Info,
  RotateCcw,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { PageTransition } from "@/components/layout/PageTransition";
import { BrutalCard } from "@/components/ui/BrutalCard";
import { BrutalButton } from "@/components/ui/BrutalButton";
import { useSettingsStore } from "@/store/useSettingsStore";

export default function SettingsHubPage() {
  const t = useTranslations("settings");
  const { theme, bgPattern, font, scale, locale, resetDefaults } =
    useSettingsStore();

  const categories = [
    {
      route: "/settings/theme",
      title: t("themeTitle"),
      desc: t("themeDesc"),
      badge: theme,
      icon: Palette,
    },
    {
      route: "/settings/background",
      title: t("bgTitle"),
      desc: t("bgDesc"),
      badge: bgPattern,
      icon: Sparkles,
    },
    {
      route: "/settings/typography",
      title: t("fontTitle"),
      desc: t("fontDesc"),
      badge: `${font} · ${scale}`,
      icon: Type,
    },
    {
      route: "/settings/language",
      title: t("langTitle"),
      desc: t("langDesc"),
      badge: locale.toUpperCase(),
      icon: Languages,
    },
    {
      route: "/settings/about",
      title: t("aboutTitle"),
      desc: t("aboutDesc"),
      badge: "v2.0",
      icon: Info,
    },
  ];

  return (
    <PageTransition>
      <div className="space-y-6 py-4 sm:py-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold text-[var(--text)]">
              {t("title")}
            </h1>
            <p className="mt-1 text-sm text-[var(--text-muted)]">
              {t("subtitle")}
            </p>
          </div>

          <BrutalButton
            variant="secondary"
            size="sm"
            onClick={() => {
              resetDefaults();
              toast.success("Settings reset to defaults.");
            }}
          >
            <RotateCcw className="w-4 h-4" aria-hidden="true" />
            <span>{t("resetBtn")}</span>
          </BrutalButton>
        </div>

        <div className="space-y-3">
          {categories.map((cat) => {
            const Icon = cat.icon;
            return (
              <Link key={cat.route} href={cat.route} className="block">
                <BrutalCard
                  interactive
                  padding="md"
                  className="flex items-center justify-between gap-4"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div className="w-11 h-11 rounded-xl border-2 border-[var(--border)] bg-[var(--accent)] text-[var(--on-accent)] flex items-center justify-center shrink-0">
                      <Icon className="w-5 h-5" aria-hidden="true" />
                    </div>
                    <div className="min-w-0">
                      <h2 className="text-base sm:text-lg font-bold text-[var(--text)]">
                        {cat.title}
                      </h2>
                      <p className="text-xs sm:text-sm text-[var(--text-muted)]">
                        {cat.desc}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2.5 shrink-0">
                    <span className="hidden sm:inline-flex px-2.5 py-1 rounded-full border-2 border-[var(--border)] bg-[var(--surface-muted)] text-xs font-mono font-bold text-[var(--text)]">
                      {cat.badge}
                    </span>
                    <ChevronRight
                      className="w-5 h-5 text-[var(--text-muted)]"
                      aria-hidden="true"
                    />
                  </div>
                </BrutalCard>
              </Link>
            );
          })}
        </div>
      </div>
    </PageTransition>
  );
}
