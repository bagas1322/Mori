"use client";

import React, { useEffect } from "react";
import { NextIntlClientProvider } from "next-intl";
import { LayoutGroup, MotionConfig } from "framer-motion";
import { Toaster } from "sonner";
import { useSettingsStore, type LocaleId } from "@/store/useSettingsStore";
import { ThemeSync } from "@/components/layout/ThemeSync";
import { SakuraPetalsBg } from "@/components/layout/SakuraPetalsBg";
import { ensureLocalProfile } from "@/lib/db";

import enMessages from "@/messages/en.json";
import idMessages from "@/messages/id.json";
import jaMessages from "@/messages/ja.json";
import zhMessages from "@/messages/zh.json";
import koMessages from "@/messages/ko.json";
import esMessages from "@/messages/es.json";
import frMessages from "@/messages/fr.json";
import deMessages from "@/messages/de.json";
import arMessages from "@/messages/ar.json";
import msMessages from "@/messages/ms.json";

const MESSAGES_MAP: Record<LocaleId, typeof enMessages> = {
  en: enMessages,
  id: idMessages,
  ja: jaMessages,
  zh: zhMessages,
  ko: koMessages,
  es: esMessages,
  fr: frMessages,
  de: deMessages,
  ar: arMessages,
  ms: msMessages,
};

export function AppProviders({ children }: { children: React.ReactNode }) {
  const locale = useSettingsStore((s) => s.locale);

  useEffect(() => {
    ensureLocalProfile().catch(() => {
      // IndexedDB may be unavailable in restricted private browsing modes.
    });
  }, []);

  return (
    <NextIntlClientProvider
      locale={locale}
      messages={MESSAGES_MAP[locale] ?? idMessages}
      timeZone="UTC"
    >
      <MotionConfig reducedMotion="user">
        <LayoutGroup>
          <ThemeSync />
          <div className="mori-bg-layer" aria-hidden="true" />
          <SakuraPetalsBg />
          <div className="relative z-10 min-h-[100dvh] flex flex-col">
            {children}
          </div>
          <Toaster
            position="top-right"
            toastOptions={{
              style: {
                background: "var(--surface)",
                color: "var(--text)",
                border: "2px solid var(--border)",
                boxShadow: "3px 3px 0px var(--shadow)",
                borderRadius: "10px",
                fontFamily: "var(--font-active)",
              },
            }}
          />
        </LayoutGroup>
      </MotionConfig>
    </NextIntlClientProvider>
  );
}
