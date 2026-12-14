"use client";

import React from "react";
import Link from "next/link";
import { ArrowLeft, Check } from "lucide-react";
import { useTranslations } from "next-intl";
import { PageTransition } from "@/components/layout/PageTransition";
import { useSettingsStore, type LocaleId } from "@/store/useSettingsStore";

const LOCALES: Array<{ id: LocaleId; name: string; native: string }> = [
  { id: "id", name: "Indonesian", native: "Bahasa Indonesia" },
  { id: "en", name: "English", native: "English" },
  { id: "ja", name: "Japanese", native: "日本語" },
  { id: "zh", name: "Chinese", native: "中文" },
  { id: "ko", name: "Korean", native: "한국어" },
  { id: "es", name: "Spanish", native: "Español" },
  { id: "fr", name: "French", native: "Français" },
  { id: "de", name: "German", native: "Deutsch" },
  { id: "ar", name: "Arabic", native: "العربية" },
  { id: "ms", name: "Malay", native: "Bahasa Melayu" },
];

export default function SettingsLanguagePage() {
  const t = useTranslations("settings");
  const { locale, setLocale } = useSettingsStore();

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
            {t("langTitle")}
          </h1>
          <p className="mt-1 text-sm text-[var(--text-muted)]">
            {t("langDesc")}
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {LOCALES.map((opt) => {
            const active = locale === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => setLocale(opt.id)}
                aria-pressed={active}
                className={[
                  "p-4 rounded-[12px] border-2 border-[var(--border)] text-left brutal-interactive cursor-pointer flex items-center justify-between gap-3",
                  active
                    ? "bg-[var(--accent)] text-[var(--on-accent)] shadow-[3px_3px_0px_var(--shadow)]"
                    : "bg-[var(--surface)] text-[var(--text)] shadow-[3px_3px_0px_var(--shadow)]",
                ].join(" ")}
              >
                <div>
                  <p className="font-bold text-sm sm:text-base">{opt.native}</p>
                  <p className="text-xs opacity-80">
                    {opt.name} ({opt.id.toUpperCase()})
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
