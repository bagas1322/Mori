"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";

export type ThemeId =
  | "warm-paper"
  | "dusty-blush"
  | "nordic-slate"
  | "matcha-sage"
  | "sandstone-clay"
  | "lavender-mist"
  | "olive-linen"
  | "graphite-mono"
  | "espresso-ink"
  | "midnight-pine";

export type FontId =
  | "dm-sans"
  | "space-grotesk"
  | "syne"
  | "jetbrains-mono"
  | "outfit"
  | "sora";

export type TextScale = "compact" | "normal" | "large";

export type BgPattern =
  | "static-clean"
  | "dot-matrix"
  | "grid-drift"
  | "paper-grain"
  | "sakura-drift"
  | "geometric-dust"
  | "diagonal-scanlines";

export type LocaleId =
  | "id"
  | "en"
  | "ja"
  | "zh"
  | "ko"
  | "es"
  | "fr"
  | "de"
  | "ar"
  | "ms";

interface SettingsState {
  theme: ThemeId;
  font: FontId;
  scale: TextScale;
  bgPattern: BgPattern;
  locale: LocaleId;
  setTheme: (theme: ThemeId) => void;
  setFont: (font: FontId) => void;
  setScale: (scale: TextScale) => void;
  setBgPattern: (bgPattern: BgPattern) => void;
  setLocale: (locale: LocaleId) => void;
  resetDefaults: () => void;
}

const DEFAULT_SETTINGS = {
  theme: "warm-paper" as ThemeId,
  font: "dm-sans" as FontId,
  scale: "normal" as TextScale,
  bgPattern: "sakura-drift" as BgPattern,
  locale: "id" as LocaleId,
};

export const useSettingsStore = create<SettingsState>()(
  persist(
    (set) => ({
      ...DEFAULT_SETTINGS,
      setTheme: (theme) => set({ theme }),
      setFont: (font) => set({ font }),
      setScale: (scale) => set({ scale }),
      setBgPattern: (bgPattern) => set({ bgPattern }),
      setLocale: (locale) => set({ locale }),
      resetDefaults: () => set(DEFAULT_SETTINGS),
    }),
    {
      name: "mori-settings-v2",
    }
  )
);
